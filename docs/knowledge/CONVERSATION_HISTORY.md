# eSEND — Conversation History & Decisions Knowledge Book

**Audience:** teammate AI tools and humans who need the full path from discovery → lock → build → QA → handoff.  
**Companion:** [`SYSTEM_KNOWLEDGE.md`](./SYSTEM_KNOWLEDGE.md) (what the system is today).  
**Primary transcript:** [eSEND Build And QA](8fbf2dc2-00fb-468b-bfc4-849a58bf8c92)

---

## 0. How to use this document

- Use this file to understand **why** scope looks the way it does, what was **included**, what was **excluded**, and what remains **open**.
- Do **not** reopen locked Solution Lock decisions without a written change request.
- Prefer Solution Lock + User Stories v3 over informal chat memory when implementing.

---

## 1. Chronology

### 1.1 Discovery and product framing (3 Nov 2026)

Started from supplied EHCP materials (blank template, example plan, developer brief v4). Core conclusion: the workflow **is digitizable**, but the product must be a **two-layer** system — official EHCP stays authoritative and untouched by school edits; schools record live delivery, evidence, and impact against it.

This is the earliest articulation of the product boundary that still holds.

### 1.2 Lean backlog and clickable blueprint (3 Nov 2026)

Before coding: lean user-story pack + interactive HTML process/wireframe (`docs/ehcp-blueprint.html`). Intentional slim cut; deferred Could items; avoided premature DB design.

Also produced: [`docs/user-stories.md`](../user-stories.md) (lean) and client-facing Word packs.

### 1.3 Client review Word pack (3 Nov 2026)

Stories treated as an **approval contract**. Client-facing Word version created so the customer could accept or request changes before technical planning.

### 1.4 Major gap review from client feedback (4 Nov 2026)

Client feedback: first pack missed important Must areas, including:

- Flexible reporting
- Cover / leavers
- Onboarding
- Rollover
- Dual-setting pupils
- Retention / deletion
- Consent / breach duties
- Concern / disagreement handling
- Outcome / family / admin detail gaps

This triggered backlog **expansion**, not a minor edit.

### 1.5 Expanded story pack v2 (4 Nov 2026)

Revised pack grew to **~80 stories**, covering the missing Must areas. Scope moved from lean concept pack toward a production-grade requirements baseline.

### 1.6 Final polish → User Stories v3 (4 Nov 2026)

Second feedback accepted v2 but required five high-priority additions (incorporated into v3):

| ID | Addition |
|----|----------|
| A11 | Immediate access revocation |
| B7 | Plan lifecycle management / visibility |
| C9 | Partial / cancelled / altered provision recording |
| I7 | Overdue review contributors |
| M3 | Import validation before live use |

**Locked functional baseline:** **85 stories** — **79 Must**, **6 Should**.

### 1.7 Solution Lock (4 Nov 2026)

Full 360° review closed grey areas and froze:

- Product definition
- NFRs (security, privacy, a11y, ops, audit)
- Architecture decisions D-01…D-17
- Explicit out-of-scope list
- Production readiness gates

Artefact: [`docs/eSEND_Solution_Lock_v1.md`](../eSEND_Solution_Lock_v1.md) (+ `.docx`).  
Client feedback closed: Arshad Ashraf (v2 accepted; v3 five additions incorporated).

Instruction thereafter: **do not reopen requirements**; do not silently drop Must items.

### 1.8 Delivery plan → foundation build (4 Nov 2026)

Implementation against the locked plan:

- Prisma schema (full domain)
- Auth / session / MFA demo / audit
- Domain libs (plan-vault, sessions-engine, delivery, reviews, reports, trust, permissions, rbac)
- API routes + UI shell
- Seed data (Jamie / Aisha vertical slice)

### 1.9 Single-container Docker (4 Nov 2026)

User required the whole stack in **one local Docker container**. Result: all-in-one image with Postgres inside, compose on port **3005**, `db push` + optional seed on start.

### 1.10 UI/UX rebuild and session keepalive (4 Nov 2026)

Negative feedback on UI → visual rework. Session persistence / keepalive added for production-like usability.

### 1.11 Multi-role clarification (4 Nov 2026)

User challenged single-role feel. Confirmed seeded multi-role demo (SENCO, TA, Teacher, Admin, Head, LA, DPO, System Admin, Parents) with distinct homes and family portal.

### 1.12 Formal browser QA and RBAC hardening (4 Nov 2026)

Production-style browser QA demanded. Test plan written; every seeded role tested. Critical defects fixed:

| Defect | Fix area |
|--------|----------|
| All roles saw same admin menu | `nav.ts` + AppShell |
| Forbidden routes still usable | Page guards + AccessDenied + API 403 |
| Parent landed in school UI | `homeForRole` + redirects |
| SYSTEM_ADMIN could open pupil PHI | Block + non-PHI system home |
| Secure cookie broke HTTP Docker | `COOKIE_SECURE` opt-in |
| Login UX weak for multi-role demos | Role picker on `/login` |

Verdict in [`docs/qa/BROWSER_QA_RESULTS.md`](../qa/BROWSER_QA_RESULTS.md): **SHIP for pilot demo** (tested slice only).

### 1.13 Operational guidance (4 Nov 2026)

Explanations for how to test, how pupils are added, and what EHCP import means in practice — transition from build review to realistic trial use.

### 1.14 Late pupil onboarding / access fixes (4 Nov 2026)

Defects found after formal QA doc:

- Newly added pupils not visible to TA/Teacher
- Every child appeared linked to the same parent

Root causes: missing per-pupil `PupilAssignment`; incorrect/insufficient `ParentPupilLink`.

Fixes:

- Per-pupil staff assignment UI/API
- Per-pupil parent linking
- Bulk import template columns for assignees/parents
- Reseeded demo data with separate parent accounts (`parent@home.test`, `parent2@home.test`)

Live verification claimed on `:3005`. **These fixes post-date the formal QA results** — treat as implemented but needing regression re-evidence.

### 1.15 Teammate knowledge handoff (8 Dec 2026)

Repo re-rooted so `app/` + `docs/` ship together; knowledge books created for Cursor/AI handoff; push to `https://github.com/murtzamalik/eSEND.git`.

---

## 2. Finalized / included decisions

These are locked or repeatedly confirmed across Solution Lock, README, QA, and build history.

### Product

- Live record of EHCP provision and impact — **not** legal EHCP, safeguarding, MIS, or a drive.
- Two-layer model; school records never written into the EHCP.
- School-only provision allowed if labelled “not part of the EHCP.”
- Success: under-a-minute provision-vs-impact; gaps by default; full audit.
- Safeguarding: raise concern → school DSL process; no auto-publish of safeguarding content; app does not replace CPOMS/MyConcern.

### Requirements baseline

- Functional = User Stories **v3** (85 = 79 Must + 6 Should).
- Brief v4 authoritative on conflict until CR.
- Acceptance scenarios **1–29** are mandatory regression cases.
- Should items remain in product scope (may be phased).

### Platform / architecture

- Responsive web only for MVP (desktop + tablet + phone). No native apps.
- Multi-tenant SaaS; hard org isolation; dual registration via explicit links only.
- TypeScript end-to-end; PostgreSQL system of record; UK object storage for originals/evidence.
- Background jobs + Redis called out in lock; current MVP uses Next + Prisma + local storage + DB sessions (planning spike chose Next.js).

### Auth / access

- OIDC-capable model; staff password + MFA at MVP; parents separate identity pool.
- SSO (Entra / Google) first integration after core auth; SCIM later.
- A11 revoke invalidates session/token immediately.
- System admin: no pupil content browse; cannot grant amend.

### Plan / delivery

- Import PDF/Word → write-once original + checksum → extract → human verify → activate. No auto-activate.
- Expected sessions server-generated; unlogged = `NO_RECORD`.
- Simple logs may auto-publish (school setting); narratives always need SENCo/designated approval before parent visibility.
- Delivery ≠ observation.
- Deletion: no hard delete of published records except retention workflow + certificate; legal hold blocks deletion.

### Notifications / AI / integrations

- MVP: in-app + link-only email (no sensitive body). SMS/push later.
- No unmarked AI judgement; future drafting must be labelled and editable (deferred from MVP).
- Integration order: Auth/SSO → CSV roster/attendance → review calendar export → assessment CSV → LA API when contracted. None required to log provision day one.

### Locale / ops

- England academic calendar patterns; legal timestamps UTC; UI Europe/London.
- UK hosting; WCAG 2.2 AA; synthetic-only non-prod; RPO 24h / RTO 8h targets.

---

## 3. Explicitly excluded / deferred

Locked deferred (Solution Lock §6 and related):

- Native iOS / Android apps
- Offline-first / offline sync
- Break-glass access
- Day-one deep LA / MIS / FHIR integrations
- Unmarked AI drafting or decision support
- Bulk report copy (forbidden)
- Replacing safeguarding systems
- Early trust / governor aggregate reporting
- SMS / push at MVP
- LA structured API import until a concrete LA is contracted
- SCIM / joiner-mover-leaver automation (later phase)
- Product giving legal advice or breach-law assertions
- Rights-transfer wording without solicitor confirmation (GATE-LEGAL-01)
- Anything beyond English MVP

**Rejected idea:** “Integrations must exist before logging provision” — logging must work day one without them.

**Nuance:** Should items are **not** out of scope; they can be phased.

---

## 4. Story pack evolution (what to trust)

| Artefact | Role |
|----------|------|
| `docs/user-stories.md` | Lean first-usable subset — **incomplete** vs locked baseline |
| `eSEND_User_Stories_v1.docx` | Historical |
| `eSEND_User_Stories_v2.docx` | Expanded after client gap review |
| **`eSEND_User_Stories_v3.docx`** | **Canonical approved backlog (85)** |
| Solution Lock v1 | Binding NFR + D-* + exclusions |

Lean markdown Should examples still visible: A6, E5, F3, G4, J5, L2.

---

## 5. What was built and verified

### Built (code present)

Auth/session/MFA/revoke; RBAC nav/guards; pupils + import + access panels; plan import/activate/amend/mutate-deny; schedule + My Day + delivery + approvals; parent portal; observations/comments/reports/outcomes APIs; reviews/concerns/SAR/notify prefs APIs; Docker all-in-one; Vitest unit smoke; pilot/runbook docs.

### Verified in formal browser QA (pilot demo)

Auth & session; role menu isolation (10 roles); Jamie slice (import → activate → schedule → log → parent visibility); key negative ACL cases; public landing + pilot gates page.

### Implemented after formal QA results (needs re-evidence)

Per-pupil staff assignment; per-pupil parent links; import template columns; dual parent seed accounts.

### Demo / stub quality (do not treat as production-complete)

EHCP extraction parser; malware scanner noop; SSO stub; several trust entities schema-only.

---

## 6. Known gaps / unfinished work

### Pilot readiness (evidence missing or incomplete)

- GATE-LEGAL-01 solicitor confirmation
- Signed DPIA / DSA (technical annex exists)
- Executed pen test + closed findings (checklist exists)
- Logged restore drill result (runbook exists)
- Accessibility sample evidence (WCAG 2.2 AA)
- Support hours / status page artefact
- SENCo + LA champion staging sign-off

### Product / engineering

- Real SSO (Entra / Google)
- Production-grade EHCP extraction + malware scanning
- Trust/governance UI for consent, retention, breach, deletion certificates
- Dual-registration management UI
- Broader UI for reviews, SAR, LA amend, concerns (APIs exist)
- CI/E2E automation (Playwright not in repo)
- Prisma migration history (currently `db push` only)
- Re-run formal QA after late pupil-access fixes
- Contrast spot-checks called out in QA residuals

### Doc mismatch trap for AI

If an agent only reads `user-stories.md`, it will **under-scope** vs the locked 85-story v3 pack. Always prefer v3 + Solution Lock.

---

## 7. Canonical trust order for future AI agents

1. Solution Lock v1  
2. User Stories v3 (docx)  
3. [`SYSTEM_KNOWLEDGE.md`](./SYSTEM_KNOWLEDGE.md)  
4. Live code  
5. This conversation history file  
6. Lean `user-stories.md` / blueprint HTML (context only)

Change control after lock: story ID impact + brief reference + Must/Should + client written agree. Planning may sequence delivery; cannot drop Must without client CR.

---

## 8. Transcript and doc citations

| Source | What it covers |
|--------|----------------|
| [eSEND Build And QA](8fbf2dc2-00fb-468b-bfc4-849a58bf8c92) | Discovery → stories → lock → build → Docker → UI → RBAC QA → pupil access fixes |
| [`eSEND_Solution_Lock_v1.md`](../eSEND_Solution_Lock_v1.md) | Locked decisions |
| [`BROWSER_QA_RESULTS.md`](../qa/BROWSER_QA_RESULTS.md) | Pilot-demo ship verdict |
| [`TRACEABILITY.md`](../delivery/TRACEABILITY.md) | Epic → module map |
| Pilot + runbooks under `docs/delivery/` | Gates and ops |

---

## 9. One-paragraph summary for a new teammate AI

eSEND began as an EHCP digitisation question and became a locked two-layer product: immutable official plans (LA-only amend) plus a school live-delivery layer with gaps, approvals, audit, and gated parent visibility. Scope expanded through client feedback to an approved 85-story v3 pack, then Solution Lock froze NFRs and exclusions. The Next.js/Prisma app implements the pilot vertical slice (auth, RBAC, pupils, plan vault, My Day, approvals, parent portal) with Docker all-in-one and documented QA for that slice; late pupil assignment/parent-link fixes followed QA. Live pupil data still requires legal/DPIA/pen-test/restore/a11y/champion gates. Prefer Solution Lock + Stories v3 over the lean markdown stories file.

*Document control: docs/knowledge/CONVERSATION_HISTORY.md · pairs with SYSTEM_KNOWLEDGE.md*
