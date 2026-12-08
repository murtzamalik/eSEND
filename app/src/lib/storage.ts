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
  await writeFile(full, params.bytes);
  return { key, checksumSha256: sha256(params.bytes) };
}

export async function readStored(key: string) {
  return readFile(path.join(root, key));
}

/** Hook for malware scanning — replace with ClamAV/S3 scanner in production. */
export async function scanUpload(bytes: Buffer): Promise<{ clean: boolean; engine: string }> {
  void bytes.length; return { clean: true, engine: "noop-dev-scanner" };
}
