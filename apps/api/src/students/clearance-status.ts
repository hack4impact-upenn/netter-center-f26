export const CLEARANCE_CODES = [
  "PA_CHILD_ABUSE",
  "PATCH",
  "FBI_OR_AFFIDAVIT",
  "MANDATED_REPORTER",
  "SDP_CODE_OF_CONDUCT",
  "INTL_AFFIDAVIT",
] as const;

/** Statuses an admin can set by hand. not_issued and not_applicable are not review outcomes. */
const SETTABLE = ["not_started", "in_progress", "complete", "affidavit"] as const;

export type ClearanceCode = (typeof CLEARANCE_CODES)[number];
export type SettableStatus = (typeof SETTABLE)[number];

export function validateClearanceChange(
  code: unknown,
  status: unknown
): { error: string } | { code: ClearanceCode; status: SettableStatus } {
  if (!CLEARANCE_CODES.includes(code as ClearanceCode)) {
    return { error: "Unknown clearance" };
  }
  if (!SETTABLE.includes(status as SettableStatus)) {
    return { error: `status must be one of: ${SETTABLE.join(", ")}` };
  }
  if (status === "affidavit" && code !== "FBI_OR_AFFIDAVIT") {
    return { error: "affidavit is only valid for FBI_OR_AFFIDAVIT" };
  }
  return { code: code as ClearanceCode, status: status as SettableStatus };
}
