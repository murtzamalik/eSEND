"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui/primitives";

/** R1: where the LA wants safeguarding concerns copied (its children's services front door or MASH). */
export function FrontDoorContact() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void fetch("/api/la/safeguarding-contact").then(async (r) => r.ok && setEmail((await r.json()).email ?? ""));
  }, []);
  return (
    <Card className="space-y-2 p-4 text-sm">
      <h2 className="font-display text-lg font-semibold">Safeguarding front door</h2>
      <p className="text-[var(--ink-muted)]">
        When anyone raises a safeguarding concern about a child at one of your schools, this address gets an email saying so. The email names no child: the receiving team contacts the school&apos;s safeguarding lead.
      </p>
      <label className="flex flex-wrap items-center gap-2">
        Email
        <input type="email" className="min-w-64 rounded-md border border-[var(--line)] bg-white px-2 py-1" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="mash@council.gov.uk" />
      </label>
      <Button
        size="sm"
        onClick={async () => {
          const r = await fetch("/api/la/safeguarding-contact", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
          setMsg(r.ok ? "Saved." : "That is not a valid email address.");
        }}
      >
        Save
      </Button>
      {msg && <p role="status">{msg}</p>}
    </Card>
  );
}
