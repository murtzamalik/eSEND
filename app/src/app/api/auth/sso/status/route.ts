import { NextResponse } from "next/server";

/** SSO prep (D-12 / P5): OIDC-ready stub — Entra/Google wiring behind flag. */
export async function GET() {
  return NextResponse.json({
    enabled: process.env.SSO_ENABLED === "true",
    providers: ["microsoft-entra-id", "google-workspace"],
    status: "prepared",
    note: "Password+MFA is MVP; SSO ships when SSO_ENABLED=true and IdP credentials configured.",
  });
}
