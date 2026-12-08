"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button, Input, Label } from "@/components/ui/primitives";
import { homeForRole } from "@/lib/nav";

const DEMO_ACCOUNTS = [
  { email: "senco@school.test", role: "SENCO", mfa: true },
  { email: "ta@school.test", role: "TA", mfa: true },
  { email: "teacher@school.test", role: "TEACHER", mfa: true },
  { email: "admin@school.test", role: "SCHOOL_ADMIN", mfa: true },
  { email: "head@school.test", role: "HEADTEACHER", mfa: true },
  { email: "la@council.test", role: "LA_USER", mfa: true },
  { email: "laadmin@council.test", role: "LA_ADMIN", mfa: true },
  { email: "parent@home.test", role: "PARENT", mfa: false },
  { email: "dpo@school.test", role: "DPO", mfa: true },
  { email: "sysadmin@esend.test", role: "SYSTEM_ADMIN", mfa: true },
] as const;

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("senco@school.test");
  const [password, setPassword] = useState("Password123!");
  const [mfaCode, setMfaCode] = useState("000000");
  const [needsMfa, setNeedsMfa] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const expired = params.get("reason") === "session_expired";
  const nextParam = params.get("next");

  function pickAccount(acc: (typeof DEMO_ACCOUNTS)[number]) {
    setEmail(acc.email);
    setPassword("Password123!");
    setNeedsMfa(acc.mfa);
    setMfaCode(acc.mfa ? "000000" : "");
    setError("");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email, password, mfaCode: needsMfa ? mfaCode : undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      const roleHome = homeForRole(data.user.role);
      const dest =
        nextParam && nextParam.startsWith("/app")
          ? nextParam
          : roleHome;
      // Parent forced away from school ops next= if present
      const finalDest =
        (data.user.role === "PARENT" || data.user.role === "PUPIL") && nextParam?.includes("/app/") && !nextParam.includes("/parent")
          ? roleHome
          : dest;
      router.push(finalDest);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(15,118,110,0.2),transparent_40%),radial-gradient(circle_at_80%_80%,rgba(14,116,144,0.14),transparent_45%)]" />
      <div className="relative grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-white/50 bg-white/70 shadow-lift backdrop-blur-md lg:grid-cols-[1.05fr_0.95fr]">
        <section className="border-b border-[var(--line)] bg-[var(--sidebar)] p-8 text-white lg:border-b-0 lg:border-r lg:border-white/10">
          <Link href="/" className="font-display text-2xl font-semibold tracking-tight">
            eSEND
          </Link>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-white/65">
            Choose a demo role. Each account sees only the modules it is allowed to operate.
          </p>
          <ul className="mt-6 max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
            {DEMO_ACCOUNTS.map((acc) => (
              <li key={acc.email}>
                <button
                  type="button"
                  onClick={() => pickAccount(acc)}
                  className={`w-full rounded-xl px-3 py-2.5 text-left text-sm transition ${
                    email === acc.email ? "bg-white/15 text-white" : "text-white/70 hover:bg-white/8 hover:text-white"
                  }`}
                >
                  <span className="block font-medium">{acc.role.replaceAll("_", " ")}</span>
                  <span className="block text-xs opacity-70">{acc.email}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="p-8 sm:p-10">
          <p className="font-display text-2xl font-semibold text-[var(--ink)]">Sign in</p>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Password for all demos: <code className="text-xs">Password123!</code>
            {needsMfa ? " · MFA 000000" : " · no MFA"}
          </p>
          {expired && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Your session expired. Please sign in again.
            </p>
          )}
          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input id="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {needsMfa && (
              <div>
                <Label htmlFor="mfa">MFA code</Label>
                <Input id="mfa" inputMode="numeric" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} />
              </div>
            )}
            {error && <p className="text-sm text-rose-800">{error}</p>}
            <Button className="w-full" size="lg" type="submit" disabled={busy}>
              {busy ? "Signing in…" : "Continue"}
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center text-sm text-[var(--ink-muted)]">Loading…</main>}>
      <LoginForm />
    </Suspense>
  );
}
