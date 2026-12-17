import { Hono } from "hono";
import type { Context } from "hono";
import { query } from "../integrations/database";
import { requireAuth } from "../middleware/auth";
import { remindStudents } from "../students/remind";
import { studentsByIds } from "../students/store";
import type { AppEnv } from "../types";

// A TA's own classes: upload status only, never documents or Box links.
const classes = new Hono<AppEnv>();

classes.use("*", requireAuth);

async function studentsIn(courseId: string) {
  const rows = await query<{ student_id: string }>(
    "SELECT student_id FROM student_courses WHERE course_id = ?",
    [courseId]
  );
  return (await studentsByIds(rows.map((r) => r.student_id))).filter((s) => !s.archived);
}

const coursesOf = (c: Context<AppEnv>) =>
  query<{ id: string; name: string }>(
    "SELECT c.id, c.code AS name FROM user_courses uc JOIN courses c ON c.id = uc.course_id WHERE uc.user_id = ? ORDER BY c.code",
    [c.get("userId")]
  );

classes.get("/:courseId", async (c) => {
  const course = (await coursesOf(c)).find((row) => row.id === c.req.param("courseId"));
  if (!course) return c.json({ error: "Class not found" }, 404);
  const students = (await studentsIn(course.id))
    .sort((a, b) => a.last_name.localeCompare(b.last_name))
    .map((s) => ({
      id: s.id,
      email: s.email,
      first_name: s.first_name,
      last_name: s.last_name,
      compliant: s.compliant,
      last_reminded: s.last_reminded,
      clearances: Object.fromEntries(
        Object.entries(s.clearances).map(([code, { status, required }]) => [code, { status, required }])
      ),
    }));
  return c.json({ course, students });
});

classes.post("/:courseId/remind", async (c) => {
  const course = (await coursesOf(c)).find((row) => row.id === c.req.param("courseId"));
  if (!course) return c.json({ error: "Class not found" }, 404);
  const students = await studentsIn(course.id);
  try {
    const sent = await remindStudents(
      students.map((s) => s.id),
      c.get("userId")
    );
    return c.json({ sent });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Email failed to send: ${message}` }, 502);
  }
});

export default classes;
