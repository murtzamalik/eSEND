import { prisma } from "./db";
import { writeAudit } from "./audit";
import { createPasswordSetToken, unusablePasswordHash } from "./invites";
import type { Role, Pupil, PupilStatus, User } from "@prisma/client";

export const PUPIL_EXCEL_HEADERS = [
  "legalName",
  "preferredName",
  "dateOfBirth",
  "upn",
  "admissionNumber",
  "sex",
  "yearGroup",
  "tutorGroup",
  "homeLanguage",
  "senStatus",
  "startDate",
  "assigneeEmails",
  "parentEmails",
] as const;

export type PupilExcelHeader = (typeof PUPIL_EXCEL_HEADERS)[number];

export type PupilInput = {
  legalName: string;
  preferredName?: string | null;
  dateOfBirth: string | Date;
  upn?: string | null;
  admissionNumber?: string | null;
  sex?: string | null;
  yearGroup?: string | null;
  tutorGroup?: string | null;
  homeLanguage?: string | null;
  senStatus?: string | null;
  startDate?: string | Date | null;
  status?: PupilStatus;
};

export type PupilRowError = { row: number; field: string; message: string };

/** A set-password link for a parent account that has not been activated yet. */
export type ParentInvite = { email: string; url: string };

const SEN_STATUSES = new Set(["NONE", "SEN_SUPPORT", "EHCP", ""]);
const SEX_VALUES = new Set(["M", "F", "U", "X", ""]);
const STAFF_ASSIGN_ROLES: Role[] = ["SENCO", "TA", "TEACHER", "SCHOOL_ADMIN", "HEADTEACHER"];

function blank(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function parseEmails(raw: unknown): string[] {
  const s = blank(raw);
  if (!s) return [];
  return s
    .split(/[,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function parseDate(value: unknown, field: string, row: number, errors: PupilRowError[]): Date | null {
  const raw = blank(value);
  if (!raw) return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const d = new Date(excelEpoch + value * 86400000);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    errors.push({ row, field, message: "Invalid date — use YYYY-MM-DD" });
    return null;
  }
  return d;
}

export function normalizeSenStatus(v: string | null): string | null {
  if (!v) return null;
  const u = v.toUpperCase().replace(/\s+/g, "_");
  if (u === "SEN" || u === "SUPPORT") return "SEN_SUPPORT";
  if (u === "EHC" || u === "EHCP_PLAN") return "EHCP";
  return u;
}

export function validatePupilInput(
  input: Record<string, unknown>,
  row: number
): { data?: PupilInput; errors: PupilRowError[]; assigneeEmails: string[]; parentEmails: string[] } {
  const errors: PupilRowError[] = [];
  const legalName = blank(input.legalName);
  if (!legalName) errors.push({ row, field: "legalName", message: "Required" });

  const dob = parseDate(input.dateOfBirth, "dateOfBirth", row, errors);
  if (!dob && !errors.some((e) => e.field === "dateOfBirth")) {
    errors.push({ row, field: "dateOfBirth", message: "Required" });
  }

  const upn = blank(input.upn)?.toUpperCase() ?? null;
  if (upn && upn.length < 6) errors.push({ row, field: "upn", message: "UPN looks too short" });

  const sexRaw = blank(input.sex)?.toUpperCase() ?? null;
  if (sexRaw && !SEX_VALUES.has(sexRaw)) {
    errors.push({ row, field: "sex", message: "Use M, F, U or X" });
  }

  const senStatus = normalizeSenStatus(blank(input.senStatus));
  if (senStatus && !SEN_STATUSES.has(senStatus)) {
    errors.push({ row, field: "senStatus", message: "Use NONE, SEN_SUPPORT or EHCP" });
  }

  const startDate = parseDate(input.startDate, "startDate", row, errors);
  const assigneeEmails = parseEmails(input.assigneeEmails);
  const parentEmails = parseEmails(input.parentEmails);

  if (errors.length || !legalName || !dob) {
    return { errors, assigneeEmails, parentEmails };
  }

  return {
    errors: [],
    assigneeEmails,
    parentEmails,
    data: {
      legalName,
      preferredName: blank(input.preferredName),
      dateOfBirth: dob,
      upn,
      admissionNumber: blank(input.admissionNumber),
      sex: sexRaw,
      yearGroup: blank(input.yearGroup),
      tutorGroup: blank(input.tutorGroup),
      homeLanguage: blank(input.homeLanguage),
      senStatus,
      startDate,
      status: "ACTIVE",
    },
  };
}

export function displayName(p: Pick<Pupil, "legalName" | "preferredName">) {
  if (p.preferredName && p.preferredName !== p.legalName) {
    return `${p.preferredName} (${p.legalName})`;
  }
  return p.legalName;
}

export function formatDob(d: Date) {
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function ageYears(dob: Date, at = new Date()) {
  let age = at.getFullYear() - dob.getFullYear();
  const m = at.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && at.getDate() < dob.getDate())) age -= 1;
  return age;
}

export async function setPupilAssignments(params: {
  pupilId: string;
  tenantId: string;
  userIds: string[];
  actorId: string;
  actorRole: Role;
}) {
  const unique = [...new Set(params.userIds.filter(Boolean))];
  const staff = await prisma.user.findMany({
    where: {
      id: { in: unique },
      organisationId: params.tenantId,
      role: { in: STAFF_ASSIGN_ROLES },
    },
  });
  const okIds = new Set(staff.map((s) => s.id));
  const missing = unique.filter((id) => !okIds.has(id));
  if (missing.length) {
    throw Object.assign(new Error("INVALID_ASSIGNEES"), {
      code: "INVALID_ASSIGNEES",
      message: "Some assignee users are not school staff in this tenant",
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.pupilAssignment.updateMany({
      where: {
        pupilId: params.pupilId,
        ...(unique.length ? { userId: { notIn: unique } } : {}),
      },
      data: { active: false },
    });
    if (!unique.length) {
      await tx.pupilAssignment.updateMany({
        where: { pupilId: params.pupilId },
        data: { active: false },
      });
    }
    for (const userId of unique) {
      await tx.pupilAssignment.upsert({
        where: { pupilId_userId: { pupilId: params.pupilId, userId } },
        create: { pupilId: params.pupilId, userId, active: true },
        update: { active: true },
      });
    }
  });

  await writeAudit({
    tenantId: params.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PUPIL_ASSIGNMENTS_SET",
    entityType: "Pupil",
    entityId: params.pupilId,
    after: { userIds: unique },
  });
}

/** Create or reuse a PARENT user and link ONLY to this pupil. Never auto-links everyone. */
export async function linkParentsByEmail(params: {
  pupilId: string;
  tenantId: string;
  parentEmails: string[];
  actorId: string;
  actorRole: Role;
  replace?: boolean;
}) {
  const emails = [...new Set(params.parentEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const linked: User[] = [];
  const invites: ParentInvite[] = [];

  if (params.replace) {
    await prisma.parentPupilLink.deleteMany({ where: { pupilId: params.pupilId } });
  }

  for (const email of emails) {
    let user = await prisma.user.findUnique({ where: { email } });
    if (user) {
      if (user.role !== "PARENT" && user.role !== "PUPIL") {
        throw Object.assign(new Error("NOT_A_PARENT"), {
          code: "NOT_A_PARENT",
          message: `${email} exists but is not a parent account`,
        });
      }
    } else {
      const local = email.split("@")[0] || "Parent";
      const name = local.replace(/[._]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      user = await prisma.user.create({
        data: {
          email,
          name,
          role: "PARENT",
          organisationId: params.tenantId,
          // No shared default password: the parent sets their own via a one-time invite link.
          passwordHash: await unusablePasswordHash(),
          passwordSetRequired: true,
          mfaEnabled: false,
          identityPool: "parent_external",
        },
      });
    }
    if (user.passwordSetRequired) {
      const invite = await createPasswordSetToken({ userId: user.id, createdById: params.actorId });
      invites.push({ email, url: invite.url });
    }

    const existingLink = await prisma.parentPupilLink.findFirst({
      where: { pupilId: params.pupilId, parentUserId: user.id },
    });
    if (!existingLink) {
      await prisma.parentPupilLink.create({
        data: {
          pupilId: params.pupilId,
          parentUserId: user.id,
          hasParentalResponsibility: true,
        },
      });
    }
    linked.push(user);
  }

  await writeAudit({
    tenantId: params.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PUPIL_PARENTS_LINKED",
    entityType: "Pupil",
    entityId: params.pupilId,
    after: { emails, invitesIssued: invites.map((i) => i.email) },
  });

  return { linked, invites };
}

export async function unlinkParent(params: {
  pupilId: string;
  parentUserId: string;
  tenantId: string;
  actorId: string;
  actorRole: Role;
}) {
  await prisma.parentPupilLink.deleteMany({
    where: { pupilId: params.pupilId, parentUserId: params.parentUserId },
  });
  await writeAudit({
    tenantId: params.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PUPIL_PARENT_UNLINKED",
    entityType: "Pupil",
    entityId: params.pupilId,
    after: { parentUserId: params.parentUserId },
  });
}

export async function createPupil(params: {
  tenantId: string;
  actorId: string;
  actorRole: Role;
  input: PupilInput;
  assignActor?: boolean;
  assigneeUserIds?: string[];
  parentEmails?: string[];
}) {
  const { data, errors } = validatePupilInput(params.input as unknown as Record<string, unknown>, 0);
  if (!data || errors.length) {
    throw Object.assign(new Error("VALIDATION"), { code: "VALIDATION", errors });
  }

  if (data.upn) {
    const dup = await prisma.pupil.findFirst({
      where: { tenantId: params.tenantId, upn: data.upn },
    });
    if (dup) {
      throw Object.assign(new Error("UPN_EXISTS"), { code: "UPN_EXISTS", pupilId: dup.id });
    }
  }

  const pupil = await prisma.pupil.create({
    data: {
      tenantId: params.tenantId,
      legalName: data.legalName,
      preferredName: data.preferredName,
      dateOfBirth: new Date(data.dateOfBirth),
      upn: data.upn,
      admissionNumber: data.admissionNumber,
      sex: data.sex,
      yearGroup: data.yearGroup,
      tutorGroup: data.tutorGroup,
      homeLanguage: data.homeLanguage,
      senStatus: data.senStatus,
      startDate: data.startDate ? new Date(data.startDate) : null,
      status: data.status || "ACTIVE",
    },
  });

  const assigneeIds = new Set<string>(params.assigneeUserIds || []);
  if (params.assignActor !== false) assigneeIds.add(params.actorId);

  if (assigneeIds.size) {
    await setPupilAssignments({
      pupilId: pupil.id,
      tenantId: params.tenantId,
      userIds: [...assigneeIds],
      actorId: params.actorId,
      actorRole: params.actorRole,
    });
  }

  // Parents ONLY when explicitly provided — never auto-link demo parent to every child
  let parentInvites: ParentInvite[] = [];
  if (params.parentEmails?.length) {
    ({ invites: parentInvites } = await linkParentsByEmail({
      pupilId: pupil.id,
      tenantId: params.tenantId,
      parentEmails: params.parentEmails,
      actorId: params.actorId,
      actorRole: params.actorRole,
    }));
  }

  await writeAudit({
    tenantId: params.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PUPIL_CREATE",
    entityType: "Pupil",
    entityId: pupil.id,
    after: {
      legalName: pupil.legalName,
      upn: pupil.upn,
      yearGroup: pupil.yearGroup,
      assignees: [...assigneeIds],
      parents: params.parentEmails || [],
    },
  });

  return Object.assign(pupil, { parentInvites });
}

export async function resolveStaffEmails(
  tenantId: string,
  emails: string[]
): Promise<{ userIds: string[]; missing: string[] }> {
  if (!emails.length) return { userIds: [], missing: [] };
  const users = await prisma.user.findMany({
    where: {
      organisationId: tenantId,
      email: { in: emails },
      role: { in: STAFF_ASSIGN_ROLES },
    },
  });
  const found = new Set(users.map((u) => u.email.toLowerCase()));
  return {
    userIds: users.map((u) => u.id),
    missing: emails.filter((e) => !found.has(e)),
  };
}

export async function bulkCreatePupils(params: {
  tenantId: string;
  actorId: string;
  actorRole: Role;
  rows: Record<string, unknown>[];
}) {
  const prepared: Array<{
    row: number;
    data: PupilInput;
    assigneeEmails: string[];
    parentEmails: string[];
  }> = [];
  const errors: PupilRowError[] = [];
  const seenUpn = new Set<string>();

  params.rows.forEach((raw, i) => {
    const row = i + 2;
    const { data, errors: rowErrors, assigneeEmails, parentEmails } = validatePupilInput(raw, row);
    errors.push(...rowErrors);
    if (!data) return;
    if (data.upn) {
      if (seenUpn.has(data.upn)) {
        errors.push({ row, field: "upn", message: "Duplicate UPN in file" });
      }
      seenUpn.add(data.upn);
    }
    prepared.push({ row, data, assigneeEmails, parentEmails });
  });

  if (!prepared.length && !errors.length) {
    errors.push({ row: 0, field: "_file", message: "No pupil rows found" });
  }

  const upns = prepared.map((p) => p.data.upn).filter(Boolean) as string[];
  if (upns.length) {
    const existing = await prisma.pupil.findMany({
      where: { tenantId: params.tenantId, upn: { in: upns } },
      select: { upn: true },
    });
    const existingSet = new Set(existing.map((e) => e.upn));
    for (const p of prepared) {
      if (p.data.upn && existingSet.has(p.data.upn)) {
        errors.push({ row: p.row, field: "upn", message: "UPN already exists in this school" });
      }
    }
  }

  for (const p of prepared) {
    if (p.assigneeEmails.length) {
      const { missing } = await resolveStaffEmails(params.tenantId, p.assigneeEmails);
      for (const m of missing) {
        errors.push({
          row: p.row,
          field: "assigneeEmails",
          message: `No school staff account for ${m}`,
        });
      }
    }
  }

  if (errors.length) {
    return { ok: false as const, errors, created: [] as Array<Pupil & { parentInvites: ParentInvite[] }> };
  }

  const created: Array<Pupil & { parentInvites: ParentInvite[] }> = [];
  for (const p of prepared) {
    const { userIds } = await resolveStaffEmails(params.tenantId, p.assigneeEmails);
    const pupil = await createPupil({
      tenantId: params.tenantId,
      actorId: params.actorId,
      actorRole: params.actorRole,
      input: p.data,
      assignActor: true,
      assigneeUserIds: userIds,
      parentEmails: p.parentEmails,
    });
    created.push(pupil);
  }

  await writeAudit({
    tenantId: params.tenantId,
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "PUPIL_BULK_IMPORT",
    entityType: "Organisation",
    entityId: params.tenantId,
    after: { count: created.length },
  });

  return { ok: true as const, errors: [], created };
}
