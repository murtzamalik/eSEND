import { mkdir, writeFile, readFile } from "fs/promises";
import path from "path";
import net from "net";
import { sha256 } from "./crypto";

/**
 * Provider-neutral file storage and scanning (Q4-ready).
 * Storage: STORAGE_PROVIDER=local (default) writes under STORAGE_LOCAL_PATH. A UK object store is one more
 * adapter with the same three calls once Q4 is answered.
 * Scanning: SCANNER=clamav uses a ClamAV daemon (CLAMAV_HOST, CLAMAV_PORT, default 3310) over its standard
 * INSTREAM protocol. With no scanner configured, development accepts files except the EICAR test file, and
 * production refuses every upload so nothing unscanned is ever stored.
 */
const root = () => process.env.STORAGE_LOCAL_PATH || "./storage";

/** Keep letters, digits, dot, dash and underscore only, so a filename can never step outside its folder. */
export function safeFilename(name: string) {
  const base = path.basename(String(name || "file")).replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "");
  return (base || "file").slice(0, 120);
}

async function writeOnce(key: string, bytes: Buffer) {
  const full = path.join(root(), key);
  await mkdir(path.dirname(full), { recursive: true });
  // Write-once: never overwrite an existing file (B3).
  await writeFile(full, bytes, { flag: "wx" });
}

export async function storeOriginal(params: { tenantId: string; pupilId: string; filename: string; bytes: Buffer }) {
  const key = path.join(safeFilename(params.tenantId), safeFilename(params.pupilId), `${Date.now()}-${safeFilename(params.filename)}`);
  await writeOnce(key, params.bytes);
  return { key, checksumSha256: sha256(params.bytes) };
}

/** Uploads other than plans (review contributions, media). Kept apart from plan originals. */
export async function storeUpload(params: { tenantId: string; pupilId: string; kind: string; filename: string; bytes: Buffer }) {
  const key = path.join("uploads", safeFilename(params.tenantId), safeFilename(params.pupilId), safeFilename(params.kind), `${Date.now()}-${safeFilename(params.filename)}`);
  await writeOnce(key, params.bytes);
  return { key, checksumSha256: sha256(params.bytes) };
}

export async function readStored(key: string) {
  const base = path.resolve(root());
  const full = path.resolve(base, key);
  if (!full.startsWith(base + path.sep)) throw new Error("INVALID_STORAGE_KEY");
  return readFile(full);
}

/** What a file really is, from its first bytes, not its name. */
export function sniffType(bytes: Buffer): "pdf" | "docx" | "png" | "jpeg" | "text" | null {
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return "docx";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (!bytes.subarray(0, 4096).includes(0)) return "text";
  return null;
}

/** The standard EICAR anti-virus test string. String.raw keeps its backslash, which a plain literal would drop. */
export const EICAR = String.raw`X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`;

export type ScanResult = {
  /** True only when a scanner positively reported the file clean. */
  clean: boolean;
  /** infected: a signature matched. unavailable: no answer we can trust, so the file is refused but not called a virus. */
  verdict: "clean" | "infected" | "unavailable";
  engine: string;
  /** The signature name ClamAV reported, such as "Win.Test.EICAR_HDB-1". */
  signature?: string;
};

/** Read a clamd INSTREAM reply: "stream: OK", "stream: <name> FOUND", or "... ERROR". */
export function parseClamdReply(reply: string): Pick<ScanResult, "verdict" | "signature"> {
  const line = reply.replace(/\0/g, "").trim();
  if (/^(stream: )?OK$/.test(line)) return { verdict: "clean" };
  const found = /^(?:stream: )?(.+) FOUND$/.exec(line);
  if (found) return { verdict: "infected", signature: found[1].trim() };
  return { verdict: "unavailable" };
}

/** Send bytes to a clamd daemon over its INSTREAM protocol and return its raw reply. */
function clamInstream(bytes: Buffer, host: string, port: number, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host, port });
    let reply = "";
    sock.setTimeout(timeoutMs, () => sock.destroy(new Error("SCAN_TIMEOUT")));
    sock.on("error", reject);
    sock.on("data", (d) => (reply += d.toString()));
    sock.on("end", () => resolve(reply));
    sock.on("connect", () => {
      sock.write("zINSTREAM\0");
      for (let i = 0; i < bytes.length; i += 64 * 1024) {
        const chunk = bytes.subarray(i, i + 64 * 1024);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(chunk.length);
        sock.write(Buffer.concat([len, chunk]));
      }
      sock.end(Buffer.alloc(4));
    });
  });
}

/**
 * Scan an upload before anything is stored. Fails closed: a scanner that is down, times out or answers
 * with an error refuses the file (verdict "unavailable").
 */
export async function scanUpload(bytes: Buffer, env: NodeJS.ProcessEnv = process.env): Promise<ScanResult> {
  if ((env.SCANNER || "").toLowerCase() === "clamav") {
    try {
      const reply = await clamInstream(bytes, env.CLAMAV_HOST || "127.0.0.1", Number(env.CLAMAV_PORT || 3310), Number(env.CLAMAV_TIMEOUT_MS || 30_000));
      const { verdict, signature } = parseClamdReply(reply);
      return { clean: verdict === "clean", verdict, signature, engine: verdict === "unavailable" ? "clamav-error" : "clamav" };
    } catch {
      return { clean: false, verdict: "unavailable", engine: "clamav-unreachable" };
    }
  }
  if (env.NODE_ENV === "production") return { clean: false, verdict: "unavailable", engine: "no-scanner-configured" };
  const infected = bytes.toString("latin1").includes(EICAR);
  return { clean: !infected, verdict: infected ? "infected" : "clean", engine: "dev-eicar-check", signature: infected ? "EICAR test file" : undefined };
}

/** Remove a stored file during approved disposal (K9). Missing files are ignored. */
export async function deleteStored(key: string) {
  const { rm } = await import("fs/promises");
  const base = path.resolve(root());
  const full = path.resolve(base, key);
  if (!full.startsWith(base + path.sep)) throw new Error("INVALID_STORAGE_KEY");
  await rm(full, { force: true });
}
