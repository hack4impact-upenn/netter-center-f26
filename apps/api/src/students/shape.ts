import {
  ClearanceCode,
  isCompliant,
  isRequired,
  type ClearanceCodeType,
  type StudentForRules,
} from "../clearance-rules";

export const CLEARANCE_CODES = Object.values(ClearanceCode);

export const CLEARANCE_SHORT: Record<ClearanceCodeType, string> = {
  PA_CHILD_ABUSE: "PA Child Abuse",
  PATCH: "PATCH",
  FBI_OR_AFFIDAVIT: "FBI",
  MANDATED_REPORTER: "Mandated Reporter",
  SDP_CODE_OF_CONDUCT: "SDP Code of Conduct",
  INTL_AFFIDAVIT: "Intl. Affidavit",
};

const STATUSES = new Set([
  "not_issued",
  "not_started",
  "in_progress",
  "complete",
  "affidavit",
  "not_applicable",
]);

export type ClearanceStatus =
  | "not_issued"
  | "not_started"
  | "in_progress"
  | "complete"
  | "affidavit"
  | "not_applicable";

export type Cell = {
  status: ClearanceStatus;
  required: boolean;
  label: string | null;
  /** The Box file that satisfies this clearance, once a sync has seen it. */
  box_file_id: string | null;
  /** When the status last changed. For in-progress items, when they entered the review queue. */
  status_updated_at: string | null;
};

export type Named = { id: string; name: string };

export type StudentRow = {
  id: string;
  email: string;
  pennkey: string | null;
  first_name: string;
  last_name: string;
  school: StudentForRules["school"];
  position_type: StudentForRules["position_type"];
  works_in_partner_afterschool: boolean;
  is_international: boolean;
  in_sdp: boolean;
  archived: boolean;
  courses: Named[];
  programs: Named[];
  clearances: Record<ClearanceCodeType, Cell>;
  compliant: boolean;
  last_reminded: string | null;
  box_folder_url: string | null;
};

export type StudentDetail = StudentRow & {
  history: { at: string; text: string }[];
};

export type DbStudent = {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  school: StudentForRules["school"];
  position_type: StudentForRules["position_type"];
  works_in_partner_afterschool: number | boolean;
  is_international: number | boolean;
  in_sdp: number | boolean;
  archived: number | boolean;
  box_folder_url?: string | null;
  pennkey?: string | null;
};

export function flag(value: number | boolean): boolean {
  return value === true || value === 1;
}

export function asStatus(value: string | null | undefined): ClearanceStatus {
  return value && STATUSES.has(value) ? (value as ClearanceStatus) : "not_issued";
}

export function toStudentRow(
  student: DbStudent,
  courses: Named[],
  programs: Named[],
  statuses: {
    code: string;
    status: string | null;
    box_file_id?: string | null;
    status_updated_at?: string | null;
  }[],
  lastReminded: string | null
): StudentRow {
  const rules: StudentForRules = {
    school: student.school,
    position_type: student.position_type,
    works_in_partner_afterschool: student.works_in_partner_afterschool,
    is_international: student.is_international,
    in_sdp: student.in_sdp,
  };
  const byCode = new Map(statuses.map((row) => [row.code, row]));
  const clearances = {} as Record<ClearanceCodeType, Cell>;
  for (const code of CLEARANCE_CODES) {
    const req = isRequired(rules, code);
    clearances[code] = {
      status: asStatus(byCode.get(code)?.status),
      required: req.required,
      label: req.label,
      box_file_id: byCode.get(code)?.box_file_id ?? null,
      status_updated_at: byCode.get(code)?.status_updated_at ?? null,
    };
  }
  return {
    id: student.id,
    email: student.email,
    pennkey: student.pennkey ?? null,
    first_name: student.first_name,
    last_name: student.last_name,
    school: student.school,
    position_type: student.position_type,
    works_in_partner_afterschool: flag(student.works_in_partner_afterschool),
    is_international: flag(student.is_international),
    in_sdp: flag(student.in_sdp),
    archived: flag(student.archived),
    courses,
    programs,
    clearances,
    compliant: isCompliant(
      rules,
      CLEARANCE_CODES.map((code) => ({ code, status: clearances[code].status }))
    ),
    last_reminded: lastReminded,
    box_folder_url: student.box_folder_url ?? null,
  };
}

/** Required clearances the student has not started. Matches the Students page. */
export function missingOf(student: StudentRow) {
  return CLEARANCE_CODES.filter((code) => {
    const cell = student.clearances[code];
    return cell.required && (cell.status === "not_started" || cell.status === "not_issued");
  }).map((code) => ({ code, short: CLEARANCE_SHORT[code] }));
}
