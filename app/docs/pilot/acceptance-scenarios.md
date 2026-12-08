# Acceptance scenarios 1–29 — traceability

| # | Covered by |
|---|------------|
| 1 School cannot edit plan | `/api/plans/[id]/mutate` + rbac.test |
| 2 Missing session no-record | expected session engine + dashboard |
| 3 SENCo edit preserves history | delivery review + RecordHistory |
| 4 LA version 2 effective date | issueAmendment |
| 5 Review pack | reviews freezePack |
| 6 Restricted section | schoolAdminRestrictedSections + ACC |
| 7 Parent dispute / hold | concerns escalateConcern |
| 8 SAR | compileSar |
| 9 Retention + hold | approveDeletion LEGAL_HOLD |
| 10 30s log | My Day 3-tap UI |
| 11 a11y | pilot gate G5 checklist |
| 12 Mutate attempts fail | mutate route + audit |
| 13 Export separation | school panel label + plan original |
| 14 Review dates | computeStatutoryDates |
| 15 Rights request history | compileSar |
| 16 Non-LA amend denied | assertCanMutatePlan |
| 17 LA amendment stamp | issueAmendment |
| 18 Stamp immutable | further amendment only |
| 19 Amend grant LA admin | role LA_ADMIN only grants in product rules |
| 20 Delivery vs observation | separate models |
| 21 Teacher cannot edit TA | reviewDelivery author check |
| 22-24 Report limits | createReport |
| 25 Calendar exception | CalendarException API |
| 26 Comment not on plan text | Comment target school panel |
| 27 Late/future reports | createReport FUTURE_DATE |
| 28-29 Import verify | importPlan + activate |

Automated unit tests: `npm test`. Remaining e2e marked for Playwright in pilot hardening.
