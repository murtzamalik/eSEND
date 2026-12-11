import { createHash } from "crypto";
import type { Prisma, Pupil, Role } from "@prisma/client";
import { prisma } from "./db";
import type { SessionUser } from "./auth";
import { AuthzError, requireFamilyWrite } from "./authz";
import { isParentPool } from "./rbac";
import { ageYears, displayName } from "./pupils";
import { writeAudit } from "./audit";
import { notify } from "./notify";
import { currentConsent } from "./attachments";
import { councilModeForPupil, gatewayFor } from "./council";
import { cleanText } from "./input";
import type { Block } from "./review-export";
import {
  CASE_STAGE,
  CHANNELS,
  CHANNEL_LABELS,
  FAMILY_VIEWS,
  REQUEST_ROUTES,
  ROUTE_INFO,
  VIEW_SECTIONS,
  decisionDue,
  isSchoolRoute,
  readiness,
  requestPrompts,
  routeSections,
  type CaseStatus,
  type ReadinessItem,
  type RequestRoute,
} from "./request-rules";

export class RequestError extends AuthzError {}

const SCHOOL_LEADS: Role[] = ["SENCO", "HEADTEACHER"];
const LA: Role[] = ["LA_USER", "LA_ADMIN"];
type Req = Prisma.AssessmentRequestGetPayload<object>;
type History = { status: string; at: string; byUserId: string | null; reason: string | null }[];

/* ---------- T1: one child, one case ---------- */

/** The child's case, made on first use. A child who already has a plan attaches as "plan issued". */
export async function caseFor(pupil: Pupil) {
  const existing = await prisma.sendCase.findUnique({ where: { pupilId: pupil.id } });
  if (existing) return existing;
  const plan = await prisma.ehcpVersion.findFirst({ where: { pupilId: pupil.id, status: "CURRENT" } });
  const status: CaseStatus = plan ? "FINAL_ISSUED" : "READINESS_DRAFT";
  return prisma.sendCase.create({
    data: { pupilId: pupil.id, tenantId: pupil.tenantId, status, historyJson: [{ status, at: new Date().toISOString(), byUserId: null, reason: plan ? "Existing plan attached to the case" : "Case opened" }] },
  });
}

export async function setCaseStatus(caseId: string, status: CaseStatus, byUserId: string | null, reason: string | null) {
  const c = await prisma.sendCase.findUniqueOrThrow({ where: { id: caseId } });
  if (c.status === status) return c;
  const history = [...((c.historyJson as History | null) ?? []), { status, at: new Date().toISOString(), byUserId, reason }];
  return prisma.sendCase.update({ where: { id: caseId }, data: { status, historyJson: history as unknown as Prisma.InputJsonValue } });
}

/* ---------- who may do what ---------- */

export async function linkedFamily(pupilId: string) {
  const links = await prisma.parentPupilLink.findMany({ where: { pupilId } });
  const users = links.length ? await prisma.user.findMany({ where: { id: { in: links.map((l) => l.parentUserId) }, accessRevokedAt: null } }) : [];
  return users.map((u) => ({ id: u.id as string, name: u.name as string, role: u.role }));
}

const homeLead = (user: SessionUser, pupil: Pupil) => SCHOOL_LEADS.includes(user.role) && user.organisationId === pupil.tenantId;
const coAuthors = (r: Req) => ((r.coAuthorIdsJson as string[] | null) ?? []).filter((x) => typeof x === "string");

/** Who can start which route for this child. */
export function routesFor(user: SessionUser, pupil: Pupil): RequestRoute[] {
  const age = ageYears(pupil.dateOfBirth);
  if (homeLead(user, pupil)) return age < 5 ? ["R5", "R1", "R9"] : (["R4", "R1", ...(age >= 16 ? (["R2"] as const) : []), "R9"] as RequestRoute[]);
  if (user.role === "PUPIL") return age >= 16 ? ["R2", "R9"] : [];
  if (user.role === "PARENT") return age >= 16 ? ["R1", "R3", "R9"] : ["R1", "R9"];
  return [];
}

/**
 * Who sees a request: the requester, co-authors, the person it was made for, the family once a school
 * request is sent (INIT-04), the home school's SENCo and head once sent or when they wrote it, and the
 * LA once sent, only if the LA uses eSEND's own screens (X5).
 */
export async function canSee(user: SessionUser, pupil: Pupil, r: Req, mode?: string) {
  if (r.requesterUserId === user.id || r.onBehalfOfUserId === user.id || coAuthors(r).includes(user.id)) return true;
  const sent = r.status !== "DRAFT";
  if (isParentPool(user.role)) return sent;
  if (homeLead(user, pupil)) return sent;
  if (LA.includes(user.role)) return sent && (mode ?? (await councilModeForPupil(pupil.id)).mode) === "NATIVE";
  return false;
}

export function canEdit(user: SessionUser, r: Req) {
  return r.status === "DRAFT" && (r.requesterUserId === user.id || coAuthors(r).includes(user.id));
}

/* ---------- T7, T9, T18: creating a request ---------- */

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** T18: other children in the same LA who look like this one (name and date of birth, UPN or address). */
export async function possibleDuplicates(pupil: Pupil) {
  const school = await prisma.organisation.findUnique({ where: { id: pupil.tenantId } });
  const schools = school?.laId ? (await prisma.organisation.findMany({ where: { laId: school.laId } })).map((o) => o.id as string) : [pupil.tenantId];
  const others = (await prisma.pupil.findMany({ where: { tenantId: { in: schools } } })).filter((p) => p.id !== pupil.id);
  const dob = pupil.dateOfBirth.toISOString().slice(0, 10);
  return others
    .map((p) => {
      const why: string[] = [];
      if (norm(p.legalName) === norm(pupil.legalName) && p.dateOfBirth.toISOString().slice(0, 10) === dob) why.push("same name and date of birth");
      if (pupil.upn && p.upn && p.upn === pupil.upn) why.push("same UPN");
      if (pupil.address && p.address && norm(p.address) === norm(pupil.address)) why.push("same address");
      return why.length ? { pupilId: p.id as string, schoolId: p.tenantId as string, why } : null;
    })
    .filter((x): x is { pupilId: string; schoolId: string; why: string[] } => Boolean(x));
}

export async function createRequest(user: SessionUser, pupil: Pupil, b: Record<string, unknown>) {
  const route = String(b.route ?? "") as RequestRoute;
  if (!REQUEST_ROUTES.includes(route)) throw new RequestError("INVALID_ROUTE", 400);
  if (!routesFor(user, pupil).includes(route)) throw new RequestError("ROUTE_NOT_ALLOWED", 403);
  if (isParentPool(user.role)) await requireFamilyWrite(user, pupil.id);
  const sendCase = await caseFor(pupil);
  // T18: one child, one case. An open request is reused, not duplicated.
  const open = await prisma.assessmentRequest.findFirst({ where: { pupilId: pupil.id, status: { in: ["DRAFT", "SUBMITTED"] } } });
  if (open) throw Object.assign(new RequestError("REQUEST_EXISTS", 409), { existingId: open.id });
  if (sendCase.status === "FINAL_ISSUED") throw new RequestError("PLAN_IN_PLACE", 409);
  // T9: a school or supporter submitting for a parent; the parent stays the rights-holder.
  let onBehalfOfUserId: string | null = null;
  if (!isParentPool(user.role) && (route === "R1" || route === "R2")) {
    const family = await linkedFamily(pupil.id);
    onBehalfOfUserId = typeof b.onBehalfOfUserId === "string" ? b.onBehalfOfUserId : null;
    if (!onBehalfOfUserId || !family.some((f) => f.id === onBehalfOfUserId)) throw new RequestError("ON_BEHALF_OF_REQUIRED", 400);
  }
  const authorityText = route === "R3" ? cleanText(b.authorityText, 2000) : null;
  if (route === "R3" && !authorityText) throw new RequestError("AUTHORITY_REQUIRED", 400);
  const dups = await possibleDuplicates(pupil);
  const school = await prisma.organisation.findUnique({ where: { id: pupil.tenantId } });
  const la = school?.laId ? await prisma.organisation.findUnique({ where: { id: school.laId } }) : null;
  const r = await prisma.assessmentRequest.create({
    data: {
      caseId: sendCase.id,
      pupilId: pupil.id,
      tenantId: pupil.tenantId,
      route,
      status: "DRAFT",
      requesterUserId: user.id,
      onBehalfOfUserId,
      authorityText,
      sectionsJson: {},
      coAuthorIdsJson: onBehalfOfUserId ? [onBehalfOfUserId] : [],
      laId: la?.id ?? null,
      laName: la?.name ?? null,
      possibleDuplicatesJson: dups as unknown as Prisma.InputJsonValue,
    },
  });
  await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "REQUEST_DRAFT_STARTED", entityType: "AssessmentRequest", entityId: r.id, after: { route, onBehalfOfUserId, possibleDuplicates: dups.length } });
  return r;
}

/** Save the draft (autosave). Only the sections of its route are kept. */
export async function saveDraft(user: SessionUser, r: Req, b: Record<string, unknown>) {
  if (!canEdit(user, r)) throw new RequestError("FORBIDDEN", 403);
  const data: Prisma.AssessmentRequestUpdateInput = {};
  if (b.sections && typeof b.sections === "object") {
    const input = b.sections as Record<string, unknown>;
    const out: Record<string, string> = { ...((r.sectionsJson as Record<string, string> | null) ?? {}) };
    for (const s of routeSections(r.route as RequestRoute)) {
      if (input[s.id] === undefined) continue;
      const t = typeof input[s.id] === "string" ? (input[s.id] as string).trim().slice(0, 8000) : "";
      if (t) out[s.id] = t;
      else delete out[s.id];
    }
    data.sectionsJson = out;
  }
  if (b.evidence && typeof b.evidence === "object") {
    const ev: Record<string, { status?: string; owner?: string; due?: string; note?: string }> = { ...((r.evidenceJson as Record<string, Record<string, string>> | null) ?? {}) };
    for (const [k, v] of Object.entries(b.evidence as Record<string, Record<string, unknown>>)) {
      if (!/^[a-zA-Z0-9]{1,40}$/.test(k) || !v || typeof v !== "object") continue;
      ev[k] = {
        status: ["PRESENT", "MISSING", "HELD_ELSEWHERE", "NOT_APPLICABLE"].includes(String(v.status)) ? String(v.status) : undefined,
        owner: cleanText(v.owner, 120) ?? undefined,
        due: typeof v.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.due) ? v.due : undefined,
        note: cleanText(v.note, 500) ?? undefined,
      };
    }
    data.evidenceJson = ev as unknown as Prisma.InputJsonValue;
  }
  if (isSchoolRoute(r.route) && (b.familyInformed !== undefined || b.familyView !== undefined)) {
    // T8: recorded, never blocking.
    if (b.familyView !== undefined && !FAMILY_VIEWS.includes(String(b.familyView) as (typeof FAMILY_VIEWS)[number])) throw new RequestError("INVALID_FAMILY_VIEW", 400);
    if (typeof b.familyInformed === "boolean") data.familyInformed = b.familyInformed;
    if (b.familyInformedAt) {
      const d = new Date(String(b.familyInformedAt));
      if (Number.isNaN(d.getTime()) || d > new Date()) throw new RequestError("INVALID_DATE", 400);
      data.familyInformedAt = d;
    }
    if (b.familyView !== undefined) data.familyView = String(b.familyView);
  }
  if (!Object.keys(data).length) throw new RequestError("NOTHING_TO_SAVE", 400);
  return prisma.assessmentRequest.update({ where: { id: r.id }, data });
}

/** INIT-07: the requester invites someone who can already see the child (for example the SENCo invites the parent). */
export async function inviteCoAuthor(user: SessionUser, pupil: Pupil, r: Req, userId: string) {
  if (r.requesterUserId !== user.id || r.status !== "DRAFT") throw new RequestError("FORBIDDEN", 403);
  const family = await linkedFamily(pupil.id);
  const leads = await prisma.user.findMany({ where: { organisationId: pupil.tenantId, role: { in: SCHOOL_LEADS }, accessRevokedAt: null } });
  const ok = family.some((f) => f.id === userId) || leads.some((l) => l.id === userId);
  if (!ok) throw new RequestError("NOT_INVITABLE", 400);
  const ids = [...new Set([...coAuthors(r), userId])];
  const updated = await prisma.assessmentRequest.update({ where: { id: r.id }, data: { coAuthorIdsJson: ids } });
  await notify([userId], "request", "You have been invited to help write a request for an EHC needs assessment", `/app/pupils/${pupil.id}`);
  await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "REQUEST_COAUTHOR_INVITED", entityType: "AssessmentRequest", entityId: r.id, after: { userId } });
  return updated;
}

/* ---------- T11: readiness ---------- */

export async function readinessFor(pupil: Pupil, r: Req): Promise<ReadinessItem[]> {
  const sections = (r.sectionsJson as Record<string, string> | null) ?? {};
  const [consent, aboutMe, views, family, cycles, files] = await Promise.all([
    currentConsent(pupil.id, "ASSESSMENT_REQUEST"),
    prisma.aboutMeProfile.findUnique({ where: { pupilId: pupil.id } }),
    prisma.familyView.findMany({ where: { pupilId: pupil.id } }),
    linkedFamily(pupil.id),
    prisma.graduatedCycle.findMany({ where: { pupilId: pupil.id, status: "REVIEWED" } }),
    prisma.attachment.findMany({ where: { pupilId: pupil.id, hiddenAt: null } }),
  ]);
  return readiness({
    route: r.route as RequestRoute,
    age: ageYears(pupil.dateOfBirth),
    sectionsDone: routeSections(r.route as RequestRoute).filter((s) => s.required).every((s) => Boolean(sections[s.id])),
    assessmentConsent: Boolean(consent?.granted && !consent.withdrawnAt),
    authorityGiven: Boolean(r.authorityText),
    aboutMe: Boolean(aboutMe?.body?.trim()),
    parentViews: views.filter((v) => v.kind === "PARENT").length,
    linkedParents: family.filter((f) => f.role === "PARENT").length,
    youngPersonViews: views.some((v) => v.kind === "YOUNG_PERSON"),
    reviewedCycles: cycles.length,
    files: files.filter((f) => f.sensitivity !== "S4").length,
    manual: (r.evidenceJson as ReadinessInputManual | null) ?? {},
  });
}
type ReadinessInputManual = Record<string, { status?: string; owner?: string; due?: string; note?: string }>;

/* ---------- T13: request pack ---------- */

export async function packContent(pupil: Pupil, r: Req) {
  const route = r.route as RequestRoute;
  const info = ROUTE_INFO[route];
  const [requester, onBehalf, school, aboutMe, views, cycles, files, items, consents] = await Promise.all([
    prisma.user.findUnique({ where: { id: r.requesterUserId } }),
    r.onBehalfOfUserId ? prisma.user.findUnique({ where: { id: r.onBehalfOfUserId } }) : null,
    prisma.organisation.findUnique({ where: { id: pupil.tenantId } }),
    prisma.aboutMeProfile.findUnique({ where: { pupilId: pupil.id } }),
    prisma.familyView.findMany({ where: { pupilId: pupil.id } }),
    prisma.graduatedCycle.findMany({ where: { pupilId: pupil.id, status: "REVIEWED" } }),
    prisma.attachment.findMany({ where: { pupilId: pupil.id, hiddenAt: null } }),
    readinessFor(pupil, r),
    Promise.all(["ASSESSMENT_REQUEST", "SHARE_LA_SEND_TEAM", "SHARE_EDUCATIONAL_PSYCHOLOGY", "SHARE_HEALTH", "SHARE_SOCIAL_CARE"].map(async (p) => ({ purpose: p, c: await currentConsent(pupil.id, p) }))),
  ]);
  // R2 and Q3: restricted safeguarding files (S4) are never included; a restricted address is withheld.
  const included = files.filter((f) => f.sensitivity !== "S4");
  const withheld = files.length - included.length;
  const sections = (r.sectionsJson as Record<string, string> | null) ?? {};
  const name = displayName(pupil);
  const today = new Date().toISOString().slice(0, 10);
  const blocks: Block[] = [
    { h: 1, text: "Request for an education, health and care needs assessment" },
    { p: `To: the SEND team, ${r.laName ?? "the local authority"}\nDate: ${today}` },
    {
      p: `This is a request for an education, health and care (EHC) needs assessment under section 36 of the Children and Families Act 2014 for ${name}, born ${pupil.dateOfBirth.toISOString().slice(0, 10)}${pupil.upn ? `, UPN ${pupil.upn}` : ""}, who attends ${school?.name ?? "their school"}.`,
    },
    { p: `It is made by ${requester?.name ?? "the requester"} (${info.label.toLowerCase()})${onBehalf ? `, on behalf of ${onBehalf.name}, who remains the person with the right to make this request` : ""}. Please acknowledge receipt and tell us the date you received it. Under the SEND Regulations 2014 you must decide whether to assess within 6 weeks of receiving this request. Any information that is missing should not stop you considering it.` },
    { p: pupil.addressRestricted ? "Home address: withheld (restricted location). The school's designated safeguarding lead will share it directly with the SEND team." : pupil.address ? `Home address: ${pupil.address}` : "Home address: not recorded in eSEND." },
  ];
  if (r.authorityText) blocks.push({ h: 2, text: "Authority to make this request" }, { p: r.authorityText });
  blocks.push({ h: 2, text: "The request" });
  for (const s of routeSections(route)) blocks.push({ h: 3, text: s.text }, { p: sections[s.id] || "Not answered." });
  if (isSchoolRoute(route)) {
    blocks.push({ h: 2, text: "The family's view of this request" });
    blocks.push({ p: `Family told: ${r.familyInformed === true ? `yes${r.familyInformedAt ? `, on ${r.familyInformedAt.toISOString().slice(0, 10)}` : ""}` : r.familyInformed === false ? "no" : "not recorded"}. Their view: ${r.familyView === "AGREES" ? "they agree" : r.familyView === "DISAGREES" ? "THEY DO NOT AGREE with this request" : "not yet asked"}.` });
  }
  blocks.push({ h: 2, text: "Views" });
  blocks.push({ h: 3, text: "All About Me (the child's views)" }, { p: aboutMe?.body?.trim() || "Not yet given." });
  for (const v of views) {
    const secs = VIEW_SECTIONS[v.kind as "PARENT" | "YOUNG_PERSON"] ?? [];
    const a = (v.answersJson as Record<string, string>) ?? {};
    blocks.push({ h: 3, text: v.kind === "PARENT" ? `Parent or carer views: ${v.authorLabel}` : `Young person's views: ${v.authorLabel}` });
    for (const s of secs) if (a[s.id]) blocks.push({ p: `${s.text} ${a[s.id]}` });
  }
  blocks.push({ h: 2, text: "Consent" });
  blocks.push({ table: { headers: ["Purpose", "Decision", "Date", "How"], rows: consents.map(({ purpose, c }) => [purpose.replace(/_/g, " ").toLowerCase(), c ? (c.granted && !c.withdrawnAt ? "Given" : "Withdrawn or refused") : "Not asked", (c?.withdrawnAt ?? c?.grantedAt)?.toISOString().slice(0, 10) ?? "", c?.method === "PAPER" ? `Paper${c.evidenceNote ? ` (${c.evidenceNote})` : ""}` : c ? "Online" : ""]) } });
  if (cycles.length) {
    blocks.push({ h: 2, text: "What the school has done: graduated approach (assess, plan, do, review)" });
    for (const c of cycles.sort((a, b) => a.cycleNumber - b.cycleNumber)) {
      const prov = ((c.provisionJson as { what?: string; who?: string; frequency?: string; groupSize?: string; weeks?: string }[] | null) ?? []).map((p) => [p.what ?? "", p.who ?? "", p.frequency ?? "", p.groupSize ?? "", p.weeks ?? ""]);
      blocks.push({ h: 3, text: `Cycle ${c.cycleNumber}: ${c.startDate.toISOString().slice(0, 10)} to ${c.reviewDate?.toISOString().slice(0, 10) ?? "open"}` });
      if (c.needsSummary) blocks.push({ p: `Needs: ${c.needsSummary}` });
      if (c.outcomes) blocks.push({ p: `Outcomes sought: ${c.outcomes}` });
      if (prov.length) blocks.push({ table: { headers: ["Support", "Who", "How often", "Group size", "Weeks"], rows: prov } });
      if (c.entryData || c.exitData) blocks.push({ p: `Entry data: ${c.entryData ?? "none"}. Exit data: ${c.exitData ?? "none"}.` });
      if (c.reviewNotes) blocks.push({ p: `Review: ${c.reviewNotes}` });
    }
  }
  blocks.push({ h: 2, text: "Evidence checklist and cover sheet (APP-17)" });
  blocks.push({ p: "Missing items never stop a request: the local authority must still consider it." });
  blocks.push({ table: { headers: ["Item", "Status", "Who", "Note"], rows: items.map((i) => [i.label, i.status === "PRESENT" ? "Included" : i.status === "HELD_ELSEWHERE" ? "Held elsewhere" : i.status === "NOT_APPLICABLE" ? "Not applicable" : "Missing", i.owner, i.note ?? ""]) } });
  blocks.push({ h: 2, text: "Evidence index" });
  blocks.push(
    included.length
      ? { table: { headers: ["Document", "Type", "Added"], rows: included.map((f) => [f.filename, f.fileType, f.createdAt.toISOString().slice(0, 10)]) } }
      : { p: "No documents uploaded to eSEND. See the checklist for evidence held elsewhere." }
  );
  const manifest = {
    schema: "esend.assessment-request/0.1",
    generatedAt: new Date().toISOString(),
    requestId: r.id,
    caseId: r.caseId,
    route,
    legalBasis: info.legal,
    child: { name, dateOfBirth: pupil.dateOfBirth.toISOString().slice(0, 10), upn: pupil.upn ?? null, school: school?.name ?? null, addressWithheld: Boolean(pupil.addressRestricted) },
    requester: { name: requester?.name ?? null, role: requester?.role ?? null, onBehalfOf: onBehalf?.name ?? null },
    localAuthority: r.laName,
    familyView: isSchoolRoute(route) ? { informed: r.familyInformed, informedAt: r.familyInformedAt, view: r.familyView } : null,
    sections: Object.keys(sections),
    evidence: items.map((i) => ({ key: i.key, status: i.status })),
    documents: included.map((f) => ({ id: f.id, filename: f.filename, type: f.fileType, sha256: f.checksum })),
    withheld: { restrictedSafeguardingFiles: withheld, restrictedAddress: Boolean(pupil.addressRestricted) },
  };
  return { blocks, manifest, title: `Request for EHC needs assessment: ${name}` };
}

export const packHash = (html: string) => createHash("sha256").update(html).digest("hex");

/* ---------- T14: send and prove ---------- */

/**
 * Submit. A NATIVE LA receives it in eSEND; otherwise (B with its connector held, or C) the requester sends the
 * pack by the LA's channel and records it here. `confirm: true` is required, after seeing the pack (SUB-10).
 */
export async function submitRequest(user: SessionUser, pupil: Pupil, r: Req, b: Record<string, unknown>) {
  if (!canEdit(user, r)) throw new RequestError("FORBIDDEN", 403);
  if (b.confirm !== true) throw new RequestError("CONFIRM_REQUIRED", 400);
  if (isParentPool(user.role)) await requireFamilyWrite(user, pupil.id);
  const { laId, mode } = await councilModeForPupil(pupil.id);
  const now = new Date();
  let channel: string;
  let sentAt = now;
  let recipient: string | null;
  let reference: string | null = null;
  let deliveryNote: string | null = null;
  if (mode === "NATIVE" && (b.channel === undefined || b.channel === "ESEND")) {
    channel = "ESEND";
    recipient = r.laName ?? "the local authority";
  } else {
    channel = String(b.channel ?? "");
    if (!CHANNELS.includes(channel as (typeof CHANNELS)[number]) || channel === "ESEND") throw new RequestError("CHANNEL_REQUIRED", 400);
    recipient = cleanText(b.recipient, 300);
    if (!recipient) throw new RequestError("RECIPIENT_REQUIRED", 400);
    if (b.sentAt) {
      sentAt = new Date(String(b.sentAt));
      if (Number.isNaN(sentAt.getTime()) || sentAt > now) throw new RequestError("INVALID_DATE", 400);
    }
    reference = cleanText(b.reference, 200);
    if (channel === "POST" && !reference) throw new RequestError("TRACKING_REFERENCE_REQUIRED", 400);
    deliveryNote = cleanText(b.deliveryNote, 1000);
  }
  const external = channel !== "ESEND";
  const updated = await prisma.assessmentRequest.update({
    where: { id: r.id },
    data: {
      status: "SUBMITTED",
      submittedAt: sentAt,
      submittedById: user.id,
      channel,
      recipient,
      reference,
      deliveryNote,
      laMode: mode,
      // In eSEND the receipt is the acknowledgement; outside it, the requester records the LA's reply.
      acknowledgedAt: external ? null : sentAt,
      decisionDueBy: decisionDue(sentAt),
    },
  });
  await setCaseStatus(r.caseId, external ? "SUBMITTED_EXTERNAL" : "SUBMITTED", user.id, `Request sent (${CHANNEL_LABELS[channel as (typeof CHANNELS)[number]]})`);
  await gatewayFor(mode, laId).record({
    kind: "REQUEST_RECEIVED",
    pupilId: pupil.id,
    schoolId: pupil.tenantId,
    entityType: "AssessmentRequest",
    entityId: r.id,
    detail: { route: r.route, channel, recipient, reference, sentAt, onBehalfOfUserId: r.onBehalfOfUserId, familyView: r.familyView },
    actor: user,
    occurredAt: sentAt,
    source: external ? (isParentPool(user.role) ? "RECORDED_BY_FAMILY" : "RECORDED_BY_SCHOOL") : "LA_SCREEN",
  });
  // Acknowledge to the family and requester; tell the school when the family asked (brief event table).
  const family = await linkedFamily(pupil.id);
  const leads = await prisma.user.findMany({ where: { organisationId: pupil.tenantId, role: { in: SCHOOL_LEADS }, accessRevokedAt: null } });
  const link = `/app/pupils/${pupil.id}`;
  await notify([...family.map((f) => f.id), user.id, ...(isParentPool(user.role) ? leads.map((l) => l.id) : [])], "request", "A request for an EHC needs assessment has been sent", link);
  if (!external && laId) {
    const laStaff = await prisma.user.findMany({ where: { organisationId: laId, role: { in: LA }, accessRevokedAt: null } });
    const flag = r.familyView === "DISAGREES" ? " (the family does not agree)" : "";
    await notify(laStaff.map((s) => s.id), "request", `New request for an EHC needs assessment${flag}`, link);
  }
  await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "REQUEST_SUBMITTED", entityType: "AssessmentRequest", entityId: r.id, after: { channel, sentAt, mode, recipient } });
  return updated;
}

/** T14: the LA's acknowledgement, recorded by the requester (or school lead) when the LA is off eSEND. */
export async function recordAcknowledgement(user: SessionUser, pupil: Pupil, r: Req, b: Record<string, unknown>) {
  if (r.status !== "SUBMITTED") throw new RequestError("NOT_SUBMITTED", 409);
  if (!(r.requesterUserId === user.id || coAuthors(r).includes(user.id) || homeLead(user, pupil))) throw new RequestError("FORBIDDEN", 403);
  const at = b.at ? new Date(String(b.at)) : new Date();
  if (Number.isNaN(at.getTime()) || at > new Date() || (r.submittedAt && at < r.submittedAt)) throw new RequestError("INVALID_DATE", 400);
  const updated = await prisma.assessmentRequest.update({ where: { id: r.id }, data: { acknowledgedAt: at, reference: cleanText(b.reference, 200) || r.reference } });
  await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "REQUEST_ACKNOWLEDGED", entityType: "AssessmentRequest", entityId: r.id, after: { at, reportedBy: "requester" } });
  return updated;
}

export async function withdrawRequest(user: SessionUser, pupil: Pupil, r: Req, reason: string | null) {
  const rightsHolder = isParentPool(user.role) && (await linkedFamily(pupil.id)).some((f) => f.id === user.id);
  if (!(r.requesterUserId === user.id || rightsHolder)) throw new RequestError("FORBIDDEN", 403);
  if (r.status === "WITHDRAWN") throw new RequestError("ALREADY_WITHDRAWN", 409);
  const updated = await prisma.assessmentRequest.update({ where: { id: r.id }, data: { status: "WITHDRAWN", withdrawnAt: new Date() } });
  if (r.status === "SUBMITTED") await setCaseStatus(r.caseId, "WITHDRAWN", user.id, reason);
  await writeAudit({ tenantId: pupil.tenantId, actorId: user.id, actorRole: user.role, action: "REQUEST_WITHDRAWN", entityType: "AssessmentRequest", entityId: r.id, after: { reason } });
  return updated;
}

/* ---------- T17: tracker ---------- */

export function tracker(r: Req, caseStatus: string, now = new Date()) {
  const stage = CASE_STAGE[(r.status === "DRAFT" ? "READINESS_DRAFT" : r.status === "WITHDRAWN" ? "WITHDRAWN" : caseStatus) as CaseStatus] ?? CASE_STAGE.READINESS_DRAFT;
  let next: { label: string; due: string | null } | null = null;
  if (r.status === "DRAFT") next = { label: "Finish and send the request", due: null };
  else if (r.status === "SUBMITTED" && !r.acknowledgedAt) next = { label: "Council to acknowledge the request", due: null };
  else if (r.status === "SUBMITTED" && r.decisionDueBy) next = { label: "Council to decide whether to assess", due: r.decisionDueBy.toISOString().slice(0, 10) };
  return { ...stage, next, prompts: requestPrompts(r, caseStatus, now) };
}

/* ---------- T15: chase prompts, from the daily job ---------- */

export async function sendRequestPrompts(now = new Date()) {
  const open = await prisma.assessmentRequest.findMany({ where: { status: "SUBMITTED" } });
  let chased = 0;
  let week6 = 0;
  for (const r of open) {
    const c = await prisma.sendCase.findUnique({ where: { id: r.caseId } });
    const prompts = requestPrompts(r, c?.status ?? "SUBMITTED", now);
    const link = `/app/pupils/${r.pupilId}`;
    if (prompts.some((p) => p.kind === "CHASE") && !r.chasePromptedAt) {
      await notify([r.requesterUserId, ...coAuthors(r)], "request", "No acknowledgement from the council yet: you may want to check it arrived", link);
      await prisma.assessmentRequest.update({ where: { id: r.id }, data: { chasePromptedAt: now } });
      chased++;
    }
    if (prompts.some((p) => p.kind === "WEEK6") && !r.week6PromptedAt) {
      const family = await linkedFamily(r.pupilId);
      await notify([r.requesterUserId, ...family.map((f) => f.id)], "statutory", "The council's 6-week decision date has passed", link);
      await prisma.assessmentRequest.update({ where: { id: r.id }, data: { week6PromptedAt: now } });
      week6++;
    }
  }
  return { chased, week6 };
}

export { ROUTE_INFO, routeSections };
