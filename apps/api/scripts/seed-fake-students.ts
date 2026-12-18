/**
 * Fake students for testing the Roster, Students and clearance views.
 *
 * Usage (from apps/api):
 *   bun scripts/seed-fake-students.ts                      add/refresh 50 fake students
 *   bun scripts/seed-fake-students.ts --email-base you@x.com   use you+ava.alder@x.com so emails reach you
 *   bun scripts/seed-fake-students.ts --remove             delete exactly these students
 *   bun scripts/seed-fake-students.ts --box-csv > roster.csv   First,Last CSV for the Box folder importer
 *
 * Names match the Box test folders (ALDER_AVA, BIRCH_LIAM, ...). Statuses are
 * deterministic, so reruns give the same data. Default emails use the reserved
 * .test domain, so reminders to them go nowhere.
 */
import { execute, query } from "../src/integrations/database";
import type { ImportRow } from "../src/students/csv";
import { importStudents } from "../src/students/store";

const FIRST =
  "Ava Liam Noah Emma Mia Ethan Zoe Lucas Ivy Owen Nora Leo Ruby Finn Cleo Jude Maya Theo Lena Omar Sana Raj Yuki Ines Tomas Priya Kofi Elena Marco Hana Dev Lila Amir Rosa Jonas Mei Ezra Nia Caleb Sofia Idris Wren Aria Felix Dara Kai Luz Nico Esme Pia Gus Tess Abel".split(
    " "
  );
const LAST =
  "Alder Birch Cedar Dune Elm Fern Glade Heath Iris Juniper Knoll Larch Moss Nettle Oak Pine Quill Reed Sage Thorn Umber Vale Willow Yarrow Zephyr Ash Brook Clover Dell Ember Flint Grove Hazel Isle Jasper Kestrel Lark Maple Nook Orchard Poplar Quarry Rowan Spruce Tarn Upland Vine Wilder Xanthe Yew Zinnia Bay Crest".split(
    " "
  );
const COURSES = [
  "NPLD 5980",
  "MGMT 3530",
  "NRSC 4660",
  "LALS 3020",
  "EAS 2020",
  "NURS 3130",
  "PSYC 4460",
  "CSSP",
];
const PROGRAMS = [
  "Pipeline",
  "Crochet",
  "HAIP",
  "PEACH",
  "English Together Project",
  "MAS",
  "Beekeeping",
  "PRI",
  "YQ",
];

const args = process.argv.slice(2);
const baseIndex = args.indexOf("--email-base");
const emailBase = baseIndex >= 0 ? args[baseIndex + 1] : undefined;
if (baseIndex >= 0 && !emailBase?.includes("@")) {
  console.error("--email-base needs an address like you@example.com");
  process.exit(1);
}

function emailFor(i: number) {
  const tag = `${FIRST[i]}.${LAST[i]}`.toLowerCase();
  if (!emailBase) return `${tag}@example.test`;
  const [local, domain] = emailBase.split("@");
  return `${local}+${tag}@${domain}`.toLowerCase();
}

const COUNT = 50;
const rows: ImportRow[] = FIRST.slice(0, COUNT).map((first, i) => ({
  email: emailFor(i),
  first_name: first,
  last_name: LAST[i]!,
  school: i % 5 === 0 ? "SON" : i % 7 === 0 ? "PSOM" : "other",
  position_type: i % 9 === 0 ? "paid" : "volunteer",
  works_in_partner_afterschool: i % 3 === 0,
  is_international: i % 8 === 0,
  in_sdp: i % 4 === 0,
  programs: [
    ...new Set([
      PROGRAMS[i % PROGRAMS.length]!,
      ...(i % 4 === 1 ? [PROGRAMS[(i + 3) % PROGRAMS.length]!] : []),
    ]),
  ],
  courses: [
    ...new Set([
      COURSES[i % COURSES.length]!,
      ...(i % 6 === 0 ? [COURSES[(i + 2) % COURSES.length]!] : []),
    ]),
  ],
}));

if (args.includes("--box-csv")) {
  console.log("First Name,Last Name");
  for (const r of rows) console.log(`${r.first_name},${r.last_name}`);
  process.exit(0);
}

if (args.includes("--remove")) {
  for (const r of rows) await execute("DELETE FROM students WHERE email = ?", [r.email]);
  console.log(`Removed the ${rows.length} fake students (and their statuses).`);
  process.exit(0);
}

const [types] = await query<{ n: number }>("SELECT COUNT(*) AS n FROM clearance_types");
if (!types || types.n < 6) {
  console.error("Clearance types are missing. Run `bun run seed` first.");
  process.exit(1);
}

const { added, updated } = await importStudents(rows);

// Spread of statuses: mostly complete, some in progress, some not started.
// The affidavit status is only valid for clearance type 3.
const STATUSES = [
  "complete",
  "complete",
  "complete",
  "complete",
  "in_progress",
  "in_progress",
  "not_started",
  "not_started",
  "not_issued",
  "not_issued",
];
for (const [i, r] of rows.entries()) {
  const [student] = await query<{ id: string }>(
    "SELECT id FROM students WHERE email = ?",
    [r.email]
  );
  if (!student) continue;
  for (let type = 1; type <= 6; type++) {
    const pick = (i * 7 + type * 13) % 10;
    const status = type === 3 && pick === 9 ? "affidavit" : STATUSES[pick]!;
    await execute(
      "UPDATE student_clearances SET status = ?, status_updated_at = CURRENT_TIMESTAMP WHERE student_id = ? AND clearance_type_id = ?",
      [status, student.id, type]
    );
  }
}
console.log(`Done: ${added} added, ${updated} refreshed, with fake clearance statuses.`);
