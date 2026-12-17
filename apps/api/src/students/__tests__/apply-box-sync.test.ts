import { describe, it, expect, mock } from "bun:test";
import { testDb } from "../../test/sqlite";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);
const sent: { to: string; text: string }[] = [];
mock.module("../../integrations/email", () => ({
  sendEmail: async (to: string, content: { text: string }) => void sent.push({ to, text: content.text }),
  sendBatch: async () => {},
}));

const { applyBoxSync } = await import("../apply-box-sync");

db.run("INSERT INTO users (email, password_hash, role) VALUES ('a@x.edu', '-', 'admin'), ('t@x.edu', '-', 'ta')");
db.run("INSERT INTO students (id, email, first_name, last_name) VALUES ('s', 's@x.edu', 'Sam', 'Lee')");
db.run("INSERT INTO student_clearances (student_id, clearance_type_id, status) VALUES ('s', 2, 'not_issued')");

const overview = {
  folderId: "1",
  folderName: "Clearances",
  students: [
    { folderId: "2", folderName: "LEE_SAM", files: [{ id: "900", name: "PATCH.pdf", createdAt: null, modifiedAt: null }] },
  ],
};

describe("applyBoxSync", () => {
  it("emails admins a Box link for a new upload, only once", async () => {
    expect((await applyBoxSync(overview)).updated).toBe(1);
    expect((await applyBoxSync(overview)).updated).toBe(0);
    expect(sent.map((e) => e.to)).toEqual(["a@x.edu"]);
    expect(sent[0]!.text).toContain("Sam Lee, PATCH: https://upenn.app.box.com/file/900");
  });
});
