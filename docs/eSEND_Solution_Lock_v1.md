# eSEND — Solution Lock (Production Baseline)

**Status: LOCKED for build planning** · Version 1.0 · 4 November 2026

Requirements baseline: User Stories v3 (approved) + Developer brief EHCP app v4.

Client feedback closed: Arshad Ashraf (v2 accepted; v3 five additions incorporated).

# 1. Lock statement

This document freezes the product definition, functional requirements, non-functional requirements, architecture decisions, security/privacy baseline, and explicit out-of-scope items for eSEND. Build planning and delivery shall not reopen these decisions without a written change request. Phasing affects when we ship; it does not change what ‘done’ means for a Must item.

# 2. Product definition (locked)

- Live record of EHCP provision and impact — not the legal EHCP, not safeguarding, not MIS, not a drive.
- Layer 1 official EHCP (immutable except LA new versions) + Layer 2 live delivery/impact linked by reference.
- School records labelled “not part of the EHCP”; never written into the plan.
- Success: provision vs impact answerable in under a minute; gaps visible by default; full audit.

# 3. Requirements baseline (locked)

**Functional requirements = eSEND_User_Stories_v3.docx (85 stories: 79 Must, 6 Should).**

- Brief v4 is authoritative; stories implement it. Conflict → brief wins until CR updates both.
- FLD register, NI-*, AMD-*, access matrices are hard design constraints.
- Acceptance scenarios 1–29 are mandatory regression cases.
- Should items remain in product scope; phasing may delay them.

# 4. 360° review — gaps closed in this lock

Items under-specified as user stories are locked below as NFR / Governance Gates (Must for go-live).

## 4.1 Security & identity (NFR-SEC)

- MFA for professionals; strong auth for parents; TLS + at-rest encryption; upload malware scan; session timeout.
- Pen test before live data; annual retest; Cyber Essentials Plus target.
- Amend permission server-enforced; sysadmin no pupil content / cannot grant amend.
- A11 revoke invalidates session/token immediately.

## 4.2 Privacy, retention & governance (NFR-DP)

- DPIA before live data; DSAs before flows; UK hosting; AADC for pupil UI; in-app privacy notices.
- GATE-LEGAL-01: rights transfer / capacity confirmed with solicitor before pilot (A8–A9 support the model).

## 4.3 Accessibility & UX (NFR-AX)

- WCAG 2.2 AA; tablet-first staff journeys; accessible exports; English MVP; print packs supported.

## 4.4 Reliability, environments & ops (NFR-OPS)

- Synthetic-only non-prod; 99.5% / RPO 24h / RTO 8h; UK support; checksum integrity jobs; integrations never block logging; offline deferred.

## 4.5 Audit & evidence (NFR-AU)

- Append-only audit; UTC server stamps; UK display; unusual-access alerts Should.

# 5. Grey areas — locked decisions

Previously ambiguous items — now fixed.

**D-01 Platform:** Responsive web application (desktop + tablet + phone). No native iOS/Android apps in MVP. Progressive enhancement allowed; offline deferred (NFR-OPS-06).

**D-02 Architecture style:** Multi-tenant SaaS. Shared application, strict tenant isolation by organisation (school and LA). Row-level tenant enforcement in API and database. Dual-registration pupils supported via explicit cross-setting links (A10), never by sharing whole tenants.

**D-03 Primary tech direction:** TypeScript end-to-end; PostgreSQL as system of record; object storage in UK for originals and evidence; background job worker for expected-session generation, notifications, integrity checks, retention; Redis (or equivalent) for sessions/queues. Exact frameworks chosen in planning spike ≤ 1 week without changing these constraints.

**D-04 Authentication:** OIDC-capable identity. Staff: username/password + MFA at MVP; SSO (Microsoft Entra ID / Google Workspace) as first integration priority after core auth. Parents/external: separate identity pool; no school SSO bleed. SCIM/joiner-mover-leaver automation is Phase 1.5.

**D-05 EHCP import / extraction:** Import PDF/Word → store original write-once + checksum → extract to structured fields → mandatory human verification → activate. Extraction may use rules + assisted parsing; confidence flags required. Never silent meaning change. No auto-activate. LA API structured import remains Could/later.

**D-06 Expected sessions engine:** Server-generated from operational schedule + calendar exceptions + plan/schedule effective dates. Source of truth for gaps. Unlogged expected sessions always surface as no-record.

**D-07 Approval defaults:** Simple delivery status logs: configurable auto-publish (school setting). Narrative observations and progress notes: always require SENCo (or designated) approval before parent visibility.

**D-08 Notifications:** MVP = in-app + email with secure link only (no sensitive body). User-configurable (L2). SMS/push later. Mentions notify link-only.

**D-09 Document & evidence storage:** Original plans and uploads in encrypted object storage; DB holds metadata, checksums, links. Virus scan on upload. Max sizes follow report limits where applicable.

**D-10 Deletion model:** No hard delete of published records except via retention workflow with approval + certificate. Withdraw = soft state. Legal hold blocks deletion.

**D-11 AI / automation:** No unmarked AI professional judgement. Any future drafting (review narrative) must be labelled system-generated and editable — deferred out of MVP.

**D-12 Integrations order:** 1) Auth/SSO 2) CSV roster/attendance import 3) Calendar export for reviews 4) Assessment CSV 5) LA SEND API when a concrete LA is contracted. None required to record provision on day one.

**D-13 LA dual authorisation:** AMD-10 second-person authorisation is a configurable Should; default off; available before first LA pilot if requested.

**D-14 Time & locale:** Business calendar = England academic patterns configurable per school. All legal timestamps UTC; UI Europe/London.

**D-15 Roles in MVP:** Ship all brief roles that have Must stories. Independent reviewer / advocate = read-only authorised access (implement as restricted role under A2/A3). DPO/auditor = audit tooling without routine pupil browse.

**D-16 Safeguarding boundary:** Raise concern records escalation and routes to school DSL process; app never replaces CPOMS/MyConcern/etc. No auto-publish of safeguarding content.

**D-17 Change control:** After this lock, scope changes require: story ID impact, brief reference, Must/Should, and client written agree. Planning may sequence delivery; cannot drop Must without client CR.

# 6. Explicit out of scope (locked deferred)

- Native apps; offline-first; break-glass; day-one LA/MIS/FHIR deep integrations; unmarked AI; bulk report copy (forbidden); legal advice/breach assertions; replacing safeguarding systems; early trust aggregates.

# 7. Solution shape (implementation blueprint)

- Modules: Tenant & Access; Plan Vault; Provision Ops; Capture; Quality Gate; Accountability; Impact; Portal; Reviews; Trust; Notify; Onboard.

- INV-1..7: plan immutability for non-LA; Layer2 links to version; expected sessions auto; delivery≠observation; parent visibility gated; server stamps; tenant isolation.

# 8. Production readiness gates (before live pupil data)

- DPIA/DSA; pen test; scenarios 1–29; restore drill; a11y sample; legal 3.4; support/breach runbook; staging champion sign-off.

# 9. Final story-pack note

User Stories v3 = functional backlog. NFR-* and D-* here are binding. If planning finds a brief Must with neither a v3 story nor an NFR, raise a CR — do not silently skip.

# 10. Approval to proceed to planning

**Requirements and solution baseline: LOCKED.**

Next artefact: Phased delivery plan (epics → milestones → MVP cut → estimates → risks).

*Document control: eSEND_Solution_Lock_v1 · pairs with eSEND_User_Stories_v3.docx*
