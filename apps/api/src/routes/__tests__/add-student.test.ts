import { describe, it, expect, mock } from "bun:test";
import { Hono } from "hono";
import { testDb } from "../../test/sqlite";
import { parseRosterCsv } from "../../students/csv";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);

const { default: students } = await import("../students");
const app = new Hono().route("/api/students", students);

db.run("INSERT INTO users (id, email, password_hash, role) VALUES ('a', 'a@x.edu', '-', 'admin')");
db.run("INSERT INTO sessions (token, user_id, expires_at) VALUES ('admin', 'a', '2099-01-01')");

const add = (body: unknown) =>
  app.request("/api/students", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer admin" },
    body: JSON.stringify(body),
  });
const sam = { first_name: "Sam", last_name: 'Lee, "Jr"', email: "Sam@x.edu", school: "other", position_type: "volunteer" };

describe("adding one student", () => {
  it("adds them once", async () => {
    expect((await add(sam)).status).toBe(201);
    expect((await add(sam)).status).toBe(409);
    expect(db.query("SELECT last_name, email FROM students").all()).toEqual([
      { last_name: 'Lee, "Jr"', email: "sam@x.edu" },
    ]);
  });

  it("explains what is wrong", async () => {
    const res = await add({ ...sam, email: "nope" });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "a valid email is required" });
    expect("error" in parseRosterCsv("")).toBe(true);
  });
});
