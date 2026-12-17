import type { ClearanceCode } from "./clearance-status";

/** File name in a student's Box folder -> the clearance it satisfies. */
export const FILE_TO_CODE: Record<string, ClearanceCode> = {
  "PCA.pdf": "PA_CHILD_ABUSE",
  "PATCH.pdf": "PATCH",
  "FBI.pdf": "FBI_OR_AFFIDAVIT",
  "MR.pdf": "MANDATED_REPORTER",
  "SDP.pdf": "SDP_CODE_OF_CONDUCT",
  "INTL.pdf": "INTL_AFFIDAVIT",
};

export type SyncStudent = {
  id: string;
  first_name: string;
  last_name: string;
  pennkey?: string | null;
  clearances: Partial<Record<ClearanceCode, { status: string; updatedAt: string }>>;
};

export type BoxStudentFolder = {
  folderName: string;
  files?: { id: string; name: string; createdAt: string | null; modifiedAt: string | null }[];
  error?: string;
};

export type SyncChange = { studentId: string; code: ClearanceCode; file: string };
export type FileLink = { studentId: string; code: ClearanceCode; fileId: string };

/** "ZHAO_GRACE" key for a student, the same shape the folder importer creates. */
export function folderKey(last: string, first: string) {
  const clean = (v: string) => v.trim().replace(/\s+/g, " ");
  return `${clean(last)}_${clean(first)}`.toUpperCase().normalize("NFC");
}

/** SQLite stores UTC as "YYYY-MM-DD HH:MM:SS"; ISO strings pass through. */
function time(value: string | null | undefined) {
  if (!value) return NaN;
  return Date.parse(/[T]/.test(value) ? value : `${value.replace(" ", "T")}Z`);
}

/**
 * Decide which clearances a Box upload should reopen for review.
 * - not_issued (never touched): any matching file opens it.
 * - not_started (an admin sent it back): only a file newer than that decision does,
 *   because a rejected file stays in Box until the student replaces it.
 * - in_progress, complete, affidavit: never changed by a sync.
 */
export function planBoxSync(students: SyncStudent[], folders: BoxStudentFolder[]) {
  const byKey = new Map<string, SyncStudent[]>();
  for (const s of students) {
    const key = folderKey(s.last_name, s.first_name);
    byKey.set(key, [...(byKey.get(key) ?? []), s]);
  }

  const changes: SyncChange[] = [];
  const links: FileLink[] = [];
  const unmatched: string[] = [];
  const ambiguous: string[] = [];
  const failed: string[] = [];
  for (const folder of folders) {
    if (folder.error) {
      failed.push(folder.folderName);
      continue;
    }
    // LASTNAME_FIRSTNAME_pennkey picks one student; LASTNAME_FIRSTNAME matches by name.
    const name = folder.folderName.normalize("NFC").toUpperCase();
    const owner = students.filter(
      (s) => s.pennkey && name.endsWith(`_${s.pennkey.toUpperCase()}`)
    );
    const matches = owner.length ? owner : (byKey.get(name) ?? []);
    if (matches.length === 0) {
      unmatched.push(folder.folderName);
      continue;
    }
    if (matches.length > 1) {
      ambiguous.push(folder.folderName);
      continue;
    }
    const student = matches[0]!;
    for (const file of folder.files ?? []) {
      const code = FILE_TO_CODE[file.name];
      const current = code && student.clearances[code];
      if (!code || !current) continue;
      links.push({ studentId: student.id, code, fileId: file.id });
      if (current.status === "not_issued") {
        changes.push({ studentId: student.id, code, file: file.name });
      } else if (current.status === "not_started") {
        const uploaded = time(file.modifiedAt ?? file.createdAt);
        if (uploaded > time(current.updatedAt)) {
          changes.push({ studentId: student.id, code, file: file.name });
        }
      }
    }
  }
  return { changes, links, unmatched, ambiguous, failed };
}
