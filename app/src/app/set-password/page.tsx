"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button, Input, Label } from "@/components/ui/primitives";

const ERROR_TEXT: Record<string, string> = {
  PASSWORD_REQUIRED: "Enter a password.",
  PASSWORD_TOO_SHORT: "Use at least 12 characters.",
  PASSWORD_TOO_LONG: "Use at most 200 characters.",
  PASSWORD_TOO_WEAK: "Choose a less guessable password.",
  INVALID_OR_EXPIRED_TOKEN: "This link has expired or has already been used. Ask the school for a new one.",
  MFA_CODE_REQUIRED: "Enter the 6-digit code from your authenticator app.",
  MFA_INVALID: "That code is not valid. Check the app shows eSEND and try the newest code.",
  MFA_SETUP_REQUIRED: "Reload this page to see your set-up code, then try again.",
};

type MfaEnrolment = { secret: string; otpauthUri: string; qrDataUrl: string };

function SetPasswordForm() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [valid, setValid] = useState<boolean | null>(null);
  const [mfa, setMfa] = useState<MfaEnrolment | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setValid(false);
      return;
    }
    void fetch(`/api/auth/set-password?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => {
        setValid(Boolean(d.valid));
        setMfa(d.mfaEnrolment ?? null);
      })
      .catch(() => setValid(false));
  }, [token]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, mfaCode: mfa ? mfaCode : undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(ERROR_TEXT[data.error] || data.error || "Could not set password");
        return;
      }
      setDone(data.email);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-[28px] border border-white/50 bg-white/70 p-8 shadow-lift backdrop-blur-md">
        <p className="font-display text-2xl font-semibold text-[var(--ink)]">
          {mfa ? "Set up your account" : "Set your password"}
        </p>
        {valid === null && <p className="mt-4 text-sm text-[var(--ink-muted)]">Checking your link…</p>}
        {valid === false && !done && (
          <p className="mt-4 text-sm text-rose-800">{ERROR_TEXT.INVALID_OR_EXPIRED_TOKEN}</p>
        )}
        {done && (
          <div className="mt-4 space-y-3 text-sm">
            <p>{mfa ? "Your password and two-step verification are set up" : "Your password is set"} for {done}.</p>
            <Link href="/login" className="font-medium text-[var(--accent)]">
              Sign in →
            </Link>
          </div>
        )}
        {valid && !done && (
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <Label htmlFor="password">New password (at least 12 characters)</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="confirm">Confirm password</Label>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            {mfa && (
              <div className="space-y-2 rounded-xl border border-[var(--line)] bg-white/60 p-3 text-sm">
                <p>
                  This account uses two-step verification. Scan this code with an authenticator app (for example
                  Microsoft Authenticator), then enter the 6-digit code it shows.
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mfa.qrDataUrl} alt="QR code for your authenticator app" width={200} height={200} />
                <p className="text-xs text-[var(--ink-muted)]">
                  Can&apos;t scan? Enter this key manually:{" "}
                  <code className="break-all">{mfa.secret.match(/.{1,4}/g)?.join(" ")}</code>
                </p>
                <Label htmlFor="mfa">Authenticator code</Label>
                <Input
                  id="mfa"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                />
              </div>
            )}
            {error && <p className="text-sm text-rose-800">{error}</p>}
            <Button className="w-full" size="lg" type="submit" disabled={busy}>
              {busy ? "Saving…" : mfa ? "Finish set-up" : "Set password"}
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center text-sm">Loading…</main>}>
      <SetPasswordForm />
    </Suspense>
  );
}
