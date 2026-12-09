import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakePrisma } from "@/test/fake-prisma";
import { seedTwoSchools } from "@/test/tenant-fixture";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));

const { requirePupilAccess, requirePlanAccess, requireCanAdministerUser, requireAssignee, requireDeliveryRecordAccess, listableTenantIds } =
  await import("./authz");

let u: ReturnType<typeof seedTwoSchools>;
beforeEach(() => {
  u = seedTwoSchools(db);
});

const allowed = (p: Promise<unknown>) => expect(p).resolves.toBeTruthy();
const denied = (p: Promise<unknown>, code = "FORBIDDEN") => expect(p).rejects.toMatchObject({ code });

describe("requirePupilAccess: school isolation", () => {
  it("a SENCo cannot reach another school's pupil in any mode", async () => {
    for (const mode of ["read", "record", "home", "plan"] as const) {
      await denied(requirePupilAccess(u.sencoB, "jamie", mode));
    }
  });

  it("a SENCo has full access to their own school's pupil", async () => {
    for (const mode of ["read", "record", "home", "plan"] as const) {
      await allowed(requirePupilAccess(u.sencoA, "jamie", mode));
    }
  });

  it("a DPO from another school cannot export or read", async () => {
    await denied(requirePupilAccess(u.dpoB, "jamie", "home"));
    await allowed(requirePupilAccess(u.dpoA, "jamie", "home"));
  });

  it("TAs need an active assignment and never get home/plan rights", async () => {
    await denied(requirePupilAccess(u.taA, "jamie", "read"));
    db.pupilAssignment.rows.push({ id: "a1", pupilId: "jamie", userId: "taA", active: true });
    await allowed(requirePupilAccess(u.taA, "jamie", "record"));
    await denied(requirePupilAccess(u.taA, "jamie", "home"));
    await denied(requirePupilAccess(u.taA, "jamie", "plan"));
    db.pupilAssignment.rows[0].active = false;
    await denied(requirePupilAccess(u.taA, "jamie", "read"));
  });

  it("parents read linked children only, and cannot write", async () => {
    await allowed(requirePupilAccess(u.parentA, "jamie", "read"));
    await denied(requirePupilAccess(u.parentA, "jamie", "record"));
    await denied(requirePupilAccess(u.parentA, "bea", "read"));
    await denied(requirePupilAccess(u.parentB, "jamie", "read"));
  });

  it("LA users reach only pupils at schools in their own LA", async () => {
    await allowed(requirePupilAccess(u.la1, "jamie", "read"));
    await allowed(requirePupilAccess(u.la1, "jamie", "plan"));
    await denied(requirePupilAccess(u.la1, "jamie", "record"));
    await denied(requirePupilAccess(u.la1, "bea", "read"));
    await denied(requirePupilAccess(u.la2, "jamie", "plan"));
  });

  it("dual registration gives the other school's leaders read access only", async () => {
    db.dualRegistration.rows.push({ id: "d1", pupilId: "jamie", otherTenantId: "schoolB" });
    await allowed(requirePupilAccess(u.sencoB, "jamie", "read"));
    await denied(requirePupilAccess(u.sencoB, "jamie", "home"));
    await denied(requirePupilAccess(u.sencoB, "jamie", "plan"));
    await denied(requirePupilAccess(u.taB, "jamie", "read"));
  });

  it("system admins and blocked users are refused; unknown pupils are 404", async () => {
    await denied(requirePupilAccess(u.sysadmin, "jamie", "read"), "SYSADMIN_NO_PUPIL");
    db.accessBlock.rows.push({ id: "b1", pupilId: "jamie", blockedUserId: "sencoA" });
    await denied(requirePupilAccess(u.sencoA, "jamie", "read"), "FORBIDDEN");
    await denied(requirePupilAccess(u.sencoB, "nobody", "read"), "NOT_FOUND");
  });
});

describe("record-level helpers resolve the pupil from the record", () => {
  it("plans and delivery records follow their pupil's school", async () => {
    await denied(requirePlanAccess(u.sencoB, "planJamie", "plan"));
    await allowed(requirePlanAccess(u.sencoA, "planJamie", "plan"));
    await denied(requireDeliveryRecordAccess(u.sencoB, "drJamie", "home"));
    await allowed(requireDeliveryRecordAccess(u.sencoA, "drJamie", "home"));
  });
});

describe("requireCanAdministerUser", () => {
  it("school staff can only revoke users of their own school", async () => {
    await denied(requireCanAdministerUser(u.sencoB, "sencoA"));
    await denied(requireCanAdministerUser(u.sencoB, "la1user"));
    await allowed(requireCanAdministerUser(u.sencoA, "taA"));
  });

  it("parents can be revoked only by a school their child attends", async () => {
    await allowed(requireCanAdministerUser(u.sencoA, "parentA"));
    await denied(requireCanAdministerUser(u.sencoA, "parentB"));
  });

  it("LA admins stay in their LA, nobody revokes themselves, TAs cannot revoke", async () => {
    await allowed(requireCanAdministerUser(u.laAdmin1, "la1user"));
    await denied(requireCanAdministerUser(u.laAdmin1, "la2user"));
    await denied(requireCanAdministerUser(u.sencoA, "sencoA"), "CANNOT_REVOKE_SELF");
    await denied(requireCanAdministerUser(u.taA, "taA"));
    await denied(requireCanAdministerUser(u.sencoA, "sysadmin"));
    await allowed(requireCanAdministerUser(u.sysadmin, "sencoB"));
  });
});

describe("senior school accounts", () => {
  it("a SENCo cannot manage the school admin or DPO; the school admin can", async () => {
    await denied(requireCanAdministerUser(u.sencoA, "adminA"));
    await denied(requireCanAdministerUser(u.sencoA, "dpoA"));
    await allowed(requireCanAdministerUser(u.adminA, "dpoA"));
    await allowed(requireCanAdministerUser(u.adminA, "sencoA"));
  });
});

describe("requireAssignee", () => {
  it("only accepts outside professionals already linked to the pupil's school", async () => {
    type PupilArg = Parameters<typeof requireAssignee>[1];
    const jamie = db.pupil.rows.find((p) => p.id === "jamie") as unknown as PupilArg;
    const bea = db.pupil.rows.find((p) => p.id === "bea") as unknown as PupilArg;
    db.user.rows.push({ ...u.taA, id: "otB", role: "EXTERNAL_PROFESSIONAL", organisationId: "schoolB", accessRevokedAt: null });
    await expect(requireAssignee("otB", jamie)).rejects.toMatchObject({ code: "INVALID_ASSIGNEE" });
    await requireAssignee("otB", bea);
    db.pupilAssignment.rows.push({ id: "pa-otB", pupilId: "jamie", userId: "otB", active: true });
    await expect(requireAssignee("otB", jamie)).resolves.toMatchObject({ id: "otB" });
  });
});

describe("listableTenantIds", () => {
  it("never returns other schools", async () => {
    expect(await listableTenantIds(u.sencoA)).toEqual(["schoolA"]);
    expect(await listableTenantIds(u.la1)).toEqual(["schoolA"]);
    expect(await listableTenantIds(u.sysadmin)).toEqual([]);
    expect(await listableTenantIds({ ...u.sencoA, organisationId: null })).toEqual([]);
  });
});
