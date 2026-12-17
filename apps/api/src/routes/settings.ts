import { Hono } from "hono";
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

export default settings;
