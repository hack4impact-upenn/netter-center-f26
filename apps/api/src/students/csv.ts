export const IMPORT_COLUMNS = [
  "first_name",
  "last_name",
  "email",
  "school",
  "position_type",
  "works_in_partner_afterschool",
  "is_international",
  "in_sdp",
  "programs",
  "courses",
] as const;

export type ImportRow = {
  email: string;
  /** Optional column. Blank keeps whatever is already saved. */
  pennkey: string | null;
  first_name: string;
  last_name: string;
  school: "SON" | "PSOM" | "other";
  position_type: "volunteer" | "paid";
  works_in_partner_afterschool: boolean;
  is_international: boolean;
  in_sdp: boolean;
  programs: string[];
  courses: string[];
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function schoolOf(value: string): ImportRow["school"] | null {
  if (/^son$/i.test(value)) return "SON";
  if (/^psom$/i.test(value)) return "PSOM";
  if (/^other$/i.test(value)) return "other";
  return null;
}

function positionOf(value: string): ImportRow["position_type"] | null {
  const v = value.trim().toLowerCase();
  if (v === "volunteer" || v === "paid") return v;
  return null;
}

function flagOf(value: string): boolean | null {
  const v = value.trim().toLowerCase();
  if (v === "true" || v === "1" || v === "yes") return true;
  if (v === "false" || v === "0" || v === "no" || v === "") return false;
  return null;
}

function listOf(value: string): string[] {
  const seen = new Set<string>();
  for (const part of value.split(";")) {
    const name = part.trim();
    if (name) seen.add(name);
  }
  return [...seen];
}

/** Parse one CSV record into fields. Handles quotes so a name can contain a comma. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell.trim());
      cell = "";
      if (row.some((value) => value !== "")) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  row.push(cell.trim());
  if (row.some((value) => value !== "")) rows.push(row);
  return rows;
}

export function parseRosterCsv(csv: string): { rows: ImportRow[] } | { error: string } {
  const table = parseCsv(csv);
  if (table.length === 0) return { error: "The CSV is empty" };
  const header = table[0]!.map((name) => name.trim());
  const missing = IMPORT_COLUMNS.filter((column) => !header.includes(column));
  if (missing.length > 0) return { error: `Missing columns: ${missing.join(", ")}` };
  const index = new Map(header.map((name, i) => [name, i]));
  const rows: ImportRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const line = table[i]!;
    const at = i + 1;
    const cell = (name: string) => (line[index.get(name)!] ?? "").trim();
    const email = cell("email").toLowerCase();
    if (!EMAIL_RE.test(email)) return { error: `Row ${at}: a valid email is required` };
    const first = cell("first_name");
    const last = cell("last_name");
    if (!first || !last) return { error: `Row ${at}: first and last name are required` };
    const school = schoolOf(cell("school"));
    if (!school) return { error: `Row ${at}: school must be SON, PSOM, or other` };
    const position = positionOf(cell("position_type"));
    if (!position) return { error: `Row ${at}: position_type must be volunteer or paid` };
    const afterschool = flagOf(cell("works_in_partner_afterschool"));
    const international = flagOf(cell("is_international"));
    const sdp = flagOf(cell("in_sdp"));
    if (afterschool === null || international === null || sdp === null) {
      return { error: `Row ${at}: yes/no columns must be true or false` };
    }
    const pennkey = index.has("pennkey") ? cell("pennkey").toLowerCase() || null : null;
    if (pennkey && !/^[a-z0-9]+$/.test(pennkey)) {
      return { error: `Row ${at}: pennkey can only have letters and numbers` };
    }
    if (pennkey && rows.some((row) => row.pennkey === pennkey)) {
      return { error: `Row ${at}: pennkey ${pennkey} appears twice` };
    }
    rows.push({
      email,
      pennkey,
      first_name: first,
      last_name: last,
      school,
      position_type: position,
      works_in_partner_afterschool: afterschool,
      is_international: international,
      in_sdp: sdp,
      programs: listOf(cell("programs")),
      courses: listOf(cell("courses")),
    });
  }
  if (rows.length === 0) return { error: "The CSV has no students" };
  if (rows.length > 2000) return { error: "Import at most 2000 students at a time" };
  return { rows };
}
