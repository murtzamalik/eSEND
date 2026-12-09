import type { SessionUser } from "./auth";
import { requirePupilAccess } from "./authz";

/**
 * Read access to a pupil. Kept for existing callers; throws an AuthzError whose `code`
 * is NOT_FOUND, FORBIDDEN or SYSADMIN_NO_PUPIL (a block looks like FORBIDDEN).
 * New code should call requirePupilAccess with the access mode it needs.
 */
export async function assertPupilAccess(user: SessionUser, pupilId: string) {
  return requirePupilAccess(user, pupilId, "read");
}

export function parentCanSeeApproval(status: string) {
  return status === "APPROVED" || status === "AUTO_PUBLISHED";
}
