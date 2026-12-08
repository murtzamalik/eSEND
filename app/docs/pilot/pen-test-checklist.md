# Pen test checklist (G2)

Before live pupil data:

- [ ] Independent pen test commissioned
- [ ] Attempt plan mutate via UI/API/import/admin — must fail + audit (scenarios 12, 16)
- [ ] Tenant isolation: school A cannot read school B pupils
- [ ] Session revoke immediate (A11)
- [ ] Upload malware path blocked/scanned
- [ ] Critical/high findings closed or accepted with risk owner
- [ ] Retest annually (NFR-SEC-04)
