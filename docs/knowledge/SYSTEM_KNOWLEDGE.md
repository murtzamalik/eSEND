# eSEND — System Knowledge Book (AI / Cursor Handoff)

**Audience:** teammate AI tools (Cursor, Claude, etc.) and human engineers onboarding to the repo.  
**Status:** living handoff baseline as of 8 December 2026.  
**Product baseline:** Solution Lock v1 (4 Nov 2026) + User Stories v3 (85 stories: 79 Must, 6 Should).

---

## 0. How to use this document (trust order)

When instructions conflict, resolve in this order:

1. **[`docs/eSEND_Solution_Lock_v1.md`](../eSEND_Solution_Lock_v1.md)** — frozen product / NFR / out-of-scope decisions (change requires written CR).
2. **`eSEND_User_Stories_v3.docx`** — canonical functional backlog (85 stories).  
   Note: [`docs/user-stories.md`](../user-stories.md) is a **lean subset** for early usable release — do **not** treat it as the full backlog.
3. **This file** — implementation map of what exists in code today.
4. **Live code** under `app/src/` and `app/prisma/schema.prisma` — source of truth for behaviour.
5. **[`docs/knowledge/CONVERSATION_HISTORY.md`](./CONVERSATION_HISTORY.md)** — why decisions were made, what was excluded, chronology.

**Developer brief** (`Developer_brief_EHCP_app_v4.docx`) wins over stories if they conflict, until a CR updates both (Solution Lock §3).

---

## 1. Product definition

eSEND is a **UK education web app** for the **live operational record** of EHCP provision and impact.

| eSEND is | eSEND is not |
|----------|--------------|
| Live evidence of what was delivered vs planned | The legal EHCP document itself |
| School operational layer linked to a plan version | A school MIS |
| Gap visibility + audit trail | A generic document drive |
| Concern routing toward school DSL process | A safeguarding system (CPOMS/MyConcern replacement) |

**EHCP** = Education, Health and Care Plan (statutory England SEND plan).

### Two-layer model (locked)

- **Layer 1 — Official EHCP:** immutable for school users. Only LA roles issue new versions / amendments. Original file stored write-once with checksum.
- **Layer 2 — Live delivery:** expected sessions, delivery logs, observations, comments, reports, actions, outcomes ratings — linked **by reference** to a plan version. Never written back into the EHCP.

Schools may add provision clearly labelled **“not part of the EHCP.”**

### Success criteria (locked)

- Provision vs impact answerable in **under a minute**
- Gaps (**NO_RECORD** / missed) visible by default
- Full append-only audit trail
- Hard tenant isolation
- Parent visibility gated by approval / auto-publish

---

## 2. Invariants (must never break)

From Solution Lock + `app/README.md`:

1. **INV-1** Non-LA cannot mutate Layer 1 plan content (API enforced + audited). Endpoint `PATCH /api/plans/[id]/mutate` exists to **deny and audit**.
2. **INV-2** Layer 2 records link to a specific plan version (`EhcpVersion`).
3. **INV-3** Expected sessions are server-generated; unlogged sessions surface as `NO_RECORD`.
4. **INV-4** Delivery ≠ observation (separate models and APIs).
5. **INV-5** Parent sees only `APPROVED` or `AUTO_PUBLISHED` content.
6. **INV-6** Server stamps (UTC legal timestamps; UI Europe/London).
7. **INV-7** Tenant isolation (organisation / pupil home school); dual registration via explicit links only.

Additional hard rules:

- System admin must **not** browse pupil PHI / content.
- Access revoke invalidates sessions **immediately** (not only at cookie expiry).
- No unmarked AI professional judgement.
- Integrations must never block day-one provision logging.
- Non-prod uses synthetic data only.

---

## 3. Tech stack

| Layer | Choice | Notes |
|-------|--------|-------|
| Framework | Next.js **15.1.0** (App Router) | `output: "standalone"` |
| UI | React **19**, Tailwind **3.4** | Custom primitives in `src/components/ui` |
| Language | TypeScript **5** | End-to-end |
| ORM / DB | Prisma **5.22** → PostgreSQL | Schema-first; **`db push`**, no migrations folder |
| Auth | Custom cookie + DB `Session` | `bcryptjs` + `jose`; **not** NextAuth |
| Validation | Zod **4** | |
| Spreadsheets | `xlsx` | Pupil import / template |
| Tests | Vitest **4** | 4 unit files; no Playwright in repo |
| Runtime image | `node:22-bookworm-slim` | All-in-one Docker (Postgres inside container) |

Path aliases and app root: everything runnable lives under **`app/`**.

---

## 4. Repository map

```text
eSEND/                          ← git root (clone this)
  README.md                     ← human entry
  docs/
    knowledge/
      SYSTEM_KNOWLEDGE.md       ← this file
      CONVERSATION_HISTORY.md   ← decisions timeline
    eSEND_Solution_Lock_v1.md
    user-stories.md             ← lean subset
    eSEND_User_Stories_v3.docx  ← CANONICAL backlog
    delivery/                   ← TRACEABILITY, pilot gates, runbooks
    qa/                         ← browser QA plan + results
    *.docx / ehcp-blueprint.html
  app/                          ← Next.js application
    prisma/schema.prisma
    prisma/seed.ts
    src/app/                    ← pages + API routes
    src/components/
    src/lib/                    ← domain modules
    src/middleware.ts
    docs/                       ← copy of delivery docs (in-app / pilot page)
    Dockerfile, docker-compose.yml
  .github/workflows/            ← CI at monorepo root if present
```

**Important:** `app/docs/` mirrors delivery/pilot/runbooks for the in-app `/docs/pilot` page. Prefer **root `docs/`** as the teammate/AI source of truth.

---

## 5. Architecture overview

```mermaid
flowchart TB
  Browser --> NextApp
  NextApp --> Middleware
  Middleware -->|cookie presence| AppRoutes
  AppRoutes --> AuthLib
  AuthLib --> SessionTable
  AppRoutes --> DomainLibs
  DomainLibs --> Prisma
  Prisma --> Postgres
  DomainLibs --> AuditEvent
  PlanVault --> ObjectStorage
```

### Auth and session

- Cookie name: `esend_session` (httpOnly, sameSite=lax; `secure` only when env enables it — required for local HTTP Docker).
- Session row stores **hashed** token, expiry, revocation, lastSeen.
- Sliding renewal (~8h window; client keepalive ~4 min via `/api/auth/refresh`).
- MFA: professionals with `mfaEnabled`; demo accepts code `000000`.
- Middleware only checks cookie **presence**; real validity is in `getSessionUser` / API guards.

### RBAC (high level)

| Capability | Roles |
|------------|-------|
| Amend Layer 1 | `LA_USER`, `LA_ADMIN` |
| Approve narratives / delivery review | `SENCO`, `HEADTEACHER` |
| Manage pupils (create/import/access) | `SENCO`, `SCHOOL_ADMIN`, `HEADTEACHER` |
| Family portal | `PARENT`, `PUPIL` |
| System (non-PHI) | `SYSTEM_ADMIN` — blocked from pupil content |
| Restricted school admin | `SCHOOL_ADMIN` — sections C/D/J/K limited; no narratives |

Access rules in `permissions.ts`:

- Parents/pupils → linked pupils only (`ParentPupilLink`)
- TA/Teacher → assigned pupils (`PupilAssignment`) unless elevated
- LA → broad access
- `AccessBlock` overrides
- Dual registration can grant cross-setting access

### Domain modules (`app/src/lib/`)

| File | Responsibility |
|------|----------------|
| `db.ts` | Prisma singleton |
| `crypto.ts` | SHA-256, token hash, bcrypt, constant-time compare |
| `audit.ts` | Append-only `AuditEvent` |
| `auth.ts` / `session.ts` | Login, cookies, revoke, session user |
| `rbac.ts` | Role capability helpers |
| `permissions.ts` | Pupil-level access + parent visibility |
| `nav.ts` | Role nav matrix, home redirect, path ACL |
| `pupils.ts` | Create, validate, bulk import, assignments, parent links |
| `storage.ts` | Local object store; malware scan **noop** in dev |
| `plan-vault.ts` | Import, checksum, extract (demo), activate, LA amend |
| `sessions-engine.ts` | Expected session generation + gap visibility |
| `delivery.ts` | Log, late entry, auto-publish, review, history |
| `reviews.ts` | Statutory dates, review packs, freeze, contributions |
| `reports.ts` | Reports, word limits, addenda |
| `trust.ts` | Concerns, SAR compile, consent/deletion/breach helpers |

---

## 6. Data model summary

Source: `app/prisma/schema.prisma`.

### Enums

- `OrgType`: SCHOOL, LA, HEALTH, SOCIAL_CARE, SUPPLIER
- `Role`: SYSTEM_ADMIN, LA_USER, LA_ADMIN, SOCIAL_WORKER, SENCO, TEACHER, TA, OTHER_PROVIDER, SCHOOL_ADMIN, HEADTEACHER, PARENT, PUPIL, HEALTH_PROFESSIONAL, EXTERNAL_PROFESSIONAL, INDEPENDENT_REVIEWER, DPO
- `PlanStatus`: DRAFT, AWAITING_ACTIVATION, CURRENT, SUPERSEDED, WITHDRAWN, CEASED, AMENDED
- `DeliveryStatus`: DELIVERED, PARTIAL, MISSED, CANCELLED, ALTERED, NO_RECORD
- `ApprovalStatus`: DRAFT, SUBMITTED, APPROVED, RETURNED, REJECTED, WITHDRAWN, AUTO_PUBLISHED
- `Audience`: STAFF, SENCO_ONLY, PARENT, LA, HEALTH, SOCIAL_CARE, CUSTOM
- `PupilStatus`: ACTIVE, LEFT

### Core entities

**Tenant / identity:** `Organisation`, `OrgSetting`, `User`, `Session`

**Pupil access:** `Pupil` (home `tenantId`), `DualRegistration`, `PupilAssignment`, `ParentPupilLink`, `AccessBlock`

**Plan vault:** `EhcpVersion`, `PlanAmendment`, `ProvisionItem`, `Outcome`, `OutcomeRating`

**Ops:** `CalendarException`, `ExpectedSession`, `DeliveryRecord`, `RecordHistory`, `Observation`, `Comment`, `Report`, `ReportAddendum`, `ActionItem`

**Voice / reviews / trust:** `AboutMeProfile`, `PupilVoice`, `ReviewPack`, `ReviewContribution`, `Concern`, `ConsentRecord`, `RetentionPolicy`, `DeletionCertificate`, `BreachIncident`, `NotificationPreference`, `AuditEvent`

Schema is **push-based** today (no `prisma/migrations` history). Docker entrypoint runs `prisma db push`.

---

## 7. Roles, navigation, demo credentials

### Nav matrix (`nav.ts`)

| Role | Nav |
|------|-----|
| PARENT / PUPIL | Family only → `/app/parent` |
| SYSTEM_ADMIN | System only → `/app` (non-PHI) |
| SENCO | Pupils, My Day, Approvals, Pilot gates |
| TA / TEACHER | Pupils, My Day |
| HEADTEACHER | Pupils, Approvals |
| SCHOOL_ADMIN | Pupils, Pilot gates |
| LA_USER / LA_ADMIN | Pupils |
| DPO | Pupils, Pilot gates |

Homes: parents → `/app/parent`; TA/Teacher → `/app/my-day`; else → `/app`.

### Seeded demo users (`prisma/seed.ts`)

Password for all: **`Password123!`**  
Professionals MFA: **`000000`**

| Email | Role |
|-------|------|
| senco@school.test | SENCO |
| ta@school.test | TA |
| teacher@school.test | TEACHER |
| admin@school.test | SCHOOL_ADMIN |
| head@school.test | HEADTEACHER |
| la@council.test | LA_USER |
| laadmin@council.test | LA_ADMIN |
| dpo@school.test | DPO |
| sysadmin@esend.test | SYSTEM_ADMIN |
| parent@home.test | PARENT (Jamie) |
| parent2@home.test | PARENT (Aisha) |

Orgs: Anytown Example Primary (school), Anytown Council (LA).  
Pupils: Jamie Smith, Aisha Khan (assigned to school staff; separate parents).  
Org setting: `simple_log_auto_publish=true`.

---

## 8. Pages (App Router)

| Path | Purpose |
|------|---------|
| `/` | Public landing |
| `/login` | Demo role picker + credentials |
| `/app` | Pupil workspace / system home |
| `/app/my-day` | Daily expected-session capture |
| `/app/approvals` | Delivery approval queue |
| `/app/parent` | Family portal (approved content) |
| `/app/pupils/new` | Create pupil |
| `/app/pupils/import` | Excel bulk import |
| `/app/pupils/[id]` | Pupil detail vertical slice |
| `/docs/pilot` | Pilot gates surface |

Layouts: `app/layout.tsx` (root), `app/app/layout.tsx` (shell + session), role-guarded layouts for new/import.

---

## 9. API routes

### Auth
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/refresh`
- `GET /api/auth/sso/status` — **OIDC stub only**

### Pupils / staff / onboard
- `GET|POST /api/pupils`
- `POST /api/pupils/import` (`dryRun` supported)
- `GET /api/pupils/template`
- `GET|PUT /api/pupils/[id]/access`
- `GET /api/pupils/[id]/dashboard`
- `GET /api/staff`
- `POST /api/onboarding/import-validate` — lightweight; prefer `/api/pupils/import?dryRun=1`

### Plans
- `POST /api/plans/import`
- `POST /api/plans/[id]/activate`
- `POST /api/plans/amend`
- `PATCH /api/plans/[id]/mutate` — deny + audit

### Provision / delivery
- `GET /api/my-day`
- `POST /api/provisions/[id]/schedule`
- `POST /api/delivery/log`
- `POST /api/delivery/review`
- `POST /api/observations`
- `POST /api/calendar/exceptions`
- `POST /api/actions`

### Comments / reports / outcomes
- `POST /api/comments`
- `POST /api/reports`
- `PATCH /api/outcomes/[id]`
- `POST|PATCH /api/outcomes/[id]/ratings`

### Reviews / trust / notify / admin
- `POST /api/reviews`
- `POST /api/concerns`
- `GET /api/dpo/sar/[pupilId]`
- `GET|PUT /api/notifications/preferences`
- `POST /api/access/revoke`

---

## 10. Implemented vs stub vs schema-only

### Implemented (usable in demo / pilot slice)
- Custom auth, MFA demo, revoke, keepalive
- Role nav + page/API guards
- Pupil CRUD, Excel import, per-pupil staff assignment and parent links
- Parent portal with approval filtering
- EHCP import / activate / LA amend path / mutate deny
- Schedule → expected sessions → My Day → delivery log → review
- Observations, comments, reports APIs
- Outcomes ratings APIs
- Review pack create/freeze APIs
- Concerns raise/escalate APIs
- SAR compile API
- Notification preferences API
- Audit on critical actions

### Demo-grade / stubs
- EHCP extraction in `plan-vault.ts` — deterministic demo extractor (Jamie-like defaults), **not** production NLP
- Malware scan — `noop-dev-scanner`
- SSO — status stub only
- Pupil detail UI actions — vertical-slice / sample plan import controls

### Schema / lib present, little or no UI
- `AboutMeProfile`, `PupilVoice`
- `ConsentRecord`, `RetentionPolicy`, `DeletionCertificate`, `BreachIncident`
- Trust helpers `recordConsent`, `openBreach`, `approveDeletion` (lib only)
- Dual registration used in access logic; no management UI

### Explicitly deferred (Solution Lock §6)
- Native iOS/Android; offline-first; break-glass
- Day-one deep LA/MIS/FHIR integrations
- Unmarked AI; bulk report copy
- Replacing safeguarding systems; early trust aggregates
- SMS/push; SCIM/JML until later phase
- Anything beyond English MVP

---

## 11. Local and Docker setup

### Local (preferred for development)

```bash
git clone https://github.com/murtzamalik/eSEND.git
cd eSEND/app
cp .env.example .env
npm install
# ensure Postgres reachable per DATABASE_URL
npm run db:push
npm run db:seed
npm run dev
```

Defaults from `.env.example`:
- `DATABASE_URL=postgresql://esend:esend@localhost:5432/esend?schema=public`
- `SESSION_SECRET=dev-session-secret-change-in-production-min-32-chars`
- `APP_URL=http://localhost:3000`
- local storage under `./storage`

### Docker (all-in-one)

```bash
cd app
npm run docker:deploy   # or docker:up
```

- Compose service `esend` maps **`3005:3000`**
- Postgres runs **inside** the same container; volumes `esend_pgdata`, `esend_storage`
- Entrypoint: init Postgres → `prisma db push` → seed if empty → Next start

### Scripts (`app/package.json`)
`dev`, `build`, `start`, `lint`, `test`, `test:watch`, `db:up`, `db:push`, `db:seed`, `db:generate`, `db:migrate`, `docker:*`

---

## 12. Testing and QA status

| Layer | Status |
|-------|--------|
| Vitest unit | 4 files (`rbac`, `plan-vault`, `reports`, `reviews`) — pass locally |
| Browser QA | Manual plan + results in `docs/qa/` — **SHIP for pilot demo** on auth/RBAC/Jamie slice |
| E2E / Playwright | Not committed |
| CI | Root `.github/workflows` may exist; do not assume full green pipeline |

Formal QA covered: auth, role isolation, Jamie vertical slice, key negatives.  
**Not fully browser-proven:** full review epic UI, SAR UI, LA amend UI, concerns end-to-end, full 85-story catalog.  
Late fixes (per-pupil assignment + parent linking) landed **after** the main QA results doc — re-evidence before live data.

---

## 13. Pilot / legal gates (before live pupil data)

From Solution Lock §8 and `docs/delivery/pilot/`:

1. DPIA + DSAs signed  
2. Pen test completed; critical/high closed or risk-owned  
3. Acceptance scenarios **1–29** evidenced  
4. Restore drill (RPO 24h / RTO 8h)  
5. Accessibility sample (WCAG 2.2 AA)  
6. **GATE-LEGAL-01** solicitor confirmation (rights transfer / capacity)  
7. Support / breach readiness  
8. SENCo + LA champion staging sign-off  

Repo has **checklists and technical annexes**, not closed signed evidence for all gates. Current product verdict: **pilot demo**, not live-pupil-data approval.

---

## 14. Modules ↔ epics (traceability)

See also [`docs/delivery/TRACEABILITY.md`](../delivery/TRACEABILITY.md):

| Epic | Module paths |
|------|----------------|
| A Access | `auth.ts`, `permissions.ts`, `api/access` |
| B Plan | `plan-vault.ts`, `api/plans` |
| C Provision | `sessions-engine.ts`, provisions schedule API |
| D Capture | `delivery.ts`, `api/my-day` |
| E Approve / Reports | delivery review, `reports.ts` |
| F Gaps | sessions-engine gaps, `api/actions` |
| G Impact | `api/pupils/[id]/dashboard` |
| H Portal | parent filters in permissions |
| I Reviews | `reviews.ts` |
| J LA amend | `issueAmendment` in plan-vault |
| K Trust | `trust.ts` |
| L Notify | `NotificationPreference` |
| M Onboard | pupils import / onboarding validate |
| NFR | `audit.ts`, `storage.ts`, CI |

---

## 15. Pointers — do not duplicate blindly

| Doc | Use for |
|-----|---------|
| [`eSEND_Solution_Lock_v1.md`](../eSEND_Solution_Lock_v1.md) | Locked product rules D-01…D-17, NFR, exclusions |
| `eSEND_User_Stories_v3.docx` | Full Must/Should backlog |
| [`user-stories.md`](../user-stories.md) | Lean early-release subset only |
| [`delivery/TRACEABILITY.md`](../delivery/TRACEABILITY.md) | Epic → code map |
| [`delivery/pilot/*`](../delivery/pilot/) | Legal, DPIA annex, acceptance, pen-test checklist |
| [`delivery/runbooks/*`](../delivery/runbooks/) | Revoke, backup/restore, breach |
| [`qa/BROWSER_QA_*`](../qa/) | Pilot-demo QA evidence |
| [`CONVERSATION_HISTORY.md`](./CONVERSATION_HISTORY.md) | Chronology, included/excluded, open gaps |
| `app/README.md` | Quick start + invariants |

---

## 16. Guidance for AI agents working in this repo

1. Read Solution Lock + this file before proposing scope changes.  
2. Never “helpfully” mutate Layer 1 for school roles.  
3. Prefer extending existing `src/lib/*` domain modules over inventing parallel services.  
4. Keep parent visibility approval-gated.  
5. Do not commit `.env`, secrets, `node_modules`, `.next`, or real pupil data.  
6. Should items are in product scope but may be phased — do not silently drop Musts.  
7. If a Must from brief/v3 has no story and no NFR, raise a CR — do not skip silently.

*Document control: docs/knowledge/SYSTEM_KNOWLEDGE.md · pairs with Solution Lock v1 and CONVERSATION_HISTORY.md*
