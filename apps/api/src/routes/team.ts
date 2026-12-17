import { Hono } from "hono";
import { execute, query } from "../integrations/database";
import { escapeHtml } from "../integrations/email/templates";
import { deliver, isEmail } from "../lib/notify";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { createAccount, createInviteLink } from "../team/invites";
import type { AppEnv } from "../types";

const team = new Hono<AppEnv>();

team.use("*", requireAuth, requireAdmin);

team.get("/", async (c) => {
  const users = await query<{ id: string; email: string; name: string | null; role: string }>(
    "SELECT id, email, name, role FROM users ORDER BY role, email"
  );
  const links = await query<{ user_id: string; id: string; name: string }>(
    "SELECT uc.user_id, c.id, c.code AS name FROM user_courses uc JOIN courses c ON c.id = uc.course_id ORDER BY c.code"
  );
  const courses = await query<{ id: string; name: string }>(
    "SELECT id, code AS name FROM courses ORDER BY code"
  );
  return c.json({
    courses,
    members: users.map((user) => ({
      ...user,
      courses: links.filter((l) => l.user_id === user.id).map(({ id, name }) => ({ id, name })),
    })),
  });
});

// Invite a TA, or send an existing TA a new link and replace their classes.
team.post("/invite", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const { email, name, courseIds } = body as Record<string, unknown>;
  if (!isEmail(email)) return c.json({ error: "A valid email is required" }, 400);
  if (!Array.isArray(courseIds) || courseIds.length === 0 || courseIds.some((id) => typeof id !== "string")) {
    return c.json({ error: "Choose at least one class" }, 400);
  }
  const address = email.trim().toLowerCase();
  const displayName = typeof name === "string" && name.trim() ? name.trim() : null;

  const known = await query<{ id: string }>("SELECT id FROM courses");
  if (courseIds.some((id) => !known.some((course) => course.id === id))) {
    return c.json({ error: "Unknown class" }, 400);
  }

  const [existing] = await query<{ id: string; role: string }>(
    "SELECT id, role FROM users WHERE lower(email) = ?",
    [address]
  );
  if (existing?.role === "admin") return c.json({ error: "That account is an admin" }, 409);
  const userId = existing?.id ?? (await createAccount(address, displayName, "ta"));

  await execute("DELETE FROM user_courses WHERE user_id = ?", [userId]);
  for (const courseId of new Set(courseIds as string[])) {
    await execute("INSERT INTO user_courses (user_id, course_id) VALUES (?, ?)", [userId, courseId]);
  }

  const link = await createInviteLink(userId);
  const text = `Hi${displayName ? ` ${displayName}` : ""},\n\nYou've been added to the Netter Center Clearance Tracker. Set your password here (the link works once, for 7 days):\n\n${link}`;
  try {
    await deliver(
      "invite",
      [{ email: address }],
      () => ({
        subject: "Your Clearance Tracker account",
        text,
        html: `<p style="white-space: pre-wrap;">${escapeHtml(text)}</p>`,
      }),
      c.get("userId")
    );
  } catch {
    // The account exists either way, so hand the admin the link to pass on.
    return c.json({ emailed: false, link }, 201);
  }
  return c.json({ emailed: true }, 201);
});

team.delete("/:id", async (c) => {
  const [removed] = await query<{ id: string }>(
    "DELETE FROM users WHERE id = ? AND role = 'ta' RETURNING id",
    [c.req.param("id")]
  );
  if (!removed) return c.json({ error: "TA not found" }, 404);
  return c.json({ removed: true });
});

export default team;
