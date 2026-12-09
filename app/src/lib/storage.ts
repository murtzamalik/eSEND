import { mkdir, writeFile, readFile } from "fs/promises";
import path from "path";
import { sha256 } from "./crypto";

const root = process.env.STORAGE_LOCAL_PATH || "./storage";

export async function storeOriginal(params: {
  tenantId: string;
  pupilId: string;
  filename: string;
  bytes: Buffer;
}) {
  const key = path.join(params.tenantId, params.pupilId, `${Date.now()}-${params.filename}`);
  const full = path.join(root, key);
  await mkdir(path.dirname(full), { recursive: true });
  // Write-once: never overwrite an existing original (B3).
  await writeFile(full, params.bytes, { flag: "wx" });
  return { key, checksumSha256: sha256(params.bytes) };
}

export async function readStored(key: string) {
  const base = path.resolve(root);
  const full = path.resolve(base, key);
  if (!full.startsWith(base + path.sep)) throw new Error("INVALID_STORAGE_KEY");
  return readFile(full);
}

/** Hook for malware scanning — replace with ClamAV/S3 scanner in production. */
export async function scanUpload(bytes: Buffer): Promise<{ clean: boolean; engine: string }> {
  void bytes.length; return { clean: true, engine: "noop-dev-scanner" };
}
