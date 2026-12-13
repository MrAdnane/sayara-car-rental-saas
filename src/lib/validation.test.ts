import { describe, expect, it } from "vitest";
import {
  authErrorMessage,
  normalizePhone,
  validateAgencyRequest,
  validateLogin,
  validateRegister,
} from "./validation";

describe("validateLogin", () => {
  it("accepts a valid email and password", () => {
    expect(validateLogin("client@exemple.ma", "secret123")).toEqual({});
  });

  it("rejects a bad email and an empty password", () => {
    const errors = validateLogin("pas-un-email", "");
    expect(errors.email).toBeTruthy();
    expect(errors.password).toBeTruthy();
  });
});

describe("validateRegister", () => {
  const valid = {
    fullName: "Yasmine Alaoui",
    email: "yasmine@exemple.ma",
    password: "motdepasse8",
    phone: "0612345678",
  };

  it("accepts valid input, phone optional", () => {
    expect(validateRegister(valid)).toEqual({});
    expect(validateRegister({ ...valid, phone: "" })).toEqual({});
    expect(validateRegister({ ...valid, phone: "+212 612-345-678" })).toEqual(
      {},
    );
  });

  it("rejects short name, bad email, short password, bad phone", () => {
    const errors = validateRegister({
      fullName: "Y",
      email: "yasmine@",
      password: "court",
      phone: "12345",
    });
    expect(errors.fullName).toBeTruthy();
    expect(errors.email).toBeTruthy();
    expect(errors.password).toBeTruthy();
    expect(errors.phone).toBeTruthy();
  });
});

describe("validateAgencyRequest", () => {
  it("accepts a valid agency request", () => {
    expect(
      validateAgencyRequest({
        name: "Atlas Location",
        city: "Tanger",
        phone: "+212661234567",
      }),
    ).toEqual({});
  });

  it("requires name, city and a Moroccan phone", () => {
    const errors = validateAgencyRequest({ name: "", city: "", phone: "123" });
    expect(errors.name).toBeTruthy();
    expect(errors.city).toBeTruthy();
    expect(errors.phone).toBeTruthy();
  });
});

describe("helpers", () => {
  it("normalizes phone separators", () => {
    expect(normalizePhone("+212 612-345.678")).toBe("+212612345678");
  });

  it("passes French API errors through and translates network failures", () => {
    expect(authErrorMessage("E-mail ou mot de passe incorrect.")).toContain(
      "incorrect",
    );
    expect(
      authErrorMessage("Un compte existe déjà avec cet e-mail."),
    ).toContain("déjà");
    expect(authErrorMessage("Failed to fetch")).toContain("serveur");
    expect(authErrorMessage("")).toContain("erreur");
  });
});
