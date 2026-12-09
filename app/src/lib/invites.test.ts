import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";
import { createFakePrisma } from "@/test/fake-prisma";

const db = createFakePrisma();
vi.mock("@/lib/db", () => ({ prisma: db }));

const { linkParentsByEmail } = await import("./pupils");
const { consumePasswordSetToken } = await import("./invites");
const { login } = await import("./auth");

beforeEach(() => db.reset());

function tokenFrom(url: string) {
  return new URL(url).searchParams.get("token")!;
}

describe("parent invites", () => {
  it("new parents get no known password and a single-use invite link", async () => {
    const { linked, invites } = await linkParentsByEmail({
      pupilId: "p1",
      tenantId: "school_a",
      parentEmails: ["New.Parent@Example.com"],
      actorId: "senco",
      actorRole: "SENCO",
    });
    expect(linked).toHaveLength(1);
    const parent = db.user.rows[0];
    expect(parent.email).toBe("new.parent@example.com");
    expect(parent.passwordSetRequired).toBe(true);
    expect(await bcrypt.compare("Password123!", parent.passwordHash as string)).toBe(false);
    expect(invites).toHaveLength(1);
    expect(invites[0].url).toContain("/set-password?token=");
    // only the hash of the token is stored
    expect(JSON.stringify(db.passwordSetToken.rows)).not.toContain(tokenFrom(invites[0].url));

    expect((await login("new.parent@example.com", "Password123!")).error).toBe("PASSWORD_NOT_SET");

    const token = tokenFrom(invites[0].url);
    expect((await consumePasswordSetToken(token, "short")).error).toBe("PASSWORD_TOO_SHORT");
    const ok = await consumePasswordSetToken(token, "a long family passphrase");
    expect("ok" in ok && ok.ok).toBe(true);
    expect((await consumePasswordSetToken(token, "another long passphrase")).error).toBe(
      "INVALID_OR_EXPIRED_TOKEN"
    );

    const session = await login("new.parent@example.com", "a long family passphrase");
    expect(session.error).toBeUndefined();
  });

  it("a fresh invite invalidates the previous link", async () => {
    const first = await linkParentsByEmail({
      pupilId: "p1", tenantId: "school_a", parentEmails: ["x@example.com"], actorId: "s", actorRole: "SENCO",
    });
    const second = await linkParentsByEmail({
      pupilId: "p2", tenantId: "school_a", parentEmails: ["x@example.com"], actorId: "s", actorRole: "SENCO",
    });
    expect((await consumePasswordSetToken(tokenFrom(first.invites[0].url), "a long family passphrase")).error).toBe(
      "INVALID_OR_EXPIRED_TOKEN"
    );
    const ok = await consumePasswordSetToken(tokenFrom(second.invites[0].url), "a long family passphrase");
    expect("ok" in ok).toBe(true);
  });

  it("expired links are refused", async () => {
    const { invites } = await linkParentsByEmail({
      pupilId: "p1", tenantId: "school_a", parentEmails: ["y@example.com"], actorId: "s", actorRole: "SENCO",
    });
    db.passwordSetToken.rows[0].expiresAt = new Date(Date.now() - 1000);
    expect((await consumePasswordSetToken(tokenFrom(invites[0].url), "a long family passphrase")).error).toBe(
      "INVALID_OR_EXPIRED_TOKEN"
    );
  });

  it("does not issue invites for parents who already set a password", async () => {
    db.user.rows.push({ id: "par", email: "z@example.com", role: "PARENT", passwordSetRequired: false });
    const { invites } = await linkParentsByEmail({
      pupilId: "p1", tenantId: "school_a", parentEmails: ["z@example.com"], actorId: "s", actorRole: "SENCO",
    });
    expect(invites).toHaveLength(0);
  });
});
