import { describe, it, expect, mock } from "bun:test";
import { testDb } from "../../test/sqlite";

const { db, module } = testDb();
mock.module("../../integrations/database", () => module);
const sent: string[] = [];
mock.module("../../integrations/email", () => ({
  sendEmail: async (to: string) => void sent.push(to),
  sendBatch: async (emails: { to: string }[]) => void sent.push(...emails.map((e) => e.to)),
}));

const { processAutoReminders, reminderSettings } = await import("../blast");
const { setSetting } = await import("../../settings/store");

db.run("INSERT INTO students (id, email, first_name, last_name) VALUES ('s', 's@x.edu', 'Sam', 'Lee')");
db.run("INSERT INTO students (id, email, first_name, last_name, archived) VALUES ('old', 'old@x.edu', 'O', 'P', 1)");

const day = (n: number) => new Date(Date.UTC(2026, 0, n));

describe("automatic reminders", () => {
  it("sends nothing until an admin turns them on", async () => {
    expect(await processAutoReminders(day(1))).toBe(0);
    expect(sent).toEqual([]);
  });

  it("sends once per period, to current students", async () => {
    await setSetting("reminders_enabled", "true");
    expect(await processAutoReminders(day(1))).toBe(1);
    expect(await processAutoReminders(day(7))).toBe(0);
    expect(await processAutoReminders(day(8))).toBe(1);
    expect(sent).toEqual(["s@x.edu", "s@x.edu"]);
    expect((await reminderSettings()).lastSentTo).toBe(1);
  });
});
