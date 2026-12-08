# Story → module traceability

| Epic | Module | Paths |
|------|--------|-------|
| A Access | auth, permissions, revoke | src/lib/auth.ts, permissions.ts, api/access |
| B Plan | plan-vault | src/lib/plan-vault.ts, api/plans |
| C Provision | sessions-engine, provisions API | src/lib/sessions-engine.ts |
| D Capture | delivery, my-day | src/lib/delivery.ts, api/my-day |
| E Approve/Reports | delivery review, reports | src/lib/reports.ts |
| F Gaps | markGapsVisible, actions | sessions-engine, api/actions |
| G Impact | dashboard API | api/pupils/[id]/dashboard |
| H Portal | parent filters | permissions.parentCanSeeApproval |
| I Reviews | reviews | src/lib/reviews.ts |
| J LA amend | issueAmendment | plan-vault |
| K Trust | trust | src/lib/trust.ts |
| L Notify | NotificationPreference model | schema |
| M Onboard | import-validate | api/onboarding |
| NFR | audit, storage, CI | audit.ts, storage.ts, .github/workflows |
