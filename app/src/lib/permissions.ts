import { prisma } from "./db";
import type { SessionUser } from "./auth";
import { canAmendPlan } from "./rbac";

export async function assertPupilAccess(user: SessionUser, pupilId: string) {
  const pupil = await prisma.pupil.findUnique({ where: { id: pupilId } });
  if (!pupil) throw Object.assign(new Error("NOT_FOUND"), { code: "NOT_FOUND" });

  const blocked = await prisma.accessBlock.findFirst({
    where: { pupilId, blockedUserId: user.id },
  });
  if (blocked) throw Object.assign(new Error("ACCESS_BLOCKED"), { code: "ACCESS_BLOCKED" });

  if (user.role === "SYSTEM_ADMIN") {
    throw Object.assign(new Error("SYSADMIN_NO_PUPIL"), { code: "SYSADMIN_NO_PUPIL" });
  }

  if (user.role === "PARENT" || user.role === "PUPIL") {
    const link = await prisma.parentPupilLink.findFirst({
      where: { pupilId, parentUserId: user.id },
    });
    if (!link) throw Object.assign(new Error("FORBIDDEN"), { code: "FORBIDDEN" });
    return pupil;
  }

  if (canAmendPlan(user.role)) {
    return pupil;
  }

  const assignment = await prisma.pupilAssignment.findFirst({
    where: { pupilId, userId: user.id, active: true },
  });
  if (!assignment && user.organisationId !== pupil.tenantId) {
    const dual = await prisma.dualRegistration.findFirst({
      where: { pupilId, otherTenantId: user.organisationId || "" },
    });
    if (!dual) throw Object.assign(new Error("FORBIDDEN"), { code: "FORBIDDEN" });
  }
  if (!assignment && user.organisationId === pupil.tenantId) {
    // school staff in same tenant still need assignment except SENCO/HEAD/SCHOOL_ADMIN
    if (!["SENCO", "HEADTEACHER", "SCHOOL_ADMIN", "DPO"].includes(user.role)) {
      throw Object.assign(new Error("FORBIDDEN"), { code: "FORBIDDEN" });
    }
  }
  return pupil;
}

export function parentCanSeeApproval(status: string) {
  return status === "APPROVED" || status === "AUTO_PUBLISHED";
}
