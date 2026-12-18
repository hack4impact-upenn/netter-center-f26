import { execute, query } from "../integrations/database";
import type { SyncStudent } from "./box-sync";
import type { ClearanceCode, SettableStatus } from "./clearance-status";
import type { ImportRow } from "./csv";
import { DEFAULT_TEMPLATES, type EmailTemplate } from "./template-text";
import {
  toStudentRow,
  type DbStudent,
  type Named,
  type StudentDetail,
  type StudentRow,
} from "./shape";

const STUDENT_COLUMNS = `id, email, pennkey, first_name, last_name, school, position_type,
  works_in_partner_afterschool, is_international, in_sdp, archived, box_folder_url`;

type Link = { student_id: string; id: string; name: string };
type StatusRow = {
  student_id: string;
  code: string;
  status: string | null;
  box_file_id: string | null;
  status_updated_at: string | null;
};
type ReminderRow = { student_id: string; last_reminded: string | null };

/** Runs an IN (...) query in batches, since D1 allows at most 100 parameters per query. */
async function queryByIds<T>(sql: (marks: string) => string, ids: string[]): Promise<T[]> {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
  const rows = await Promise.all(
    batches.map((batch) => query<T>(sql(batch.map(() => "?").join(", ")), batch))
  );
  return rows.flat();
}

async function attachments(ids: string[]) {
  if (ids.length === 0) {
    return {
      courses: new Map<string, Named[]>(),
      programs: new Map<string, Named[]>(),
      statuses: new Map<
        string,
        {
          code: string;
          status: string | null;
          box_file_id: string | null;
          status_updated_at: string | null;
        }[]
      >(),
      reminded: new Map<string, string | null>(),
    };
  }
  const [courses, programs, statuses, reminded] = await Promise.all([
    queryByIds<Link>(
      (marks) => `SELECT sc.student_id, c.id, c.code AS name
       FROM student_courses sc JOIN courses c ON c.id = sc.course_id
       WHERE sc.student_id IN (${marks})`,
      ids
    ),
    queryByIds<Link>(
      (marks) => `SELECT sp.student_id, p.id, p.name
       FROM student_programs sp JOIN programs p ON p.id = sp.program_id
       WHERE sp.student_id IN (${marks})`,
      ids
    ),
    queryByIds<StatusRow>(
      (marks) => `SELECT sc.student_id, ct.code, sc.status, sc.box_file_id, sc.status_updated_at
       FROM student_clearances sc JOIN clearance_types ct ON ct.id = sc.clearance_type_id
       WHERE sc.student_id IN (${marks})`,
      ids
    ),
    queryByIds<ReminderRow>(
      (marks) => `SELECT student_id, MAX(sent_at) AS last_reminded
       FROM student_reminders WHERE student_id IN (${marks}) GROUP BY student_id`,
      ids
    ),
  ]);
  const group = <T extends { student_id: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const row of rows) map.set(row.student_id, [...(map.get(row.student_id) ?? []), row]);
    return map;
  };
  return {
    courses: group(courses),
    programs: group(programs),
    statuses: group(statuses),
    reminded: new Map(reminded.map((row) => [row.student_id, row.last_reminded])),
  };
}

function assemble(students: DbStudent[], extra: Awaited<ReturnType<typeof attachments>>): StudentRow[] {
  return students.map((student) =>
    toStudentRow(
      student,
      (extra.courses.get(student.id) ?? []).map(({ id, name }) => ({ id, name })),
      (extra.programs.get(student.id) ?? []).map(({ id, name }) => ({ id, name })),
      (extra.statuses.get(student.id) ?? []).map(({ code, status, box_file_id, status_updated_at }) => ({
        code,
        status,
        box_file_id,
        status_updated_at,
      })),
      extra.reminded.get(student.id) ?? null
    )
  );
}

export async function listStudents(): Promise<StudentRow[]> {
  const students = await query<DbStudent>(
    `SELECT ${STUDENT_COLUMNS} FROM students ORDER BY last_name, first_name`
  );
  return assemble(students, await attachments(students.map((student) => student.id)));
}

export async function getStudent(id: string): Promise<StudentDetail | null> {
  const [student] = await query<DbStudent>(
    `SELECT ${STUDENT_COLUMNS} FROM students WHERE id = ?`,
    [id]
  );
  if (!student) return null;
  const [row] = assemble([student], await attachments([id]));
  const history = await query<{ at: string; text: string }>(
    "SELECT at, text FROM student_events WHERE student_id = ? ORDER BY at DESC, id DESC",
    [id]
  );
  return { ...row!, history };
}

export async function studentsByIds(ids: string[]): Promise<StudentRow[]> {
  if (ids.length === 0) return [];
  const students = await queryByIds<DbStudent>(
    (marks) => `SELECT ${STUDENT_COLUMNS} FROM students WHERE id IN (${marks})`,
    ids
  );
  return assemble(students, await attachments(students.map((student) => student.id)));
}

const PATCH_FIELDS = [
  "school",
  "position_type",
  "works_in_partner_afterschool",
  "is_international",
  "in_sdp",
] as const;

export type PatchInput = Partial<{
  school: "SON" | "PSOM" | "other";
  position_type: "volunteer" | "paid";
  works_in_partner_afterschool: boolean;
  is_international: boolean;
  in_sdp: boolean;
}>;

export function validatePatch(body: Record<string, unknown>): { error: string } | { changes: PatchInput } {
  const changes: PatchInput = {};
  if ("school" in body) {
    if (body.school !== "SON" && body.school !== "PSOM" && body.school !== "other") {
      return { error: "school must be SON, PSOM, or other" };
    }
    changes.school = body.school;
  }
  if ("position_type" in body) {
    if (body.position_type !== "volunteer" && body.position_type !== "paid") {
      return { error: "position_type must be volunteer or paid" };
    }
    changes.position_type = body.position_type;
  }
  for (const key of ["works_in_partner_afterschool", "is_international", "in_sdp"] as const) {
    if (key in body) {
      if (typeof body[key] !== "boolean") return { error: `${key} must be true or false` };
      changes[key] = body[key];
    }
  }
  if (!PATCH_FIELDS.some((key) => key in changes)) {
    return { error: "Nothing to update" };
  }
  return { changes };
}

const PATCH_LABEL: Record<keyof PatchInput, string> = {
  school: "School",
  position_type: "Position",
  works_in_partner_afterschool: "Works in a partner afterschool program",
  is_international: "International student",
  in_sdp: "In SDP",
};

export async function patchStudent(id: string, changes: PatchInput): Promise<boolean> {
  const existing = await getStudent(id);
  if (!existing) return false;
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const key of PATCH_FIELDS) {
    if (changes[key] === undefined) continue;
    sets.push(`${key} = ?`);
    params.push(typeof changes[key] === "boolean" ? (changes[key] ? 1 : 0) : changes[key]);
  }
  sets.push("updated_at = CURRENT_TIMESTAMP");
  await execute(`UPDATE students SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
  const text = PATCH_FIELDS.filter((key) => changes[key] !== undefined)
    .map((key) => `${PATCH_LABEL[key]} set to ${String(changes[key])}`)
    .join(". ");
  await addEvent(id, text);
  return true;
}

const STATUS_TEXT: Record<SettableStatus, string> = {
  not_started: "sent back (not started)",
  in_progress: "marked in progress",
  complete: "approved",
  affidavit: "approved (affidavit)",
};

/** Returns false when the student or clearance row does not exist. */
export async function setClearanceStatus(
  studentId: string,
  code: ClearanceCode,
  status: SettableStatus,
  note?: string,
  reason?: string
): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `UPDATE student_clearances SET status = ?, status_updated_at = CURRENT_TIMESTAMP,
       rejection_reason = ?
     WHERE student_id = ? AND clearance_type_id = (SELECT id FROM clearance_types WHERE code = ?)
     RETURNING id`,
    [status, reason ?? null, studentId, code]
  );
  if (rows.length === 0) return false;
  await addEvent(
    studentId,
    note ?? `${code} ${STATUS_TEXT[status]}${reason ? `: ${reason}` : ""}`
  );
  return true;
}

/** Remember which Box file satisfies a clearance, so the Review queue can open it. */
export async function setBoxFileId(studentId: string, code: ClearanceCode, fileId: string) {
  await execute(
    `UPDATE student_clearances SET box_file_id = ?
     WHERE student_id = ? AND clearance_type_id = (SELECT id FROM clearance_types WHERE code = ?)
       AND (box_file_id IS NULL OR box_file_id != ?)`,
    [fileId, studentId, code, fileId]
  );
}

/** Current students with each clearance's status and when it last changed, for the Box sync. */
export async function listSyncTargets(): Promise<SyncStudent[]> {
  const rows = await query<{
    id: string;
    first_name: string;
    last_name: string;
    pennkey: string | null;
    code: ClearanceCode;
    status: string;
    status_updated_at: string;
  }>(
    `SELECT s.id, s.first_name, s.last_name, s.pennkey, ct.code, sc.status, sc.status_updated_at
     FROM students s
     JOIN student_clearances sc ON sc.student_id = s.id
     JOIN clearance_types ct ON ct.id = sc.clearance_type_id
     WHERE s.archived = 0`
  );
  const byId = new Map<string, SyncStudent>();
  for (const r of rows) {
    const student = byId.get(r.id) ?? {
      id: r.id,
      first_name: r.first_name,
      last_name: r.last_name,
      pennkey: r.pennkey,
      clearances: {},
    };
    student.clearances[r.code] = { status: r.status, updatedAt: r.status_updated_at };
    byId.set(r.id, student);
  }
  return [...byId.values()];
}

export async function addEvent(studentId: string, text: string, at = new Date().toISOString()) {
  await execute("INSERT INTO student_events (student_id, at, text) VALUES (?, ?, ?)", [
    studentId,
    at,
    text,
  ]);
}

async function idFor(table: "courses" | "programs", column: "code" | "name", value: string) {
  await execute(`INSERT OR IGNORE INTO ${table} (${column}) VALUES (?)`, [value]);
  const [row] = await query<{ id: string }>(`SELECT id FROM ${table} WHERE ${column} = ?`, [
    value,
  ]);
  return row?.id;
}

async function replaceLinks(studentId: string, courses: string[], programs: string[]) {
  await execute("DELETE FROM student_courses WHERE student_id = ?", [studentId]);
  await execute("DELETE FROM student_programs WHERE student_id = ?", [studentId]);
  for (const name of courses) {
    const id = await idFor("courses", "code", name);
    if (id) {
      await execute(
        "INSERT OR IGNORE INTO student_courses (student_id, course_id) VALUES (?, ?)",
        [studentId, id]
      );
    }
  }
  for (const name of programs) {
    const id = await idFor("programs", "name", name);
    if (id) {
      await execute(
        "INSERT OR IGNORE INTO student_programs (student_id, program_id) VALUES (?, ?)",
        [studentId, id]
      );
    }
  }
}

async function ensureClearances(studentId: string) {
  await execute(
    `INSERT INTO student_clearances (student_id, clearance_type_id, status)
     SELECT ?, id, 'not_issued' FROM clearance_types
     WHERE NOT EXISTS (
       SELECT 1 FROM student_clearances sc
       WHERE sc.student_id = ? AND sc.clearance_type_id = clearance_types.id
     )`,
    [studentId, studentId]
  );
}

export async function importStudents(rows: ImportRow[]): Promise<{ added: number; updated: number }> {
  let added = 0;
  let updated = 0;
  for (const row of rows) {
    const [existing] = await query<{ id: string }>(
      "SELECT id FROM students WHERE lower(email) = ?",
      [row.email]
    );
    let id = existing?.id;
    if (id) {
      await execute(
        `UPDATE students SET first_name = ?, last_name = ?, school = ?, position_type = ?,
         works_in_partner_afterschool = ?, is_international = ?, in_sdp = ?, pennkey = COALESCE(?, pennkey), updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          row.first_name,
          row.last_name,
          row.school,
          row.position_type,
          row.works_in_partner_afterschool ? 1 : 0,
          row.is_international ? 1 : 0,
          row.in_sdp ? 1 : 0,
          row.pennkey,
          id,
        ]
      );
      updated++;
      await addEvent(id, "Updated from roster import");
    } else {
      const [created] = await query<{ id: string }>(
        `INSERT INTO students (
           email, first_name, last_name, school, position_type,
           works_in_partner_afterschool, is_international, in_sdp, pennkey
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        [
          row.email,
          row.first_name,
          row.last_name,
          row.school,
          row.position_type,
          row.works_in_partner_afterschool ? 1 : 0,
          row.is_international ? 1 : 0,
          row.in_sdp ? 1 : 0,
          row.pennkey,
        ]
      );
      id = created?.id;
      if (!id) throw new Error(`Could not import ${row.email}`);
      added++;
      await addEvent(id, "Added from roster import");
    }
    await ensureClearances(id);
    await replaceLinks(id, row.courses, row.programs);
  }
  return { added, updated };
}

export async function ensureTemplates(): Promise<void> {
  for (const template of DEFAULT_TEMPLATES) {
    await execute(
      "INSERT OR IGNORE INTO email_templates (key, name, subject, body) VALUES (?, ?, ?, ?)",
      [template.key, template.name, template.subject, template.body]
    );
  }
}

export async function listTemplates(): Promise<EmailTemplate[]> {
  await ensureTemplates();
  return query<EmailTemplate>(
    "SELECT key, name, subject, body, updated_at FROM email_templates ORDER BY name"
  );
}

export async function getTemplate(key: string): Promise<EmailTemplate | null> {
  await ensureTemplates();
  const [template] = await query<EmailTemplate>(
    "SELECT key, name, subject, body, updated_at FROM email_templates WHERE key = ?",
    [key]
  );
  return template ?? null;
}

export async function saveTemplate(
  key: string,
  subject: string,
  body: string
): Promise<EmailTemplate | null> {
  const existing = await getTemplate(key);
  if (!existing) return null;
  const updatedAt = new Date().toISOString();
  await execute(
    "UPDATE email_templates SET subject = ?, body = ?, updated_at = ? WHERE key = ?",
    [subject, body, updatedAt, key]
  );
  return { ...existing, subject, body, updated_at: updatedAt };
}

export async function recordReminders(studentIds: string[], at = new Date().toISOString()) {
  for (const id of studentIds) {
    await execute("INSERT INTO student_reminders (student_id, sent_at) VALUES (?, ?)", [id, at]);
    await addEvent(id, "Reminder sent", at);
  }
}
