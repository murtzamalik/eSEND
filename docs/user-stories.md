# eSEND — User Stories (lean)

Scope: first usable release. Stories stay short. Priority = MoSCoW from the brief.  
Open the interactive map: [ehcp-blueprint.html](./ehcp-blueprint.html)

Format: `ID · Role · I can… · so that… · P`

---

## Epic A — Access & tenancy

| ID | Story | P |
|----|--------|---|
| A1 | As a **system admin**, I can create a school tenant and invite staff with roles | Must |
| A2 | As any **professional**, I only see pupils assigned to me | Must |
| A3 | As a **SENCo**, I can restrict Sections C/D/J/K at entry level | Must |
| A4 | As a **SENCo/DPO**, I can block a named adult from a pupil without exposing why | Must |
| A5 | As a **parent**, I sign in separately and only see approved content | Must |
| A6 | As a **temp staff / cover**, my access can expire on a date | Should |

## Epic B — Plan import & integrity

| ID | Story | P |
|----|--------|---|
| B1 | As **LA / SENCo / school admin**, I can import an EHCP (PDF/Word) as a new version | Must |
| B2 | As **SENCo / school admin / LA**, I verify extracted fields beside the original before activate | Must |
| B3 | As the **system**, I store the original file write-once with a checksum | Must |
| B4 | As any **school user**, I cannot edit plan wording (UI and API refuse) | Must |
| B5 | As **SENCo**, I mark extraction corrections as “differs from original” without changing the file | Must |
| B6 | As any **viewer**, I open the original plan file separately from school records | Must |

## Epic C — Provision & schedule

| ID | Story | P |
|----|--------|---|
| C1 | As **SENCo**, I turn plan frequency into an operational schedule with term exclusions | Must |
| C2 | As **SENCo**, I assign each provision item to a named person or service | Must |
| C3 | As the **system**, I generate expected sessions from the schedule | Must |
| C4 | As **school admin**, I record INSET/trips/closures so those days are not “missed” | Must |
| C5 | As **SENCo**, I add school-only provision labelled “not part of the EHCP” | Must |
| C6 | As **SENCo**, I flag when school schedule differs from plan wording | Must |

## Epic D — Daily recording

| ID | Story | P |
|----|--------|---|
| D1 | As **TA / teacher / SENCo**, I open “My Day” and see unrecorded expected sessions | Must |
| D2 | As **staff**, I log a session in under 30 seconds (delivered / partial / missed + reason) | Must |
| D3 | As **staff**, I record a pupil observation separate from delivery | Must |
| D4 | As **author**, I edit my own submitted entry; history keeps every version | Must |
| D5 | As **staff**, I cannot future-date; late entries need a reason past the back-date limit | Must |
| D6 | As **health / social care**, I log only provision assigned to my service | Must |

## Epic E — Approval & comments

| ID | Story | P |
|----|--------|---|
| E1 | As **SENCo**, I approve, edit-with-comment, return, or reject a submitted entry | Must |
| E2 | As **SENCo**, I set simple session logs to auto-publish and keep narratives for approval | Must |
| E3 | As any **viewer**, I comment without changing the record or the plan | Must |
| E4 | As **author**, I withdraw a published entry with a reason (not hard-delete) | Must |
| E5 | As **parent / pupil**, my comment waits in staff review before wider share | Should |

## Epic F — Gaps & accountability

| ID | Story | P |
|----|--------|---|
| F1 | As **SENCo**, I see missed / no-record sessions without anyone reporting them | Must |
| F2 | As **SENCo**, I create an action from a gap with owner and due date | Must |
| F3 | As **headteacher**, I see escalated overdue gaps/actions | Should |
| F4 | As **SENCo**, I record that external therapy was not received (school not blamed) | Must |

## Epic G — Impact & timeline

| ID | Story | P |
|----|--------|---|
| G1 | As **SENCo**, I open a provision-to-evidence timeline for any item | Must |
| G2 | As **SENCo / teacher**, I rate outcome progress and must cite evidence | Must |
| G3 | As **SENCo**, the dashboard separates “delivered” from “making progress” | Must |
| G4 | As **SENCo**, I export a timeline PDF/CSV for a meeting | Should |

## Epic H — Parent & pupil

| ID | Story | P |
|----|--------|---|
| H1 | As **parent**, I view the current plan and approved delivery/progress | Must |
| H2 | As **parent**, I add a contribution or upload for a review | Must |
| H3 | As **pupil**, I contribute views (text/audio/symbol) with scribe attribution | Must |
| H4 | As **SENCo**, I keep an “About me” profile linked to Section A | Must |

## Epic I — Reviews

| ID | Story | P |
|----|--------|---|
| I1 | As **SENCo**, I generate a review pack from approved records | Must |
| I2 | As **SENCo**, I invite contributors with deadlines and collect input into the pack | Must |
| I3 | As the **system**, I freeze the pack on circulation with a version stamp | Must |
| I4 | As **SENCo / school admin**, I track statutory review dates (2w / 2w / 4w) as settings | Must |
| I5 | As **SENCo**, I export the pack as Word and accessible PDF | Must |

## Epic J — LA amendment

| ID | Story | P |
|----|--------|---|
| J1 | As **LA user**, I draft field changes and issue a new plan version | Must |
| J2 | As the **system**, I stamp who, role, UTC time; nobody can edit the stamp | Must |
| J3 | As **SENCo**, I get change-impact prompts (reassign, reschedule, new baselines) | Must |
| J4 | As **viewer**, I compare two versions and see matched provision changes | Must |
| J5 | As **Social worker**, I recommend a change to the LA; I cannot amend | Should |

## Epic K — Safety & trust (thin slice)

| ID | Story | P |
|----|--------|---|
| K1 | As **staff**, I can “raise a concern” that routes to the school DSL (app does not replace safeguarding) | Must |
| K2 | As the **system**, I keep append-only audit of create/edit/approve/export/access | Must |
| K3 | As **DPO**, I compile a pupil data pack for a rights request with redaction | Must |
| K4 | As the **system**, I put disputed records on legal hold | Must |
| K5 | As **parent**, I dispute a record’s accuracy; original stays | Must |

## Epic L — Notifications (minimal)

| ID | Story | P |
|----|--------|---|
| L1 | As a **user**, I get a link-only alert when approval, overdue provision, review, or new plan version needs me | Must |
| L2 | As a **user**, I configure which alerts I receive | Should |

---

## Out of MVP (do not story-split yet)

- LA SEND API sync, MIS write-back, offline sync, break-glass, bulk report copy, AI narrative drafting, governor anonymised aggregates.

## Story rules we keep

1. One outcome per story — no multi-page epics disguised as stories.  
2. Prefer system behaviour (“expected session still shows no-record”) over UI chrome.  
3. School records never write into the plan.  
4. Could-items stay backlog until Must ships.
