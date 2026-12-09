import { prisma } from "./db";
import { nextRef, resolveChanges } from "./plan-changes";
import { assertCanMutatePlan, canImportPlan } from "./rbac";
import { scanUpload, storeOriginal } from "./storage";
import { carryOverSetup, regenerateForPupil, retireFutureSessions } from "./provision-setup";
import { writeAudit } from "./audit";
import type { Role } from "@prisma/client";
import { createHash } from "crypto";
import { extractPlanFromFile, identityFlags, parseEhcp, textBlocks, type ExtractedPlan } from "./ehcp-extract";

export type { ExtractedPlan } from "./ehcp-extract";

/** Extract a plan from plain text (used by tests and the text-file path). */
export function extractFromText(text: string): ExtractedPlan {
  return parseEhcp(textBlocks(text), "text");
}

export async function importPlan(params: {
  pupilId: string;
  tenantId: string;
  actorId: string;
  actorRole: Role;
  filename: string;
  bytes: Buffer;
  extracted?: ExtractedPlan;
}) {
  if (!canImportPlan(params.actorRole)) {
    throw Object.assign(new Error("FORBIDDEN"), { code: "FORBIDDEN" });
  }
  const pupil = await prisma.pupil.findUnique({ where: { id: params.pupilId } });
  if (!pupil) throw Object.assign(new Error("NOT_FOUND"), { code: "NOT_FOUND" });
  const scan = await scanUpload(params.bytes);
  if (!scan.clean) {
    const code = scan.verdict === "infected" ? "MALWARE" : "SCANNER_UNAVAILABLE";
    throw Object.assign(new Error(code), { code });
  }

  // Read the actual uploaded document before storing anything.
  const extracted = params.extracted || (await extractPlanFromFile(params.filename, params.bytes));
  const idFlags = identityFlags(extracted, pupil);
  if (idFlags.length) extracted.flags.unshift(...idFlags);

  const stored = await storeOriginal({
    tenantId: params.tenantId,
    pupilId: params.pupilId,
    filename: params.filename.replace(/[^\w.\- ]+/g, "_").slice(-120),
    bytes: params.bytes,
  });


  const last = await prisma.ehcpVersion.findFirst({
    where: { pupilId: params.pupilId },
    orderBy: { versionNumber: "desc" },
  });
  const versionNumber = (last?.versionNumber || 0) + 1;

  const plan = await prisma.ehcpVersion.create({
    data: {
      pupilId: params.pupilId,
      tenantId: params.tenantId,
      versionNumber,
      status: "AWAITING_ACTIVATION",
      ehcpReference: extracted.ehcpReference,
      localAuthority: extracted.localAuthority,
      originalFileKey: stored.key,
      checksumSha256: stored.checksumSha256,
      importedById: params.actorId,
      importedAt: new Date(),
      extractedJson: extracted as object,
      previousVersionId: last?.id,
    },
  });

  await writeAudit({
    tenantId: params.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PLAN_IMPORT",
    entityType: "EhcpVersion",
    entityId: plan.id,
    after: {
      versionNumber,
      checksum: stored.checksumSha256,
      format: extracted.format,
      confidence: extracted.confidence,
      provisions: extracted.provisions.length,
      outcomes: extracted.outcomes.length,
    },
  });

  return { plan, extracted, checksum: stored.checksumSha256 };
}

export async function activatePlan(params: {
  planId: string;
  actorId: string;
  actorRole: Role;
  differsFromOriginal?: boolean;
}) {
  if (!canImportPlan(params.actorRole)) {
    throw Object.assign(new Error("FORBIDDEN"), { code: "FORBIDDEN" });
  }
  const plan = await prisma.ehcpVersion.findUniqueOrThrow({ where: { id: params.planId } });
  if (plan.status !== "AWAITING_ACTIVATION") {
    throw Object.assign(new Error("INVALID_STATE"), { code: "INVALID_STATE" });
  }

  const previous = await prisma.ehcpVersion.findFirst({ where: { pupilId: plan.pupilId, status: "CURRENT" } });
  await prisma.$transaction(async (tx) => {
    await tx.ehcpVersion.updateMany({
      where: { pupilId: plan.pupilId, status: "CURRENT" },
      data: { status: "SUPERSEDED" },
    });
    await tx.ehcpVersion.update({
      where: { id: plan.id },
      data: {
        status: "CURRENT",
        issueDate: new Date(),
        differsFromOriginal: params.differsFromOriginal || plan.differsFromOriginal,
      },
    });

    const extracted = (plan.extractedJson || { provisions: [], outcomes: [] }) as ExtractedPlan;
    for (const p of extracted.provisions || []) {
      await tx.provisionItem.create({
        data: {
          pupilId: plan.pupilId,
          planVersionId: plan.id,
          tenantId: plan.tenantId,
          section: p.section,
          itemRef: p.itemRef,
          wordingAsIssued: p.wording,
          frequencyText: p.frequencyText,
          providedByText: p.providedByText,
          recordingFrequency: /as needed/i.test(p.frequencyText || "") ? "as_needed" : "per_session",
        },
      });
    }
    for (const o of extracted.outcomes || []) {
      await tx.outcome.create({
        data: {
          pupilId: plan.pupilId,
          planVersionId: plan.id,
          tenantId: plan.tenantId,
          itemRef: o.itemRef,
          wording: o.wording,
          measureMethod: o.measureMethod,
        },
      });
    }
  });

  await writeAudit({
    tenantId: plan.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PLAN_ACTIVATE",
    entityType: "EhcpVersion",
    entityId: plan.id,
  });

  // Old expectations stop; unchanged items keep their set-up; sessions are generated for the new version.
  if (previous) {
    const oldItems = await prisma.provisionItem.findMany({ where: { planVersionId: previous.id }, select: { id: true } });
    await retireFutureSessions(oldItems.map((i) => i.id), new Date());
    await carryOverSetup(previous.id, plan.id);
  }
  await regenerateForPupil(plan.pupilId);

  return prisma.ehcpVersion.findUniqueOrThrow({ where: { id: plan.id } });
}

/** INV-1 enforced mutation path for LA amendments only. */
export async function issueAmendment(params: {
  pupilId: string;
  actorId: string;
  actorRole: Role;
  organisationName?: string;
  reason: string;
  effectiveDate: Date;
  authorityRef?: string;
  changes: unknown;
}) {
  assertCanMutatePlan(params.actorRole);
  if (!params.reason?.trim()) throw Object.assign(new Error("REASON_REQUIRED"), { code: "REASON_REQUIRED" });
  if (Number.isNaN(params.effectiveDate.getTime())) throw Object.assign(new Error("INVALID_EFFECTIVE_DATE"), { code: "INVALID_EFFECTIVE_DATE" });

  const current = await prisma.ehcpVersion.findFirst({
    where: { pupilId: params.pupilId, status: "CURRENT" },
    orderBy: { versionNumber: "desc" },
  });
  if (!current) throw Object.assign(new Error("NO_CURRENT_PLAN"), { code: "NO_CURRENT_PLAN" });
  const changes = await resolveChanges(current.id, params.changes);

  const stampedAt = new Date(); // server clock, never client
  const next = await prisma.$transaction(async (tx) => {
    await tx.ehcpVersion.update({ where: { id: current.id }, data: { status: "SUPERSEDED" } });
    const created = await tx.ehcpVersion.create({
      data: {
        pupilId: params.pupilId,
        tenantId: current.tenantId,
        versionNumber: current.versionNumber + 1,
        status: "CURRENT",
        ehcpReference: current.ehcpReference,
        localAuthority: current.localAuthority,
        planStartDate: current.planStartDate,
        originalFileKey: current.originalFileKey,
        checksumSha256: current.checksumSha256,
        previousVersionId: current.id,
        extractedJson: current.extractedJson == null ? undefined : (current.extractedJson as object),
        differsFromOriginal: current.differsFromOriginal,
        reasonForChange: params.reason,
        effectiveDate: params.effectiveDate,
        amendedById: params.actorId,
        amendedAt: stampedAt,
        issueDate: stampedAt,
      },
    });
    const provisions = await tx.provisionItem.findMany({ where: { planVersionId: current.id } });
    const removed = (target: string, ref: string) => changes.some((c) => c.target === target && c.op === "remove" && c.itemRef === ref);
    const edit = (target: string, ref: string, field: string) =>
      changes.find((c) => c.target === target && c.op === "change" && c.itemRef === ref && c.field === field)?.newValue;
    for (const p of provisions) {
      if (removed("provision", p.itemRef)) continue;
      const wording = edit("provision", p.itemRef, "wording");
      const frequency = edit("provision", p.itemRef, "frequency");
      await tx.provisionItem.create({
        data: {
          pupilId: p.pupilId,
          planVersionId: created.id,
          tenantId: p.tenantId,
          section: p.section,
          itemRef: p.itemRef,
          wordingAsIssued: wording ?? p.wordingAsIssued,
          frequencyText: frequency ?? p.frequencyText,
          providedByText: edit("provision", p.itemRef, "provider") ?? p.providedByText,
          isSchoolOnly: p.isSchoolOnly,
          assigneeUserId: p.assigneeUserId,
          oversightUserId: p.oversightUserId,
          scheduleJson: p.scheduleJson == null ? undefined : (p.scheduleJson as object),
          scheduleEffective: params.effectiveDate,
          recordingFrequency: frequency ? (/as needed/i.test(frequency) ? "as_needed" : "per_session") : p.recordingFrequency,
        },
      });
    }
    const refs = provisions.map((p) => p.itemRef);
    for (const c of changes.filter((c) => c.target === "provision" && c.op === "add")) {
      const itemRef = nextRef(c.section || "F", refs);
      refs.push(itemRef);
      c.itemRef = itemRef;
      c.fieldRef = `${itemRef}.add`;
      await tx.provisionItem.create({
        data: {
          pupilId: params.pupilId,
          planVersionId: created.id,
          tenantId: current.tenantId,
          section: c.section || "F",
          itemRef,
          wordingAsIssued: c.newValue!,
          frequencyText: c.frequency,
          providedByText: c.provider,
          recordingFrequency: /as needed/i.test(c.frequency || "") ? "as_needed" : "per_session",
        },
      });
    }

    // Outcomes move to the new version with their measures; school-set targets are kept.
    const outcomes = await tx.outcome.findMany({ where: { planVersionId: current.id } });
    const outRefs = outcomes.map((o) => o.itemRef);
    for (const o of outcomes) {
      if (removed("outcome", o.itemRef)) continue;
      await tx.outcome.create({
        data: {
          pupilId: o.pupilId,
          planVersionId: created.id,
          tenantId: o.tenantId,
          itemRef: o.itemRef,
          wording: edit("outcome", o.itemRef, "wording") ?? o.wording,
          baseline: o.baseline,
          target: o.target,
          measureMethod: o.measureMethod,
          evidenceRequired: o.evidenceRequired,
          reviewDate: o.reviewDate,
        },
      });
    }
    for (const c of changes.filter((c) => c.target === "outcome" && c.op === "add")) {
      const itemRef = nextRef("E", outRefs);
      outRefs.push(itemRef);
      c.itemRef = itemRef;
      c.fieldRef = `${itemRef}.add`;
      await tx.outcome.create({ data: { pupilId: params.pupilId, planVersionId: created.id, tenantId: current.tenantId, itemRef, wording: c.newValue! } });
    }
    for (const c of changes) {
      await tx.planAmendment.create({
        data: {
          planVersionId: created.id,
          fieldRef: c.fieldRef,
          previousValue: c.previousValue,
          newValue: c.op === "remove" ? null : c.newValue,
          reason: params.reason,
          effectiveDate: params.effectiveDate,
          stampedAt,
          stampedById: params.actorId,
          stampedByRole: params.actorRole,
          organisationName: params.organisationName,
          authorityRef: params.authorityRef,
        },
      });
    }
    return created;
  });

  // Sessions under the old version stop at the effective date (never before today); the copied items take over.
  const oldItems = await prisma.provisionItem.findMany({ where: { planVersionId: current.id }, select: { id: true } });
  const switchAt = params.effectiveDate > stampedAt ? params.effectiveDate : stampedAt;
  await retireFutureSessions(oldItems.map((i) => i.id), switchAt);
  await regenerateForPupil(params.pupilId, switchAt);

  await writeAudit({
    tenantId: current.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PLAN_AMEND_ISSUE",
    entityType: "EhcpVersion",
    entityId: next.id,
    after: { stampedAt, reason: params.reason, effectiveDate: params.effectiveDate, changes: changes.length },
  });

  return next;
}

export function verifyChecksum(bytes: Buffer, expectedHex: string) {
  const actual = createHash("sha256").update(bytes).digest("hex");
  return { ok: actual === expectedHex, actual };
}
