"use client";

import { Button } from "@/components/ui/primitives";

export function ApproveButtons({ id }: { id: string }) {
  async function act(decision: string) {
    await fetch("/api/delivery/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ recordId: id, decision }),
    });
    location.reload();
  }
  return (
    <div className="mt-3 flex gap-2">
      <Button size="sm" onClick={() => void act("APPROVE")}>
        Approve
      </Button>
      <Button size="sm" variant="secondary" onClick={() => void act("RETURN")}>
        Return
      </Button>
    </div>
  );
}
