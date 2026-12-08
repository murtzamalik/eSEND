# eSEND documentation index

Start here if you are a human or an AI tool cloning this repository.

## AI / Cursor — read first

1. [`knowledge/SYSTEM_KNOWLEDGE.md`](./knowledge/SYSTEM_KNOWLEDGE.md) — full system bible (architecture, models, routes, stubs, setup)
2. [`knowledge/CONVERSATION_HISTORY.md`](./knowledge/CONVERSATION_HISTORY.md) — chronology, included/excluded decisions, open gaps

## Product baseline (authoritative)

| Doc | Purpose |
|-----|---------|
| [`eSEND_Solution_Lock_v1.md`](./eSEND_Solution_Lock_v1.md) | Locked product definition, NFRs, D-01…D-17, out of scope |
| `eSEND_User_Stories_v3.docx` | **Canonical** backlog — 85 stories (79 Must, 6 Should) |
| [`user-stories.md`](./user-stories.md) | Lean early-release **subset** only — not the full backlog |
| `Developer_brief_EHCP_app_v4.docx` | Brief that wins on conflict until CR |
| [`ehcp-blueprint.html`](./ehcp-blueprint.html) | Clickable process / wireframe map |

Historical story packs: `eSEND_User_Stories_v1.docx`, `eSEND_User_Stories_v2.docx`.

## Delivery & compliance

| Path | Contents |
|------|----------|
| [`delivery/TRACEABILITY.md`](./delivery/TRACEABILITY.md) | Epic → code module map |
| [`delivery/pilot/`](./delivery/pilot/) | DPIA annex, GATE-LEGAL-01, acceptance scenarios, pen-test checklist |
| [`delivery/runbooks/`](./delivery/runbooks/) | Access revoke, backup/restore, breach |

Note: copies also live under `app/docs/` for the in-app pilot page. Prefer **this** `docs/` tree as the source of truth.

## QA

| Doc | Purpose |
|-----|---------|
| [`qa/BROWSER_QA_TEST_PLAN.md`](./qa/BROWSER_QA_TEST_PLAN.md) | Manual browser suite |
| [`qa/BROWSER_QA_RESULTS.md`](./qa/BROWSER_QA_RESULTS.md) | Pilot-demo results (SHIP for tested slice) |

## Reference materials

- `EHCP_Example.docx`
- `Education, Health and Care Plan – blank template.docx`

## Trust order (quick)

Solution Lock → User Stories v3 → System Knowledge → live code → Conversation History → lean stories/blueprint.
