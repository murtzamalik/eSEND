import net from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EICAR, parseClamdReply, scanUpload } from "./storage";

const PDF = Buffer.from("%PDF-1.4\nhello");

describe("ClamAV replies", () => {
  it("reads clean, infected and error answers, and fails closed on anything else", () => {
    expect(parseClamdReply("stream: OK\0")).toEqual({ verdict: "clean" });
    expect(parseClamdReply("stream: Eicar-Test-Signature FOUND\0")).toEqual({ verdict: "infected", signature: "Eicar-Test-Signature" });
    expect(parseClamdReply("INSTREAM size limit exceeded. ERROR\0").verdict).toBe("unavailable");
    expect(parseClamdReply("").verdict).toBe("unavailable");
    expect(parseClamdReply("stream: OK but not really").verdict).toBe("unavailable");
  });

  it("the EICAR constant is the real 68-byte test string, backslash included", () => {
    expect(EICAR).toHaveLength(68);
    expect(EICAR).toContain(`[4${String.fromCharCode(92)}PZX54`);
  });
});

/**
 * A stand-in clamd speaking the real INSTREAM protocol: it reassembles the length-prefixed chunks and answers
 * FOUND when the stream holds EICAR, so the client's framing is checked without ClamAV installed.
 */
describe("scanUpload against a clamd-protocol server", () => {
  let server: net.Server;
  let port = 0;
  let mode: "normal" | "error" | "hang" = "normal";
  const seen: Buffer[] = [];
  const open = new Set<net.Socket>();

  beforeAll(async () => {
    server = net.createServer({ allowHalfOpen: true }, (sock) => {
      open.add(sock);
      sock.on("close", () => open.delete(sock));
      let buf = Buffer.alloc(0);
      let header = false;
      const body: Buffer[] = [];
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        if (!header) {
          const nul = buf.indexOf(0);
          if (nul < 0) return;
          expect(buf.subarray(0, nul).toString()).toBe("zINSTREAM");
          buf = buf.subarray(nul + 1);
          header = true;
        }
        while (buf.length >= 4) {
          const len = buf.readUInt32BE(0);
          if (len === 0) {
            const all = Buffer.concat(body);
            seen.push(all);
            if (mode === "hang") return;
            if (mode === "error") return void sock.end("INSTREAM size limit exceeded. ERROR\0");
            return void sock.end(all.toString("latin1").includes(EICAR) ? "stream: Eicar-Test-Signature FOUND\0" : "stream: OK\0");
          }
          if (buf.length < 4 + len) return;
          body.push(buf.subarray(4, 4 + len));
          buf = buf.subarray(4 + len);
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as net.AddressInfo).port;
  });
  afterAll(() => {
    for (const s of open) s.destroy();
    return new Promise<void>((r) => server.close(() => r()));
  });

  const env = (extra: Record<string, string> = {}) =>
    ({ SCANNER: "clamav", CLAMAV_HOST: "127.0.0.1", CLAMAV_PORT: String(port), NODE_ENV: "production", ...extra }) as unknown as NodeJS.ProcessEnv;

  it("passes a clean file and sends every byte, across several chunks", async () => {
    mode = "normal";
    const big = Buffer.concat([PDF, Buffer.alloc(200 * 1024, 7)]);
    const r = await scanUpload(big, env());
    expect(r).toMatchObject({ clean: true, verdict: "clean", engine: "clamav" });
    expect(seen.at(-1)!.equals(big)).toBe(true);
  });

  it("blocks EICAR and names the signature", async () => {
    mode = "normal";
    const r = await scanUpload(Buffer.from(`%PDF-1.4 ${EICAR}`), env());
    expect(r).toMatchObject({ clean: false, verdict: "infected", signature: "Eicar-Test-Signature" });
  });

  it("refuses the file, without calling it a virus, when clamd answers with an error", async () => {
    mode = "error";
    expect(await scanUpload(PDF, env())).toMatchObject({ clean: false, verdict: "unavailable", engine: "clamav-error" });
  });

  it("refuses the file when clamd does not answer in time", async () => {
    mode = "hang";
    expect(await scanUpload(PDF, env({ CLAMAV_TIMEOUT_MS: "200" }))).toMatchObject({ clean: false, verdict: "unavailable", engine: "clamav-unreachable" });
  });

  it("refuses the file when nothing is listening", async () => {
    const r = await scanUpload(PDF, env({ CLAMAV_PORT: "1" }));
    expect(r).toMatchObject({ clean: false, verdict: "unavailable", engine: "clamav-unreachable" });
  });
});

/** Runs only where a real ClamAV daemon is available: CLAMAV_TEST_HOST=127.0.0.1 npx vitest run src/lib/scanner.test.ts */
describe.runIf(Boolean(process.env.CLAMAV_TEST_HOST))("real ClamAV daemon", () => {
  const env = { SCANNER: "clamav", CLAMAV_HOST: process.env.CLAMAV_TEST_HOST, CLAMAV_PORT: process.env.CLAMAV_TEST_PORT || "3310" } as unknown as NodeJS.ProcessEnv;
  it("accepts a clean file and blocks EICAR", async () => {
    expect(await scanUpload(PDF, env)).toMatchObject({ clean: true, engine: "clamav" });
    expect(await scanUpload(Buffer.from(EICAR), env)).toMatchObject({ clean: false, verdict: "infected" });
  });
});
