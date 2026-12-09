/**
 * One-off clean-up for databases created before the invite flow existed.
 *
 * Finds every account whose password is still the old shared default ("Password123!"),
 * replaces it with an unusable random hash, and prints a one-time set-password link per account.
 * Also clears any legacy MFA secret that is not a valid base32 TOTP secret (e.g. "totp-dev-000000"),
 * so those users set up an authenticator app again through the printed link (MFA set-up happens only there).
 *
 * Dry run (default):  npx tsx scripts/rotate-default-passwords.ts
 * Apply changes:      npx tsx scripts/rotate-default-passwords.ts --apply
 *
 * The printed links let someone take over the account: deliver each only to its owner.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";

const LEGACY_DEFAULT = "Password123!";
const INVITE_TTL_MS = 1000 * 60 * 60 * 24 * 7;
const prisma = new PrismaClient();

function isBase32Secret(s: string) {
  return /^[A-Z2-7]{16,}$/.test(s);
}

async function main() {
  const apply = process.argv.includes("--apply");
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const users = await prisma.user.findMany();
  let rotated = 0;
  let mfaCleared = 0;

  for (const u of users) {
    const usesDefault = await bcrypt.compare(LEGACY_DEFAULT, u.passwordHash);
    const badMfa = u.mfaSecret != null && !isBase32Secret(u.mfaSecret);
    if (!usesDefault && !badMfa) continue;

    if (badMfa) {
      mfaCleared++;
      console.log(`${apply ? "CLEARED" : "WOULD CLEAR"} legacy MFA secret: ${u.email}`);
      if (apply) {
        await prisma.user.update({
          where: { id: u.id },
          data: { mfaSecret: null, mfaPendingSecret: null, mfaLastUsedStep: null },
        });
      }
    }

    if (usesDefault) {
      rotated++;
      if (!apply) {
        console.log(`WOULD ROTATE default password: ${u.email} (${u.role})`);
        continue;
      }
      const token = randomBytes(32).toString("base64url");
      await prisma.$transaction([
        prisma.user.update({
          where: { id: u.id },
          data: {
            passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
            passwordSetRequired: true,
          },
        }),
        prisma.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } }),
        prisma.passwordSetToken.updateMany({ where: { userId: u.id, usedAt: null }, data: { usedAt: new Date() } }),
        prisma.passwordSetToken.create({
          data: {
            userId: u.id,
            tokenHash: createHash("sha256").update(token).digest("hex"),
            purpose: "RESET",
            expiresAt: new Date(Date.now() + INVITE_TTL_MS),
          },
        }),
      ]);
      console.log(`ROTATED ${u.email} (${u.role}): ${base}/set-password?token=${token}`);
    }
  }

  console.log(
    `\n${apply ? "Done" : "Dry run"}: ${rotated} default password(s), ${mfaCleared} legacy MFA secret(s).` +
      (apply ? "" : " Re-run with --apply to change them.")
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
