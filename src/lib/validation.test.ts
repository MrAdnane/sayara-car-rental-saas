import { describe, expect, it } from "vitest";
import {
  authErrorMessage,
  normalizePhone,
  validateAgencyProfile,
  validateAgencyRequest,
  validateLogin,
  validatePasswordChange,
  validateProfile,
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

describe("validateProfile (Phase 9)", () => {
  it("accepts a name and an optional Moroccan phone", () => {
    expect(
      validateProfile({ fullName: "Yasmine Alaoui", phone: "0612345678" }),
    ).toEqual({});
    expect(validateProfile({ fullName: "Yasmine Alaoui", phone: "" })).toEqual(
      {},
    );
    expect(
      validateProfile({
        fullName: "Yasmine Alaoui",
        phone: "+212 612-345-678",
      }),
    ).toEqual({});
  });

  it("rejects a short name and a bad phone", () => {
    const errors = validateProfile({ fullName: "Y", phone: "12345" });
    expect(errors.fullName).toBeTruthy();
    expect(errors.phone).toBeTruthy();
  });
});

describe("validatePasswordChange (Phase 9)", () => {
  const valid = {
    current: "ancien-mot-de-passe",
    next: "nouveau-mot-de-passe",
    confirm: "nouveau-mot-de-passe",
  };

  it("accepts a confirmed new password of 8+ characters", () => {
    expect(validatePasswordChange(valid)).toEqual({});
  });

  it("rejects missing current, short new, same new, mismatched confirm", () => {
    expect(validatePasswordChange({ ...valid, current: "" }).current).toBeTruthy();
    expect(
      validatePasswordChange({ ...valid, next: "court", confirm: "court" }).next,
    ).toBeTruthy();
    expect(
      validatePasswordChange({
        ...valid,
        next: valid.current,
        confirm: valid.current,
      }).next,
    ).toBeTruthy();
    expect(
      validatePasswordChange({ ...valid, confirm: "autre-chose" }).confirm,
    ).toBeTruthy();
  });
});

describe("validateAgencyProfile (Phase 9)", () => {
  it("requires a name and a city", () => {
    expect(
      validateAgencyProfile({ name: "Casa Wheels", city: "Casablanca" }),
    ).toEqual({});
    const errors = validateAgencyProfile({ name: "", city: "X" });
    expect(errors.name).toBeTruthy();
    expect(errors.city).toBeTruthy();
  });
});
