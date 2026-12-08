import { describe, expect, it } from "vitest";
import { assertCanMutatePlan, canAmendPlan, canImportPlan, schoolAdminRestrictedSections } from "./rbac";

describe("RBAC / INV-1", () => {
  it("only LA roles can amend", () => {
    expect(canAmendPlan("LA_USER")).toBe(true);
    expect(canAmendPlan("LA_ADMIN")).toBe(true);
    expect(canAmendPlan("SENCO")).toBe(false);
    expect(canAmendPlan("TEACHER")).toBe(false);
    expect(canAmendPlan("SYSTEM_ADMIN")).toBe(false);
  });

  it("assertCanMutatePlan throws for school roles", () => {
    expect(() => assertCanMutatePlan("SENCO")).toThrowError(/PLAN_AMEND_FORBIDDEN/);
    expect(() => assertCanMutatePlan("LA_USER")).not.toThrow();
  });

  it("import allowed for LA SENCo school admin", () => {
    expect(canImportPlan("SENCO")).toBe(true);
    expect(canImportPlan("SCHOOL_ADMIN")).toBe(true);
    expect(canImportPlan("TA")).toBe(false);
  });

  it("school admin restricted sections include C D J K", () => {
    expect(schoolAdminRestrictedSections()).toEqual(["C", "D", "J", "K"]);
  });
});
