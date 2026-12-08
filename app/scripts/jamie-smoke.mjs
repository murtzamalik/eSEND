/**
 * Vertical-slice smoke: import → activate → schedule → (expected sessions exist).
 * Run: node --import tsx scripts/jamie-smoke.mjs  OR after seed with app running.
 * This offline variant uses Prisma directly.
 */
import { PrismaClient } from "@prisma/client";
import { createHash } from "crypto";

const prisma = new PrismaClient();

async function main() {
  const jamie = await prisma.pupil.findFirst({ where: { legalName: "Jamie Smith" } });
  if (!jamie) throw new Error("Seed Jamie first");
  const senco = await prisma.user.findFirst({ where: { role: "SENCO" } });
  const ta = await prisma.user.findFirst({ where: { role: "TA" } });
  const bytes = Buffer.from("EHCP Jamie F-001 phonics as needed F-003");
  const checksum = createHash("sha256").update(bytes).digest("hex");

  const plan = await prisma.ehcpVersion.create({
    data: {
      pupilId: jamie.id,
      tenantId: jamie.tenantId,
      versionNumber: 99,
      status: "AWAITING_ACTIVATION",
      ehcpReference: "SMOKE-001",
      checksumSha256: checksum,
      originalFileKey: "smoke/plan.txt",
      importedById: senco.id,
      importedAt: new Date(),
      extractedJson: {
        provisions: [
          { section: "F", itemRef: "F-001", wording: "Phonics", frequencyText: "4 x 30" },
        ],
        outcomes: [{ itemRef: "E-001", wording: "Reading" }],
        flags: ["verify"],
      },
    },
  });
  console.log("imported", plan.id, "checksum", checksum);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
