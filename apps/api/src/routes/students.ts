import { Hono } from "hono";
import type { Context } from "hono";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { IMPORT_COLUMNS, parseRosterCsv } from "../students/csv";
import { validateClearanceChange } from "../students/clearance-status";
import { emailStudent } from "../students/notices";
import { CLEARANCE_SHORT } from "../students/shape";
import {
  getStudent,
  importStudents,
  listStudents,
  patchStudent,
  setClearanceStatus,
  validatePatch,
} from "../students/store";
import type { AppEnv } from "../types";

const students = new Hono<AppEnv>();

students.use("*", requireAuth, requireAdmin);

async function readBody(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

students.get("/", async (c) => {
  return c.json({ students: await listStudents() });
});

students.post("/import", async (c) => {
  const body = await readBody(c);
  if (typeof body.csv !== "string") return c.json({ error: "csv is required" }, 400);
  const parsed = parseRosterCsv(body.csv);
  if ("error" in parsed) return c.json({ error: parsed.error }, 400);
  const result = await importStudents(parsed.rows);
  return c.json(result);
});

// Add one student by hand, with the same checks as a CSV row.
students.post("/", async (c) => {
  const body = await readBody(c);
  const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const parsed = parseRosterCsv(
    `${IMPORT_COLUMNS.join(",")},pennkey\n${[...IMPORT_COLUMNS, "pennkey"].map((k) => quote(body[k])).join(",")}`
  );
  if ("error" in parsed) return c.json({ error: parsed.error.replace(/^Row 2: /, "") }, 400);
  const email = parsed.rows[0]!.email;
  // Importing would overwrite an existing student, so adding refuses instead.
  if ((await listStudents()).some((s) => s.email.toLowerCase() === email)) {
    return c.json({ error: "A student with that email is already on the roster" }, 409);
  }
  await importStudents(parsed.rows);
  return c.json({ added: 1 }, 201);
});

students.get("/:id", async (c) => {
  const student = await getStudent(c.req.param("id"));
  if (!student) return c.json({ error: "Student not found" }, 404);
  return c.json({ student });
});

students.patch("/:id", async (c) => {
  const parsed = validatePatch(await readBody(c));
  if ("error" in parsed) return c.json({ error: parsed.error }, 400);
  const updated = await patchStudent(c.req.param("id"), parsed.changes);
  if (!updated) return c.json({ error: "Student not found" }, 404);
  const student = await getStudent(c.req.param("id"));
  return c.json({ student });
});

// Approve, reject, or otherwise set one clearance. Used by the Review queue.
// A rejection with a reason emails the student; so does becoming fully compliant.
students.patch("/:id/clearances/:code", async (c) => {
  const body = await readBody(c);
  const parsed = validateClearanceChange(c.req.param("code"), body.status);
  if ("error" in parsed) return c.json({ error: parsed.error }, 400);
  const reason =
    parsed.status === "not_started" && typeof body.reason === "string"
      ? body.reason.trim()
      : "";

  const before = await getStudent(c.req.param("id"));
  if (!before) return c.json({ error: "Student or clearance not found" }, 404);
  const found = await setClearanceStatus(
    before.id,
    parsed.code,
    parsed.status,
    undefined,
    reason || undefined
  );
  if (!found) return c.json({ error: "Student or clearance not found" }, 404);
  const student = (await getStudent(before.id))!;

  // The decision is saved even if the email fails, so report that separately.
  let emailError: string | null = null;
  try {
    if (reason) {
      await emailStudent(
        student,
        "resubmit",
        { reason, document: CLEARANCE_SHORT[parsed.code] },
        c.get("userId")
      );
    } else if (!before.compliant && student.compliant) {
      await emailStudent(student, "compliant", {}, c.get("userId"));
    }
  } catch (err) {
    emailError = err instanceof Error ? err.message : String(err);
  }
  return c.json({ student, emailError });
});

export default students;
