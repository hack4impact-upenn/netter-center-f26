import { useCallback, useEffect, useState } from "react";
import { get } from "../services/api";

/** Codes mirror clearance_types in the DB and ClearanceCode in clearance-rules.ts. */
export const CLEARANCES = [
  { code: "PA_CHILD_ABUSE", short: "PA Child Abuse" },
  { code: "PATCH", short: "PATCH" },
  { code: "FBI_OR_AFFIDAVIT", short: "FBI" },
  { code: "MANDATED_REPORTER", short: "Mandated Reporter" },
  { code: "SDP_CODE_OF_CONDUCT", short: "SDP Code of Conduct" },
  { code: "INTL_AFFIDAVIT", short: "Intl. Affidavit" },
] as const;
export type Code = (typeof CLEARANCES)[number]["code"];

export type Status =
  | "not_issued"
  | "not_started"
  | "in_progress"
  | "complete"
  | "affidavit"
  | "not_applicable";

/** What the API must return per clearance (see the overview endpoint change). */
export type Cell = {
  status: Status;
  required: boolean;
  label: string | null;
  /** Set once a Box sync has seen the file; lets the Review queue open it. */
  box_file_id: string | null;
  /** UTC "YYYY-MM-DD HH:MM:SS". For in-progress items, when they entered the queue. */
  status_updated_at: string | null;
};

export type StudentRow = {
  id: string;
  email: string;
  pennkey: string | null;
  first_name: string;
  last_name: string;
  school: "SON" | "PSOM" | "other";
  position_type: "volunteer" | "paid";
  works_in_partner_afterschool: boolean;
  is_international: boolean;
  in_sdp: boolean;
  archived: boolean; // drives the Current / Past tabs
  courses: { id: string; name: string }[];
  programs: { id: string; name: string }[];
  clearances: Record<Code, Cell>;
  compliant: boolean; // computed by the API, never edited by hand
  last_reminded: string | null;
};

export type StudentDetail = StudentRow & {
  box_folder_url: string | null;
  history: { at: string; text: string }[];
};

export const fullName = (s: StudentRow) => `${s.last_name}, ${s.first_name}`;
export const byName = (a: StudentRow, b: StudentRow) =>
  fullName(a).localeCompare(fullName(b));

/** First course alphabetically. A student is listed once, under this course. */
export function primaryCourse(s: StudentRow): string {
  return s.courses.map((c) => c.name).sort()[0] ?? "No course";
}

export const matches = (s: StudentRow, q: string) => {
  const t = q.trim().toLowerCase();
  return (
    !t ||
    fullName(s).toLowerCase().includes(t) ||
    `${s.first_name} ${s.last_name}`.toLowerCase().includes(t) ||
    s.email.toLowerCase().includes(t)
  );
};

/** Required documents the student hasn't started. */
export const missing = (s: StudentRow) =>
  CLEARANCES.filter(({ code }) => {
    const c = s.clearances[code];
    return c.required && (c.status === "not_started" || c.status === "not_issued");
  });

export const waiting = (s: StudentRow) =>
  CLEARANCES.filter(({ code }) => s.clearances[code].status === "in_progress");

export function useStudents() {
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setStudents((await get<{ students: StudentRow[] }>("/api/students")).students);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load students");
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  return { students, error, reload };
}
