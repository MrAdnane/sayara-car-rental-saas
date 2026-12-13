import { describe, expect, it } from "vitest";
import { agencyStatusLabel, homePathForRole, roleLabel } from "./roles";

describe("homePathForRole", () => {
  it("sends clients to the client space", () => {
    expect(homePathForRole("client")).toBe("/espace-client");
  });

  it("sends agency owners and agents to the agency space", () => {
    expect(homePathForRole("agency_owner")).toBe("/espace-agence");
    expect(homePathForRole("agent")).toBe("/espace-agence");
  });

  it("sends the super admin to the admin space", () => {
    expect(homePathForRole("super_admin")).toBe("/admin");
  });

  it("falls back to the client space when the role is unknown", () => {
    expect(homePathForRole(null)).toBe("/espace-client");
    expect(homePathForRole(undefined)).toBe("/espace-client");
  });
});

describe("labels", () => {
  it("labels every role in French", () => {
    expect(roleLabel("client")).toBe("Client");
    expect(roleLabel("super_admin")).toBe("Super admin");
    expect(roleLabel("agency_owner")).toContain("agence");
    expect(roleLabel("agent")).toContain("Agent");
  });

  it("labels agency statuses in French", () => {
    expect(agencyStatusLabel("approved")).toBe("Approuvée");
    expect(agencyStatusLabel("pending")).toContain("attente");
    expect(agencyStatusLabel("suspended")).toBe("Suspendue");
  });
});
