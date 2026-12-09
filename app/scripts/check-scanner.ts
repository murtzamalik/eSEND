/**
 * Prove the configured virus scanner works before go-live, and after any change to it.
 * Sends a clean file and the EICAR test file through the same scanUpload() every upload uses.
 *   SCANNER=clamav CLAMAV_HOST=127.0.0.1 CLAMAV_PORT=3310 npx tsx scripts/check-scanner.ts
 * Exits 0 only if the clean file passes and EICAR is blocked by ClamAV itself.
 */
import { EICAR, scanUpload } from "../src/lib/storage";

async function main() {
  const clean = await scanUpload(Buffer.from("%PDF-1.4\n% eSEND scanner check: an ordinary clean file\n"));
  const eicar = await scanUpload(Buffer.from(EICAR));
  console.log("clean file :", JSON.stringify(clean));
  console.log("EICAR file :", JSON.stringify(eicar));
  const problems: string[] = [];
  if (!clean.clean) problems.push(`clean file was not accepted (${clean.verdict}, ${clean.engine})`);
  if (eicar.verdict !== "infected") problems.push(`EICAR was not detected (${eicar.verdict}, ${eicar.engine})`);
  if ((process.env.SCANNER || "").toLowerCase() !== "clamav") problems.push("SCANNER is not set to clamav, so this only exercised the development check");
  if (problems.length) {
    console.error("FAIL:\n- " + problems.join("\n- "));
    process.exit(1);
  }
  console.log(`PASS: ClamAV at ${process.env.CLAMAV_HOST || "127.0.0.1"}:${process.env.CLAMAV_PORT || 3310} accepts clean files and blocks EICAR.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
