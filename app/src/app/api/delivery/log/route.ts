import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { logDelivery } from "@/lib/delivery";
import { assertPupilAccess } from "@/lib/permissions";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const body = await req.json();
  await assertPupilAccess(user, body.pupilId);
  try {
    const record = await logDelivery({
      ...body,
      authorId: user.id,
      authorRole: user.role,
      tenantId: user.organisationId!,
      occurredAt: new Date(body.occurredAt || Date.now()),
    });
    return NextResponse.json({ record });
  } catch (e) {
    const err = e as Error & { code?: string };
    return NextResponse.json({ error: err.code || err.message }, { status: 400 });
  }
}
