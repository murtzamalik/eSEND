# eSEND: story status and open questions

Last updated: 9 December 2026 (third pass). Covers all 85 stories in User Stories v3.0 (79 Must, 6 Should).

**How to read this.** "Done" means it is built, wired into the app, and covered by automated tests against an in-memory database (148 tests). Nothing here has been run against a real Postgres database or in a browser with real accounts yet. That is the first thing to do once a database is available (see Q1).

| Status | Count | Meaning |
|---|---|---|
| Done | 68 | Built end to end (API and screen) with tests |
| Partial | 12 | Built as far as possible; the rest waits on a stakeholder answer or service |
| Missing | 0 | Nothing meaningful built yet |
| Blocked | 5 | Cannot be started without an answer or a service from the stakeholder |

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
| 3bfbe4f | Provision set-up: timetable, assignment, school-only items, outcome measures, session generation and nightly job |
| 72e14b6 | Staff management: invites, staff import, end dates, cover, leaver handover |
| 59f5b24 | Annual reviews: set-up, contributions, circulated pack, postponement, decision letter |
| 1b049b3 | Plan amendments as hidden drafts, Amended markers, correcting the extracted copy |
| 86b5fa2 | Pupil voice, sensitive-first approvals, in-app alerts and preferences, delivery versus progress dashboard |
| 2c0df43 | Hidden plan sections per person, per-parent access levels, dual registration |
| 69510d4 | School settings, subject access with redaction, breach log, database audit lock, new academic year, group logging |
| fe52fb3 | Creating schools and LAs, per-officer amend permission |
| 1733ff0 | Authors correct their own delivery records and comments |

## Status by story

### A. Access and tenancy
| Story | Status | Notes |
|---|---|---|
| A1 Create school tenant, invite staff, no amend grant | Done | Platform operators create LAs and schools with a first administrator; schools invite staff from the Staff page. Schools can never be given amend rights. |
| A2 Only see assigned pupils | Done | TAs and teachers see assigned pupils only; leaders see their own school. See Q6 on the DPO. |
| A3 Restrict sections C, D, J, K per staff member | Done | Headteacher sets hidden sections per person; school admins default to C, D, J and K hidden. |
| A4 Block a named adult | Done | |
| A5 Parent signs in separately, sees approved content only | Done | |
| A6 Access expiry for cover staff | Done | End dates set from the Staff page; enforced on every request. |
| A7 School admin sees delivery status and comments only | Done | |
| A8 Several parents per pupil with different access | Done | Full or view-only per parent. Confirm the levels (Q23). |
| A9 Rights transfer to young person | Blocked | Needs the rules (Q7). |
| A10 Dual registration | Done | Home school leads set it up; the second school reads, and records only if allowed. Confirm the default (Q23). |
| A11 Immediate revocation | Done | |

### B. Plan import and integrity
| Story | Status | Notes |
|---|---|---|
| B1 Import EHCP (PDF or Word) | Done | Scanned PDFs need OCR (Q9). |
| B2 Check extracted fields before activation | Done | |
| B3 Original kept unchanged, checksum | Done | |
| B4 No editing of plan wording; attempts logged and alerted | Partial | Blocked and logged; the email alert needs a provider (Q2). |
| B5 SENCo corrects extracted copy, marked as differing | Done | Correct button on the plan review; marked as differing from the original. |
| B6 Open original separately | Done | |
| B7 Plan lifecycle status | Done | |

### C. Provision, outcomes and schedule
| Story | Status | Notes |
|---|---|---|
| C1 Timetable from plan frequency, with reason and effective date | Done | |
| C2 Assign provision to a person or service | Done | |
| C3 Expected sessions generated and recalculated | Done | Regenerated on a new plan version; the nightly job (`npm run jobs:nightly` or the cron route) needs scheduling in hosting (Q10). |
| C4 INSET, trips, closures | Done | |
| C5 School-only provision | Done | |
| C6 Flag when schedule differs from plan wording | Done | |
| C7 Outcome baseline, target, method, evidence, review date | Done | |
| C8 Delegate to cover staff, reassign leavers' records | Done | Cover with an end date; reassign a leaver's work to a colleague. |
| C9 Cancelled, partial or altered delivery with reason | Done | |

### D. Daily recording
| Story | Status | Notes |
|---|---|---|
| D1 My Day | Done | |
| D2 Three-tap logging, group logging | Done | Tick several sessions on My Day and record them together; no shared notes. |
| D3 Observation separate from delivery | Done | |
| D4 Edit own entry, keep history | Done | Observations, delivery records and comments; every earlier version kept. |
| D5 No future dating; reason for late entries | Done | |
| D6 Health and social care log only their own service's provision | Done | |
| D7 Choose audience, nothing shared with all by default | Done | |

### E. Approval, comments and reports
| Story | Status | Notes |
|---|---|---|
| E1 Approve, edit, return, reject | Done | |
| E2 Simple logs auto-publish, narrative needs approval | Done | |
| E3 Comment without changing the record | Done | |
| E4 Withdraw instead of delete | Done | |
| E5 Parent comments reviewed first | Done | |
| E6 Reports at any frequency within limits, addenda | Done | Limits come from school settings. |
| E7 Social worker reports, restricted audience, sensitive review | Partial | Sensitive items reviewed first; a separate social care record waits on Q15. |
| E8 Headteacher or LA manager owns report limits | Done | Settings page. Confirm the default numbers (Q11). |
| E9 No future dating, late flag, no copying between pupils | Done | |

### F. Gaps and accountability
| Story | Status | Notes |
|---|---|---|
| F1 See missed sessions automatically | Done | |
| F2 Action from a gap with owner and due date | Done | |
| F3 Head sees escalated overdue gaps and actions | Done | |
| F4 External therapy not received, without blaming the school | Done | |

### G. Impact, timeline and dashboard
| Story | Status | Notes |
|---|---|---|
| G1 Filterable provision-to-evidence timeline | Done | |
| G2 Evidence-cited ratings, SENCo approval | Done | |
| G3 Dashboard separating delivery from progress | Done | |
| G4 Export timeline | Done | CSV; Word/PDF follows Q12. |

### H. Parent and pupil
| Story | Status | Notes |
|---|---|---|
| H1 Parent sees current plan and approved records | Done | |
| H2 Parent contribution or upload for a review | Partial | Written contributions work; file uploads need storage and virus scanning (Q4). |
| H3 Pupil voice with "who helped" recorded | Done | |
| H4 About Me profile | Done | |
| H5 Review third-party and sensitive family content first | Done | Sensitive items lead the approval queue. |

### I. Reviews and statutory dates
| Story | Status | Notes |
|---|---|---|
| I1 Review pack from approved records | Done | |
| I2 Invite contributors with deadlines | Partial | In-app invites and deadlines work; email needs a provider (Q2). |
| I3 Freeze when circulated | Done | |
| I4 Statutory dates as settings, school and LA duties apart, reminders | Partial | Timescales are settings and in-app reminders work; email reminders (Q2) and the date rules (Q13) remain. |
| I5 Export pack as Word and accessible PDF | Blocked | Needs the template agreed (Q12). |
| I6 Decision letter date and neutral appeal deadline | Partial | Built; the signposting wording needs sign-off (Q13). |
| I7 Outstanding contributions, missed deadlines, postponements | Done | |

### J. LA amendment
| Story | Status | Notes |
|---|---|---|
| J1 Draft hidden changes, issue as new version with reason and effective date | Done | |
| J2 Server stamp, Amended marker, history | Done | |
| J3 Prompts to update delivery set-up after a new version | Done | |
| J4 Compare two versions | Done | |
| J5 Social worker recommends a change to the LA | Done | |
| J6 LA admin grants and withdraws amend permission | Done | Per officer, from the Settings page. Confirm the default (Q14). |

### K. Safety, disputes, data protection and retention
| Story | Status | Notes |
|---|---|---|
| K1 Concern routes to the school's safeguarding process | Partial | Kept inside eSEND for senior staff; routing to the school's own system needs Q15. |
| K2 Append-only audit | Done | Database trigger (`npm run db:audit-lock`) must be applied once on the real database. |
| K3 Subject access request with redaction | Done | DPO page: log, review suggested redactions, give reasons, release. |
| K4 Legal hold on escalated disputes | Partial | Set on escalation; enforced once deletion exists (K9). |
| K5 Parent disputes accuracy, original stays | Done | |
| K6 Concern or disagreement with statuses and timescales | Done | Timescales are school settings. |
| K7 Media consent recorded and withdrawable | Partial | Consent recorded; media uploads need storage (Q4). |
| K8 Breach workflow | Done | DPO breach log with containment, ICO decision and reason. Routing elsewhere is Q15. |
| K9 Retention schedules, approval, certificate | Blocked | Needs the retention schedule (Q16). |
| K10 Structured transfer when a pupil leaves | Blocked | Needs the target format and channel (Q17). |
| K11 Full export and certified deletion at contract end | Blocked | Needs the export format and contract terms (Q17). |

### L. Notifications
| Story | Status | Notes |
|---|---|---|
| L1 Link-only alerts | Partial | In-app alerts work; email or SMS needs a provider (Q2). |
| L2 Choose which alerts | Done | |

### M. Onboarding and school operations
| Story | Status | Notes |
|---|---|---|
| M1 Set-up wizard with bulk import | Partial | Pupil and staff imports and set-up prompts work; a guided wizard depends on the onboarding order agreed (Q24). |
| M2 Roll into a new academic year | Done | Preview, move up, final year marked as left. |
| M3 Validate imports before go-live | Partial | Pupil and staff imports validate first; a provision import needs a spreadsheet layout (Q24). |

## Questions for the stakeholder or previous owner

These are the things I could not decide or build without someone else.

**Infrastructure and access**
1. **Database and hosting.** Where will this run (provider, UK region), and can we get a staging Postgres? Nothing has been tested against a real database yet.
2. **Email or SMS provider.** Which service sends invites, alerts and review reminders (for example Microsoft 365, SendGrid, GOV.UK Notify)? Until then, links are copied by hand and alerts are in-app only.
3. **GitHub.** Who owns the repository, which branch should this work go to, and can it be made private? (Making it private is something only the owner can do.)
4. **File storage and virus scanning.** Uploaded plans go to local disk and the virus scan is a stub. Which UK object storage and scanner should be used? Family uploads (H2) and media (K7) wait on this.
5. **Single sign-on.** Are Microsoft Entra or Google sign-in wanted for staff? If so, we need app registrations from each school or LA.

**Product decisions**
6. **DPO access.** Decision D-15 says the DPO has no routine browsing of pupils, but the code lets the DPO read every pupil at their school. Which is right?
7. **Rights transfer (A9).** What exactly happens at the end of compulsory school age: does the parent lose access automatically, and who confirms the young person's capacity or representative?
8. **Invite links shown to SENCos.** Is it acceptable that a SENCo sees and passes on an invite link until email exists?
9. **Scanned plans.** Do LAs send scanned (image-only) PDFs? If so, OCR is needed and adds cost.
10. **Session generation.** Sessions are created 6 weeks ahead by a nightly job. Is that right, and who schedules the job in hosting?
11. **Report limits (E6, E8).** Defaults are 5,000 words per report; ad-hoc reports 10 free and 20 maximum for SENCos, 5 and 10 for social workers. Are these right?
12. **Review pack format (I5).** Is there an existing Word template, and which accessibility standard should the PDF meet?
13. **Statutory dates (I4, I6).** Defaults: circulate 2 weeks before the meeting, school report 2 weeks after, LA decision 4 weeks after. Which dates and reminders are wanted, and who signs off the neutral appeal wording?
14. **Amend permission (J6).** Every LA officer can amend until their LA admin withdraws it. Should it start withdrawn instead?
15. **Safeguarding and breach routing (K1, K8, E7).** Do schools want concerns and breaches sent into their own systems (for example CPOMS or MyConcern), or handled inside eSEND?
16. **Retention schedule (K9).** Which retention periods apply to each record type (IRMS toolkit or the LA's own)?
17. **Transfers and exit (K10, K11).** What format should a pupil transfer or a contract-end export use (for example CTF/CSV/PDF bundle), and how should deletion be certified?
18. **Old spreadsheets.** Does anyone still need to upload `.xls` (Excel 97–2003) files?
19. **MFA recovery.** When a member of staff loses their phone, who resets their MFA and how is that checked? Should MFA secrets be encrypted with a separate key?
23. **Access defaults (A8, A10).** Parents get full or view-only access; a second school can only read unless the home school allows recording. Are these the right levels?
24. **Onboarding (M1, M3).** What order should a new school's set-up wizard follow, and is there a standard spreadsheet layout for provision?

**Before going live**
20. **Assurance.** Penetration test, DPIA, DPA with each school and LA, and clinical/safeguarding sign-off: who arranges these, and by when?
21. **LA-to-school mapping.** LA access depends on each school being linked to its LA. Who provides that list for real schools?
22. **Existing data.** Are there real users in any existing deployment? If so, run `scripts/rotate-default-passwords.ts` there first, and apply the audit lock (`npm run db:audit-lock`).
