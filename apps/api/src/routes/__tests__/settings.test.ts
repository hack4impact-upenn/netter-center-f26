import { describe, it, expect, mock } from "bun:test";
import { Hono } from "hono";
import { testDb } from "../../test/sqlite";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);
const sent: { text: string; replyTo?: string }[] = [];
mock.module("../../integrations/email", () => ({
  sendEmail: async (_to: string, content: { text: string; replyTo?: string }) => void sent.push(content),
  sendBatch: async () => {},
}));

const { default: settings } = await import("../settings");
const { deliver } = await import("../../lib/notify");
const app = new Hono().route("/api/settings", settings);

db.run("INSERT INTO users (id, email, password_hash, role) VALUES ('a', 'a@x.edu', '-', 'admin'), ('t', 't@x.edu', '-', 'ta')");
db.run("INSERT INTO sessions (token, user_id, expires_at) VALUES ('admin', 'a', '2099-01-01'), ('ta', 't', '2099-01-01')");

const save = (token: string, replyTo: string) =>
  app.request("/api/settings/contact", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ replyTo }),
  });

describe("reply-to address", () => {
  it("can only be changed by an admin, to a valid email", async () => {
    expect((await save("ta", "c@x.edu")).status).toBe(403);
    expect((await save("admin", "nope")).status).toBe(400);
  });

  it("is added to every email", async () => {
    expect((await save("admin", "compliance@x.edu")).status).toBe(200);
    await deliver("custom", [{ email: "s@x.edu" }], () => ({ subject: "s", text: "Hi", html: "<p>Hi</p>" }), null);
    expect(sent[0]!.replyTo).toBe("compliance@x.edu");
    expect(sent[0]!.text).toContain("Questions? Email compliance@x.edu");
  });
});
