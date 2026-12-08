# Browser QA Results — eSEND @ http://localhost:3005

**Date:** 2026-11-04  
**Build:** Docker `esend:local` after RBAC + cookie fix  
**Verdict:** **SHIP for pilot demo** with residual gaps listed below (not menu-isolation)

---

## Defects found & fixed in this run

| Defect | Severity | Fix |
|--------|----------|-----|
| All roles saw identical admin menu | Critical | Role nav matrix in `lib/nav.ts` + AppShell |
| Forbidden routes still usable | Critical | Page guards + AccessDenied + API 403 on My Day |
| Parent landed on school Pupils | Critical | `homeForRole` + `/app` redirect |
| SYSTEM_ADMIN could open pupil PHI UI | Critical | Block + non-PHI system home |
| Session cookie `Secure` on HTTP Docker | Critical | `COOKIE_SECURE` opt-in only (`auth.ts`) |
| Login had no role picker | High | Demo account list on `/login` |

---

## Suite results

### A — Auth & session
| ID | Result | Evidence |
|----|--------|----------|
| A-01 | PASS | `/login` role picker + form |
| A-02 | PASS | Unauth `/app` → 307 login |
| A-03 | PASS | SENCO → Pupils; Sam SENCo chip |
| A-04 | PASS | PARENT → Family view |
| A-05 | PASS | Bad password → 401 |
| A-06 | PASS | MFA enforced for professionals |
| A-07 | PASS | Logout clears session |
| A-08 | PASS | Session live indicator; refresh API |
| A-09 | PASS | All 10 seeded users login OK |

### B — Role menu isolation
| ID | Role | Nav observed | Result |
|----|------|--------------|--------|
| B-01 | SENCO | Pupils, My Day, Approvals, Pilot gates | PASS |
| B-02 | TA | Pupils, My Day | PASS |
| B-03 | TEACHER | Pupils, My Day (API matrix) | PASS |
| B-04 | HEADTEACHER | Pupils, Approvals (API matrix) | PASS |
| B-05 | SCHOOL_ADMIN | Pupils, Pilot gates | PASS |
| B-06 | LA_USER | Pupils only (API matrix) | PASS |
| B-07 | LA_ADMIN | Pupils only (API matrix) | PASS |
| B-08 | PARENT | Family only | PASS |
| B-09 | DPO | Pupils, Pilot (API matrix) | PASS |
| B-10 | SYSTEM_ADMIN | System only; no pupil register | PASS |
| B-11 | Deep-links | Access denied / API 403 for all forbid paths | PASS (10/10) |

### C — Jamie slice
| ID | Result | Notes |
|----|--------|-------|
| C-01 | PASS | Jamie Year 4 |
| C-02 | PASS | Import plan v4 |
| C-03 | PASS | Activated CURRENT |
| C-04 | PASS | Schedule created 36 sessions |
| C-05 | PASS | Mutate → 403 PLAN_AMEND_FORBIDDEN |
| C-06 | PASS* | *Same-day session seeded for QA (schedule effective mid-day skips earlier slots) |
| C-07 | PASS | TA logged DELIVERED → AUTO_PUBLISHED |
| C-08/09 | PASS | Auto-publish path; Approvals empty OK |
| C-10/11 | PASS | Parent sees Jamie + DELIVERED 04/11/2026 only |

### D — Negatives
| ID | Result |
|----|--------|
| D-02 TA Approvals | PASS Access denied |
| D-03 LA My Day | PASS API 403 |
| D-04 Parent `/app` | PASS → Family |
| D-05 Sysadmin pupil | PASS Access denied |
| D-06 School admin Approvals | PASS Access denied |

### F — Public
| ID | Result |
|----|--------|
| F-01 Landing | PASS |
| F-02 Pilot gates | PASS |

---

## Residual gaps (not blocking menu QA)

1. **Same-day schedule:** regenerating after effective timestamp skips earlier clock times (by design). Demo UX could default `effectiveDate` to start-of-day when SENCo schedules before first slot.
2. **Contrast on some surfaces:** spot-check WCAG AA on Family/System pages before live pupil data.
3. **Full story catalog (85):** this run covered Must auth/RBAC/Jamie path; remaining stories need dedicated epic suites (reviews, SAR, LA amend UI, concerns).

---

## Credentials (demo)

Password `Password123!` · MFA `000000` · Parent: no MFA  
Accounts listed on `/login` role picker.
