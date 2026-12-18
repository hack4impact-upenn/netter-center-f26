import { describe, expect, it } from "bun:test";
import { validateClearanceChange } from "../clearance-status";

describe("validateClearanceChange", () => {
  it("accepts a normal review outcome", () => {
    expect(validateClearanceChange("PATCH", "complete")).toEqual({
      code: "PATCH",
      status: "complete",
    });
  });

  it("rejects an unknown clearance", () => {
    expect(validateClearanceChange("NOPE", "complete")).toHaveProperty("error");
  });

  it("rejects statuses an admin cannot set by hand", () => {
    expect(validateClearanceChange("PATCH", "not_applicable")).toHaveProperty("error");
    expect(validateClearanceChange("PATCH", undefined)).toHaveProperty("error");
  });

  it("allows affidavit only on the FBI clearance", () => {
    expect(validateClearanceChange("FBI_OR_AFFIDAVIT", "affidavit")).toEqual({
      code: "FBI_OR_AFFIDAVIT",
      status: "affidavit",
    });
    expect(validateClearanceChange("PATCH", "affidavit")).toHaveProperty("error");
  });
});
