import { describe, it, expect, mock } from "bun:test";
import { Hono } from "hono";
import { testDb } from "../../test/sqlite";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);
const sent: { subject: string; text: string }[] = [];
mock.module("../../integrations/email", () => ({
  sendEmail: async (_to: string, content: { subject: string; text: string }) => void sent.push(content),
  sendBatch: async () => {},
}));

const { default: students } = await import("../students");
const app = new Hono().route("/api/students", students);

db.run("INSERT INTO users (id, email, password_hash, role) VALUES ('a', 'a@x.edu', '-', 'admin')");
db.run("INSERT INTO sessions (token, user_id, expires_at) VALUES ('admin', 'a', '2099-01-01')");
db.run("INSERT INTO students (id, email, first_name, last_name) VALUES ('s', 's@x.edu', 'Sam', 'Lee')");
db.run("INSERT INTO student_clearances (student_id, clearance_type_id, status) SELECT 's', id, 'in_progress' FROM clearance_types");

const decide = (code: string, body: unknown) =>
  app.request(`/api/students/s/clearances/${code}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: "Bearer admin" },
    body: JSON.stringify(body),
  });
const reasonOf = () =>
  (db.query("SELECT rejection_reason FROM student_clearances WHERE clearance_type_id = 2").get() as {
    rejection_reason: string | null;
  }).rejection_reason;

describe("review decisions", () => {
  it("saves the rejection reason and emails it", async () => {
    await decide("PATCH", { status: "not_started", reason: "Expired" });
    expect(reasonOf()).toBe("Expired");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toContain("PATCH");
    expect(sent[0]!.text).toContain("Expired");
  });

  it("confirms once, when the last required document is approved", async () => {
    sent.length = 0;
    await decide("PATCH", { status: "complete" });
    expect(reasonOf()).toBeNull();
    await decide("PA_CHILD_ABUSE", { status: "complete" });
    expect(sent).toHaveLength(0);
    await decide("FBI_OR_AFFIDAVIT", { status: "complete" });
    expect(sent.map((e) => e.subject)).toEqual(["Your clearances are complete"]);
    await decide("FBI_OR_AFFIDAVIT", { status: "complete" });
    expect(sent).toHaveLength(1);
  });
});
