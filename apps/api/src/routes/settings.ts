import { Hono } from "hono";
import { FREQUENCY_DAYS, reminderSettings, sendBlast } from "../jobs/blast";
import { isEmail } from "../lib/notify";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { replyToAddress, setSetting } from "../settings/store";
import type { AppEnv } from "../types";

const settings = new Hono<AppEnv>();

settings.use("*", requireAuth);

// TAs see this too, so they know where to send questions.
settings.get("/contact", async (c) => c.json({ replyTo: await replyToAddress() }));

settings.put("/contact", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { replyTo?: unknown };
  const replyTo = typeof body.replyTo === "string" ? body.replyTo.trim() : null;
  if (replyTo === null || (replyTo && !isEmail(replyTo))) {
    return c.json({ error: "Enter a valid email, or leave it empty" }, 400);
  }
  await setSetting("reply_to", replyTo);
  return c.json({ replyTo });
});

settings.get("/reminders", requireAdmin, async (c) => c.json(await reminderSettings()));

settings.put("/reminders", requireAdmin, async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { enabled?: unknown; frequency?: unknown };
  if (typeof body.enabled !== "boolean") return c.json({ error: "enabled must be true or false" }, 400);
  if (typeof body.frequency !== "string" || !(body.frequency in FREQUENCY_DAYS)) {
    return c.json({ error: "frequency must be daily, weekly, or biweekly" }, 400);
  }
  await setSetting("reminders_enabled", String(body.enabled));
  await setSetting("reminders_frequency", body.frequency);
  return c.json(await reminderSettings());
});

settings.post("/reminders/send", requireAdmin, async (c) => {
  try {
    return c.json({ sent: await sendBlast(c.get("userId")) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Email failed to send: ${message}` }, 502);
  }
});

export default settings;
