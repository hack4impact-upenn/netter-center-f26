import { describe, it, expect, mock } from "bun:test";
import { Hono } from "hono";
import { testDb } from "../../test/sqlite";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);
const sent: { to: string; text: string }[] = [];
mock.module("../../integrations/email", () => ({
  sendEmail: async (to: string, content: { text: string }) => void sent.push({ to, text: content.text }),
  sendBatch: async () => {},
}));

const { default: team } = await import("../team");
const { default: auth } = await import("../auth");
const app = new Hono().route("/api/team", team).route("/api/auth", auth);

db.run("INSERT INTO users (id, email, password_hash, role) VALUES ('admin', 'a@x.edu', '-', 'admin')");
db.run("INSERT INTO sessions (token, user_id, expires_at) VALUES ('admin-token', 'admin', '2099-01-01')");
db.run("INSERT INTO courses (id, code) VALUES ('c1', 'NURS 3130')");

const send = (path: string, body: unknown, token?: string) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });

describe("TA invites", () => {
  it("needs an admin", async () => {
    expect((await send("/api/team/invite", { email: "t@x.edu", courseIds: ["c1"] })).status).toBe(401);
  });

  it("rejects a missing or unknown class", async () => {
    for (const courseIds of [[], ["nope"]]) {
      const res = await send("/api/team/invite", { email: "t@x.edu", courseIds }, "admin-token");
      expect(res.status).toBe(400);
    }
  });

  it("invites a TA who can set a password once and sign in", async () => {
    const res = await send("/api/team/invite", { email: "T@x.edu", courseIds: ["c1"] }, "admin-token");
    expect(res.status).toBe(201);
    const token = sent[0]!.text.match(/token=([0-9a-f]+)/)![1]!;

    const accept = () => send("/api/auth/accept-invite", { token, password: "password123" });
    expect((await accept()).status).toBe(200);
    expect((await accept()).status).toBe(400);

    const login = await send("/api/auth/login", { email: "t@x.edu", password: "password123" });
    const session = (await login.json()) as { token: string; role: string };
    expect(session.role).toBe("ta");
    const me = await app.request("/api/auth/me", { headers: { Authorization: `Bearer ${session.token}` } });
    expect(((await me.json()) as { user: { courses: unknown } }).user.courses).toEqual([
      { id: "c1", name: "NURS 3130" },
    ]);
    // A TA can't invite others.
    expect((await send("/api/team/invite", { email: "z@x.edu", courseIds: ["c1"] }, session.token)).status).toBe(403);
  });
});
