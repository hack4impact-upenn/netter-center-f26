import { Hono } from "hono";
import type { Context } from "hono";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { parseRosterCsv } from "../students/csv";
import { getStudent, importStudents, listStudents, patchStudent, validatePatch } from "../students/store";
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

export default students;
