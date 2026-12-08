# Immediate access revocation (A11)

1. School admin / LA admin / SENCo calls revoke API or UI.
2. System sets `accessRevokedAt` and revokes all sessions (`revokedAt`).
3. Next request fails auth — no wait until cookie expiry alone.
4. Audit action `ACCESS_REVOKE_IMMEDIATE`.
