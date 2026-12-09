# eSEND: story status and open questions

Last updated: 9 December 2026 (second pass). Covers all 85 stories in User Stories v3.0 (79 Must, 6 Should).

**How to read this.** "Done" means it is built, wired into the app, and covered by automated tests against an in-memory database. Nothing here has been run against a real Postgres database or in a browser with real accounts yet. That is the first thing to do once a database is available (see Q1).

| Status | Count | Meaning |
|---|---|---|
| Done | 36 | Built end to end (API and screen) with tests |
| Partial | 37 | Some of it exists (often the API or a library function only), or one rule is missing |
| Missing | 6 | Nothing meaningful built yet |
| Blocked | 6 | Cannot be finished without an answer or a service from the stakeholder |

## Work done in this handover (all committed locally, not pushed)

| Commit | What |
|---|---|
| 0233e1d | Next.js upgraded to 15.5.29 (critical CVEs); npm audit now 0 |
| 2e2273a | Real TOTP MFA with QR enrolment, replay and lockout protection; parent invite and set-password flow instead of `Password123!` |
| 93f6cb2 | Per-school authorisation rebuilt across every pupil-data route, with cross-school regression tests |
| cc849ba | Vulnerable `xlsx` library replaced (.xlsx and .csv supported, .xls no longer accepted) |
| d05012b | EHCP import reads the uploaded Word/PDF/text file and extracts sections A to K, outcomes and provision for review |
| a0c09da | Plan versions panel, checksum-verified original download, version compare |
| 5f94d72 | Evidence timeline with filters and CSV export, observation and comment forms |
| e808d04 | Access blocks, calendar exceptions, actions from gaps, access expiry |
| 189f202 | Withdraw and edit entries, About Me, concerns and plan-change recommendations, delivery reasons, set-up prompts, escalations page |

## Status by story

### A. Access and tenancy
| Story | Status | Notes |
|---|---|---|
| A1 Create school tenant, invite staff, no amend grant | Partial | Schools come from the seed or bulk import. No admin screen to create a tenant or invite staff. Amend rights are role-based (LA roles only), so schools cannot grant them. |
| A2 Only see assigned pupils | Done | TAs and teachers see assigned pupils only; leaders see their own school. See Q3 on the DPO. |
| A3 Restrict sections C, D, J, K per staff member | Partial | Fixed rule for school admin only (`schoolAdminRestrictedSections`). No per-person setting, and the plan view does not yet hide sections. |
| A4 Block a named adult | Done | SENCo/DPO panel on the pupil page; blocked person gets an ordinary "no access" and the pupil leaves their lists. |
| A5 Parent signs in separately, sees approved content only | Done | Separate parent identity pool, invite links, approved-only timeline. |
| A6 Access expiry for cover staff | Partial | Enforced at login and on every request; API to set it. No screen yet, because there is no staff management screen. |
| A7 School admin sees delivery status and comments only | Done | Enforced on the timeline. Plan section hiding depends on A3. |
| A8 Several parents per pupil with different access | Partial | Several parents per pupil supported, with a parental-responsibility flag. Different access levels per parent are not built. |
| A9 Rights transfer to young person | Missing | See Q7. |
| A10 Dual registration | Partial | Data model and read access for leaders at the second school. No screen to set it up, and no rule yet for what the second school may write. |
| A11 Immediate revocation | Done | Revoke ends all sessions at once; tested across schools. |

### B. Plan import and integrity
| Story | Status | Notes |
|---|---|---|
| B1 Import EHCP (PDF or Word) | Done | Text-based PDFs and .docx. Scanned PDFs need OCR (see Q9). |
| B2 Check extracted fields before activation | Done | Review panel; activation requires a tick box. |
| B3 Original kept unchanged, checksum | Done | Write-once storage, checksum checked on every download. |
| B4 No editing of plan wording; attempts logged and alerted | Partial | Blocked and logged. The "alerted" part needs email (Q2). |
| B5 SENCo corrects extracted copy, marked as differing | Partial | Flag exists and shows on the versions panel; no editing screen. |
| B6 Open original separately | Done | |
| B7 Plan lifecycle status | Done | |

### C. Provision, outcomes and schedule
| Story | Status | Notes |
|---|---|---|
| C1 Timetable from plan frequency, with reason and effective date | Partial | Schedule API exists with effective date; no screen. |
| C2 Assign provision to a person or service | Partial | Field exists; no assignment screen. |
| C3 Expected sessions generated and recalculated | Partial | Generator exists; nothing runs it on a timer, and recalculation on a new plan version is not wired. See Q10. |
| C4 INSET, trips, closures | Done | Calendar page; adding a day cancels that day's unlogged sessions, removing it restores them. |
| C5 School-only provision | Partial | Field exists; no screen to add it. |
| C6 Flag when schedule differs from plan wording | Done | Flag when the timetable's sessions per week differ from the plan wording. |
| C7 Outcome baseline, target, method, evidence, review date | Partial | Fields and API exist; no screen. |
| C8 Delegate to cover staff, reassign leavers' records | Missing | Revoke exists (A11); delegation does not. |
| C9 Cancelled, partial or altered delivery with reason | Done | Coded reasons in My Day (staff absent, pupil absent, external service did not attend, and so on). |

### D. Daily recording
| Story | Status | Notes |
|---|---|---|
| D1 My Day | Done | |
| D2 Three-tap logging, group logging | Partial | Quick log works; group logging for shared sessions is not built. |
| D3 Observation separate from delivery | Done | Form on the pupil page. |
| D4 Edit own entry, keep history | Partial | Authors can edit their observations, with every version kept and re-approval; delivery records keep versions when the SENCo edits them. Authors cannot yet edit their own delivery records or comments. |
| D5 No future dating; reason for late entries | Done | |
| D6 Health and social care log only their own service's provision | Partial | Assigned-staff rule covers it in practice; no explicit "service" check. |
| D7 Choose audience, nothing shared with all by default | Done | Defaults are SENCo-only or staff; families must be chosen. |

### E. Approval, comments and reports
| Story | Status | Notes |
|---|---|---|
| E1 Approve, edit, return, reject | Done | |
| E2 Simple logs auto-publish, narrative needs approval | Done | |
| E3 Comment without changing the record | Done | |
| E4 Withdraw instead of delete | Done | Withdraw with a reason from the timeline; the entry stays, marked withdrawn, and families stop seeing it. |
| E5 Parent comments reviewed first | Done | Family comments always land as "submitted". |
| E6 Reports at any frequency within limits, addenda | Partial | Reports and addenda work; limits are a fixed word count, not configurable (E8, Q11). |
| E7 Social worker reports, restricted audience, sensitive review | Partial | Social workers can write reports; the social care record and sensitive review step are not separate. |
| E8 Headteacher or LA manager owns report limits | Missing | See Q11. |
| E9 No future dating, late flag, no copying between pupils | Done | |

### F. Gaps and accountability
| Story | Status | Notes |
|---|---|---|
| F1 See missed sessions automatically | Done | Depends on C3 running on a timer in production. |
| F2 Action from a gap with owner and due date | Done | Owner defaults to the person creating it; picking another owner is API-only for now. |
| F3 Head sees escalated overdue gaps and actions | Done | Escalations page for the headteacher and SENCo: escalated or week-overdue actions, sessions unrecorded for two weeks, overdue concerns. |
| F4 External therapy not received, without blaming the school | Done | "External service did not attend" is its own reason, counted apart from school shortfalls on the dashboard. |

### G. Impact, timeline and dashboard
| Story | Status | Notes |
|---|---|---|
| G1 Filterable provision-to-evidence timeline | Done | Filters by date, provision, outcome, author and type; each delivery or observation shows its version history. A full per-item audit view is not built. |
| G2 Evidence-cited ratings, SENCo approval | Done | |
| G3 Dashboard separating delivery from progress | Partial | Dashboard API exists; the pupil page shows only a few counts. |
| G4 Export timeline | Done | CSV. Word/PDF would follow Q12. |

### H. Parent and pupil
| Story | Status | Notes |
|---|---|---|
| H1 Parent sees current plan and approved records | Done | |
| H2 Parent contribution or upload for a review | Partial | Comments work; uploads and links to a review do not. |
| H3 Pupil voice with "who helped" recorded | Missing | |
| H4 About Me profile | Done | SENCo keeps it up to date; families and staff can read it. |
| H5 Review third-party and sensitive family content first | Partial | "Sensitive" flag and approval queue exist; safeguarding content never auto-publishes, but there is no separate sensitive review queue. |

### I. Reviews and statutory dates
| Story | Status | Notes |
|---|---|---|
| I1 Review pack from approved records | Partial | API only. |
| I2 Invite contributors with deadlines | Partial | API only; no email (Q2). |
| I3 Freeze when circulated | Partial | API only. |
| I4 Statutory dates as settings, school and LA duties apart, reminders | Blocked | Dates are hard-coded; needs the settings decided (Q13) and email (Q2). |
| I5 Export pack as Word and accessible PDF | Blocked | Needs the template agreed (Q12). |
| I6 Decision letter date and neutral appeal deadline | Partial | Calculation exists; no screen, and the signposting wording needs sign-off (Q13). |
| I7 Outstanding contributions, missed deadlines, postponements | Partial | Status refresh exists; no screen. |

### J. LA amendment
| Story | Status | Notes |
|---|---|---|
| J1 Draft hidden changes, issue as new version with reason and effective date | Partial | Issuing a new version with reason and date works; a hidden draft stage does not. |
| J2 Server stamp, Amended marker, history | Partial | Stamped and audited; the per-field "Amended" marker is not shown. |
| J3 Prompts to update delivery set-up after a new version | Done | Pupil page lists what to update after a new version: changed, new or removed items, nobody assigned, no timetable. |
| J4 Compare two versions | Done | |
| J5 Social worker recommends a change to the LA | Done | Professionals can send a plan-change recommendation; the LA sees and responds to it but cannot be bypassed. |
| J6 LA admin grants and withdraws amend permission | Missing | Today every LA user can amend (role-based). Needs a per-person permission (Q14). |

### K. Safety, disputes, data protection and retention
| Story | Status | Notes |
|---|---|---|
| K1 Concern routes to the school's safeguarding process | Partial | Safeguarding referrals go only to senior staff and never appear on the timeline. Routing into the school's own system needs Q15. |
| K2 Append-only audit | Partial | Everything key is logged; the database does not yet stop updates or deletes of audit rows (needs a Postgres rule or trigger once a real database exists). |
| K3 Subject access request with redaction | Partial | Export works; redaction does not. |
| K4 Legal hold on escalated disputes | Partial | Set on escalation; nothing yet reads it to stop a deletion, since deletion itself is not built (K9). |
| K5 Parent disputes accuracy, original stays | Done | "Dispute the accuracy of a record" in the concerns panel; the original stays unchanged. |
| K6 Concern or disagreement with statuses and timescales | Partial | Concerns panel with statuses (raised, acknowledged, responded, resolved, escalated). Response timescales are fixed at 2 and 10 days, not configurable. |
| K7 Media consent recorded and withdrawable | Partial | Library function only; no media upload exists at all. |
| K8 Breach workflow | Partial | Library function only; no screen. Needs the school's breach process (Q15). |
| K9 Retention schedules, approval, certificate | Blocked | Needs the retention schedule (Q16). |
| K10 Structured transfer when a pupil leaves | Blocked | Needs the target format and channel (Q17). |
| K11 Full export and certified deletion at contract end | Blocked | Needs the export format and contract terms (Q17). |

### L. Notifications
| Story | Status | Notes |
|---|---|---|
| L1 Link-only alerts | Blocked | No email or SMS provider (Q2). In-app list not built either. |
| L2 Choose which alerts | Partial | Preferences API exists; nothing sends alerts yet. |

### M. Onboarding and school operations
| Story | Status | Notes |
|---|---|---|
| M1 Set-up wizard with bulk import | Partial | Bulk pupil import works; staff import and the wizard do not. |
| M2 Roll into a new academic year | Missing | |
| M3 Validate imports before go-live | Partial | Pupil import validates rows and reports errors; staff and provision imports do not exist. |

## Questions for the stakeholder or previous owner

These are the things I could not decide or build without someone else.

**Infrastructure and access**
1. **Database and hosting.** Where will this run (provider, UK region), and can we get a staging Postgres? Nothing has been tested against a real database yet.
2. **Email or SMS provider.** Which service sends invites, alerts and review reminders (for example Microsoft 365, SendGrid, GOV.UK Notify)? Until then, the SENCo copies invite links by hand.
3. **GitHub.** Who owns the repository, which branch should this work go to, and can it be made private? (Making it private is something only the owner can do.)
4. **File storage and virus scanning.** Uploaded plans go to local disk and the virus scan is a stub. Which UK object storage and scanner should be used?
5. **Single sign-on.** Are Microsoft Entra or Google sign-in wanted for staff? If so, we need app registrations from each school or LA.

**Product decisions**
6. **DPO access.** Decision D-15 says the DPO has no routine browsing of pupils, but the code lets the DPO read every pupil at their school. Which is right?
7. **Rights transfer (A9).** What exactly happens at the end of compulsory school age: does the parent lose access automatically, and who confirms the young person's capacity or representative?
8. **Invite links shown to SENCos.** Is it acceptable that a SENCo sees and passes on a parent's invite link until email exists?
9. **Scanned plans.** Do LAs send scanned (image-only) PDFs? If so, OCR is needed and adds cost.
10. **Session generation.** How far ahead should expected sessions be created, and is a nightly job acceptable?
11. **Report limits (E6, E8).** What are the default limits per report type, and who may change them?
12. **Review pack format (I5).** Is there an existing Word template, and which accessibility standard should the PDF meet?
13. **Statutory dates (I4, I6).** Which dates and reminders are wanted, and who signs off the neutral appeal wording?
14. **Amend permission (J6).** Should amend be granted per LA user rather than to every LA user?
15. **Safeguarding and breach routing (K1, K8).** Do schools want concerns and breaches sent into their own systems (for example CPOMS or MyConcern), or handled inside eSEND?
16. **Retention schedule (K9).** Which retention periods apply to each record type (IRMS toolkit or the LA's own)?
17. **Transfers and exit (K10, K11).** What format should a pupil transfer or a contract-end export use (for example CTF/CSV/PDF bundle), and how should deletion be certified?
18. **Old spreadsheets.** Does anyone still need to upload `.xls` (Excel 97–2003) files?
19. **MFA recovery.** When a member of staff loses their phone, who resets their MFA and how is that checked? Should MFA secrets be encrypted with a separate key?

**Before going live**
20. **Assurance.** Penetration test, DPIA, DPA with each school and LA, and clinical/safeguarding sign-off: who arranges these, and by when?
21. **LA-to-school mapping.** LA access now depends on each school record being linked to its LA (`laId`). Who provides that list for real schools?
22. **Existing data.** Are there real users in any existing deployment? If so, run `scripts/rotate-default-passwords.ts` there first (it replaces the old shared demo password).
