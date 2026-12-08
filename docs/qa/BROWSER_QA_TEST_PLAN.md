# eSEND Browser QA Test Plan — Production gate

**Target:** http://localhost:3005  
**Credentials:** password `Password123!` · MFA `000000` (professionals) · Parent: no MFA  
**Verdict rule:** any Must failure = **DO-NOT-SHIP** until fixed and retested.

---

## Role → expected navigation (Must)

| Role | Home after login | Visible nav | Must NOT see |
|------|------------------|-------------|----------------|
| SENCO | `/app` Pupils | Pupils, My Day, Approvals | Family portal |
| HEADTEACHER | `/app` | Pupils, Approvals | Family; My Day optional |
| TA | `/app/my-day` | My Day, Pupils (assigned) | Approvals, Family, Pilot |
| TEACHER | `/app/my-day` | My Day, Pupils (assigned) | Approvals, Family |
| SCHOOL_ADMIN | `/app` | Pupils | Approvals queue, Family, My Day day-log |
| LA_USER / LA_ADMIN | `/app` | Pupils (LA) | My Day, Approvals, Family |
| PARENT | `/app/parent` | Family only | Pupils admin, My Day, Approvals |
| DPO | `/app` | Pupils (trust) | My Day, Approvals, Family |
| SYSTEM_ADMIN | `/app` admin notice | System only / no pupil PHI | Pupils list with PHI, My Day, Approvals, Family |

---

## Suite A — Auth & session (all roles)

| ID | Steps | Expected |
|----|-------|----------|
| A-01 | Open `/login` unauthenticated | Login form; no app shell |
| A-02 | Open `/app` unauthenticated | Redirect to `/login?next=/app` |
| A-03 | Login SENCO valid + MFA | Land Pupils; session badge; correct role chip |
| A-04 | Login PARENT (blank MFA ok) | Land Family; no school ops nav |
| A-05 | Login wrong password | Error; stay on login; no cookie session |
| A-06 | Login professional without MFA / wrong MFA | MFA_REQUIRED or fail; no session |
| A-07 | Sign out | Cookie cleared; `/app` redirects to login |
| A-08 | After login, call keep-alive / refresh path (stay on tab) | Session remains; no forced logout |
| A-09 | Login each seeded user once | Correct name + role shown in sidebar |

Seeded users for A-09: senco, ta, teacher, admin, head, la, laadmin, parent, dpo, sysadmin (`@school.test` / `@council.test` / `@home.test` / `@esend.test`).

---

## Suite B — Role menu isolation (critical defect under test)

| ID | Role | Assert nav labels exactly |
|----|------|---------------------------|
| B-01 | SENCO | Pupils, My Day, Approvals |
| B-02 | TA | My Day, Pupils |
| B-03 | TEACHER | My Day, Pupils |
| B-04 | HEADTEACHER | Pupils, Approvals |
| B-05 | SCHOOL_ADMIN | Pupils |
| B-06 | LA_USER | Pupils |
| B-07 | LA_ADMIN | Pupils |
| B-08 | PARENT | Family |
| B-09 | DPO | Pupils |
| B-10 | SYSTEM_ADMIN | No pupil PHI nav; system message |
| B-11 | Each role: deep-link forbidden routes | Redirect or forbidden UI (not silent admin UI) |

Forbidden deep-links by role:
- PARENT → `/app/approvals`, `/app/my-day` → blocked
- TA → `/app/approvals` → blocked
- SYSTEM_ADMIN → `/app/pupils/:id` → blocked (SYSADMIN_NO_PUPIL)
- SENCO → `/app/parent` → blocked / not for role

---

## Suite C — Jamie vertical slice (SENCO → TA → SENCO → PARENT)

| ID | Actor | Steps | Expected |
|----|-------|-------|----------|
| C-01 | SENCO | Open Jamie pupil | Name, year, plan layer banner |
| C-02 | SENCO | Import EHCP | Success message; plan version appears |
| C-03 | SENCO | Activate plan | Status CURRENT / activated |
| C-04 | SENCO | Schedule F-001 | Expected sessions created |
| C-05 | SENCO | Test plan mutate deny | API/UI shows forbidden |
| C-06 | TA | Open My Day | Sees Jamie / F-001 unrecorded (if scheduled today) |
| C-07 | TA | Log Delivered | Success; item no longer Needs log |
| C-08 | SENCO | Approvals queue | Submitted item (if not auto-publish) or empty with auto-publish |
| C-09 | SENCO | Approve if present | Leaves queue |
| C-10 | PARENT | Family view | Sees Jamie link; only approved/auto-published records |
| C-11 | PARENT | No unapproved drafts | Unapproved never listed |

---

## Suite D — Cross-role negative tests

| ID | Actor | Action | Expected |
|----|-------|--------|----------|
| D-01 | TEACHER | Call plan mutate API via UI button if visible | Button hidden OR deny |
| D-02 | TA | Open Approvals URL | Forbidden / redirect home |
| D-03 | LA_USER | Open My Day | Forbidden / redirect |
| D-04 | PARENT | Open Pupils register `/app` | Redirect to Family |
| D-05 | SYSTEM_ADMIN | Open pupil detail | No PHI / blocked |
| D-06 | SCHOOL_ADMIN | Open Approvals | Forbidden (approve is SENCO/HEAD) |

---

## Suite E — Page smoke (each role home)

| ID | Check |
|----|-------|
| E-01 | No React crash / blank main |
| E-02 | Sidebar shows correct user email |
| E-03 | Primary CTA(s) reachable |
| E-04 | Console: no app-origin uncaught errors on home |

---

## Suite F — Pilot / public

| ID | Steps | Expected |
|----|-------|----------|
| F-01 | `/` landing | Brand eSEND, Sign in, Pilot readiness |
| F-02 | `/docs/pilot` | Gates G1–G8 listed |
| F-03 | Logged-in professional may open pilot from nav only if role allows (SENCO/admin) |

---

## Execution order

1. Fix RBAC nav + page guards (known defect: identical admin menu).  
2. Redeploy Docker.  
3. Run Suite A → B → C → D → E → F in browser.  
4. Log PASS/FAIL per ID.  
5. Fix failures; retest failed IDs only + smoke A-03/B-01/B-08.  
6. Issue **SHIP** or **DO-NOT-SHIP**.

---

## Pass criteria for SHIP

- 100% of Must IDs in A, B, C, D pass  
- No role sees another role’s operational menu  
- Parent never sees unapproved delivery  
- Plan mutate deny still holds for non-LA  
- Session login/logout works for all 10 seeded users  
