import { describe, it, expect, mock } from "bun:test";
import { Hono } from "hono";
import { testDb } from "../../test/sqlite";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);
const sent: string[] = [];
mock.module("../../integrations/email", () => ({
  sendEmail: async (to: string) => void sent.push(to),
  sendBatch: async (emails: { to: string }[]) => void sent.push(...emails.map((e) => e.to)),
}));

const { default: classes } = await import("../class");
const app = new Hono().route("/api/class", classes);

db.run("INSERT INTO users (id, email, password_hash, role) VALUES ('ta', 'ta@x.edu', '-', 'ta')");
db.run("INSERT INTO sessions (token, user_id, expires_at) VALUES ('ta-token', 'ta', '2099-01-01')");
db.run("INSERT INTO courses (id, code) VALUES ('mine', 'A'), ('other', 'B')");
db.run("INSERT INTO user_courses VALUES ('ta', 'mine')");
for (const [id, course] of [["s1", "mine"], ["s2", "other"]]) {
  db.run("INSERT INTO students (id, email, first_name, last_name, box_folder_url) VALUES (?, ?, 'F', 'L', 'https://box/x')", [id!, `${id}@x.edu`]);
  db.run("INSERT INTO student_courses VALUES (?, ?)", [id!, course!]);
}

const call = (path: string, method = "GET") =>
  app.request(`/api/class${path}`, { method, headers: { Authorization: "Bearer ta-token" } });

describe("TA class view", () => {
  it("shows only the TA's students, without Box links", async () => {
    const res = await call("/mine");
    const text = await res.text();
    expect(JSON.parse(text).students.map((s: { id: string }) => s.id)).toEqual(["s1"]);
    expect(text).not.toContain("box");
  });

  it("hides other classes", async () => {
    expect((await call("/other")).status).toBe(404);
    expect((await call("/other/remind", "POST")).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it("reminds only that class and records it", async () => {
    expect(await (await call("/mine/remind", "POST")).json()).toEqual({ sent: 1 });
    expect(sent).toEqual(["s1@x.edu"]);
    const after = (await (await call("/mine")).json()) as { students: { last_reminded: string }[] };
    expect(after.students[0]!.last_reminded).toBeTruthy();
  });
});
