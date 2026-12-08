# eSEND

Production baseline implementation for the Interactive EHCP management app (Solution Lock v1 + User Stories v3).

## Stack

Next.js 15 · TypeScript · PostgreSQL · Prisma · Vitest · local object storage

## Quick start

```bash
cd app
cp .env.example .env
npm run db:up
npm run db:push
npm run db:seed
npm run dev
```

Sign in: `senco@school.test` / `Password123!` / MFA `000000`

## Invariants

1. Non-LA cannot mutate Layer 1 plan content (API enforced + audited)
2. Layer 2 links to plan version
3. Expected sessions auto-generated; gaps show as NO_RECORD
4. Delivery ≠ observation
5. Parent sees approved/auto-published only
6. Server stamps
7. Tenant isolation

## Phases

P0 foundation through P6 pilot gates — see `docs/TRACEABILITY.md` and `docs/pilot/`.
