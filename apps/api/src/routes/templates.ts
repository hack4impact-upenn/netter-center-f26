import { Hono } from "hono";
import type { Context } from "hono";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { getTemplate, listTemplates, saveTemplate } from "../students/store";
import { unknownVariables } from "../students/template-text";
import type { AppEnv } from "../types";

const templates = new Hono<AppEnv>();

templates.use("*", requireAuth, requireAdmin);

async function readBody(c: Context<AppEnv>): Promise<Record<string, unknown>> {
  try {
    const body = await c.req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

templates.get("/", async (c) => {
  return c.json({ templates: await listTemplates() });
});

templates.get("/:key", async (c) => {
  const template = await getTemplate(c.req.param("key"));
  if (!template) return c.json({ error: "Template not found" }, 404);
  return c.json({ template });
});

templates.put("/:key", async (c) => {
  const body = await readBody(c);
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const text = typeof body.body === "string" ? body.body.trim() : "";
  if (!subject || !text) return c.json({ error: "Subject and body are required" }, 400);
  const unknown = unknownVariables(subject, text);
  if (unknown.length > 0) {
    return c.json({ error: `Unknown variable: ${unknown.join(", ")}` }, 400);
  }
  const template = await saveTemplate(c.req.param("key"), subject, text);
  if (!template) return c.json({ error: "Template not found" }, 404);
  return c.json({ template });
});

export default templates;
