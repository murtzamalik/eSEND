import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

/**
 * Caller: prisma db seed / docker entry. Schemas: User, Pupil, PupilAssignment, ParentPupilLink.
 * Demonstrates per-pupil parents (Jamie→parent@home.test, Aisha→parent2@home.test) + TA/Teacher assignments.
 * User: "arent visbile on TA, Teacher, second every student is being added in the same parent… complete flow"
 */
const prisma = new PrismaClient();

/** Demo accounts share one known password, so never seed a production database by accident. */
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Password123!";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error(
      "Refusing to seed demo accounts with NODE_ENV=production. Set ALLOW_DEMO_SEED=true only for a throwaway demo database."
    );
  }
  // The audit lock (npm run db:audit-lock) marks a database whose history must be kept: never wipe it.
  const locked = await prisma.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_trigger WHERE tgname = 'audit_event_no_delete'`;
  if (Number(locked[0]?.n ?? 0) > 0) {
    throw new Error(
      "This database has the append-only audit lock, so the demo seed will not wipe it. Use a fresh database (for example `npx prisma db push --force-reset` on a throwaway one)."
    );
  }
  await prisma.auditEvent.deleteMany();
  await prisma.passwordSetToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.deliveryRecord.deleteMany();
  await prisma.expectedSession.deleteMany();
  await prisma.provisionItem.deleteMany();
  await prisma.outcome.deleteMany();
  await prisma.ehcpVersion.deleteMany();
  await prisma.pupilAssignment.deleteMany();
  await prisma.parentPupilLink.deleteMany();
  await prisma.pupil.deleteMany();
  await prisma.orgSetting.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organisation.deleteMany();

  const la = await prisma.organisation.create({
    data: { name: "Anytown Council", type: "LA" },
  });
  const school = await prisma.organisation.create({
    data: { name: "Anytown Example Primary", type: "SCHOOL", laId: la.id },
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const users: Array<{ email: string; name: string; role: Role; organisationId: string; mfa?: boolean }> = [
    { email: "senco@school.test", name: "Sam SENCo", role: "SENCO", organisationId: school.id, mfa: true },
    { email: "ta@school.test", name: "Taylor TA", role: "TA", organisationId: school.id, mfa: true },
    { email: "teacher@school.test", name: "Terry Teacher", role: "TEACHER", organisationId: school.id, mfa: true },
    { email: "admin@school.test", name: "Alex Admin", role: "SCHOOL_ADMIN", organisationId: school.id, mfa: true },
    { email: "head@school.test", name: "Harper Head", role: "HEADTEACHER", organisationId: school.id, mfa: true },
    { email: "la@council.test", name: "Lee LA Officer", role: "LA_USER", organisationId: la.id, mfa: true },
    { email: "laadmin@council.test", name: "Lana LA Admin", role: "LA_ADMIN", organisationId: la.id, mfa: true },
    { email: "parent@home.test", name: "Pat Parent", role: "PARENT", organisationId: school.id },
    { email: "parent2@home.test", name: "Priya Parent", role: "PARENT", organisationId: school.id },
    { email: "dpo@school.test", name: "Drew DPO", role: "DPO", organisationId: school.id, mfa: true },
    { email: "sysadmin@esend.test", name: "Sys Admin", role: "SYSTEM_ADMIN", organisationId: school.id, mfa: true },
  ];

  const created: Record<string, string> = {};
  for (const u of users) {
    const row = await prisma.user.create({
      data: {
        email: u.email,
        name: u.name,
        role: u.role,
        organisationId: u.organisationId,
        passwordHash,
        mfaEnabled: Boolean(u.mfa),
        // No shared MFA code: each MFA user enrols an authenticator app on first sign-in.
        mfaSecret: null,
        identityPool: u.role === "PARENT" ? "parent_external" : "professional",
      },
    });
    if (u.email === "parent@home.test") created["PARENT"] = row.id;
    else if (u.email === "parent2@home.test") created["PARENT2"] = row.id;
    else created[u.role] = row.id;
    if (u.email.startsWith("ta")) created["TA"] = row.id;
    if (u.email.startsWith("senco")) created["SENCO"] = row.id;
    if (u.email.startsWith("la@")) created["LA_USER"] = row.id;
  }

  const jamie = await prisma.pupil.create({
    data: {
      tenantId: school.id,
      legalName: "Jamie Smith",
      preferredName: "Jamie",
      dateOfBirth: new Date("2017-04-03T00:00:00.000Z"),
      upn: "A123456789012",
      admissionNumber: "ADM-1001",
      sex: "M",
      homeLanguage: "English",
      yearGroup: "Year 4",
      tutorGroup: "4B",
      senStatus: "EHCP",
      startDate: new Date("2021-09-01T00:00:00.000Z"),
      status: "ACTIVE",
    },
  });

  const aisha = await prisma.pupil.create({
    data: {
      tenantId: school.id,
      legalName: "Aisha Khan",
      preferredName: "Aisha",
      dateOfBirth: new Date("2016-11-12T00:00:00.000Z"),
      upn: "B987654321098",
      admissionNumber: "ADM-1002",
      sex: "F",
      homeLanguage: "Urdu",
      yearGroup: "Year 5",
      tutorGroup: "5A",
      senStatus: "SEN_SUPPORT",
      startDate: new Date("2023-09-01T00:00:00.000Z"),
      status: "ACTIVE",
    },
  });

  for (const role of ["SENCO", "TA", "TEACHER", "SCHOOL_ADMIN", "HEADTEACHER"]) {
    const id = created[role];
    if (id) {
      await prisma.pupilAssignment.create({
        data: { pupilId: jamie.id, userId: id, active: true },
      });
      await prisma.pupilAssignment.create({
        data: { pupilId: aisha.id, userId: id, active: true },
      });
    }
  }
  await prisma.parentPupilLink.create({
    data: {
      pupilId: jamie.id,
      parentUserId: created["PARENT"],
      hasParentalResponsibility: true,
    },
  });
  await prisma.parentPupilLink.create({
    data: {
      pupilId: aisha.id,
      parentUserId: created["PARENT2"],
      hasParentalResponsibility: true,
    },
  });

  await prisma.orgSetting.create({
    data: { organisationId: school.id, key: "simple_log_auto_publish", value: "true" },
  });

  console.log(
    JSON.stringify(
      { schoolId: school.id, laId: la.id, jamieId: jamie.id, aishaId: aisha.id, users: created },
      null,
      2
    )
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
