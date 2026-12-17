import { describe, it, expect, mock } from "bun:test";

const ids = Array.from({ length: 250 }, (_, i) => `s${i}`);
const mockQuery = mock((sql: string, _params?: unknown[]) =>
  Promise.resolve(
    sql.includes("FROM students ORDER BY")
      ? ids.map((id) => ({ id, school: "other", position_type: "volunteer" }))
      : []
  )
);

mock.module("../../integrations/database", () => ({
  query: mockQuery,
  execute: mock(() => Promise.resolve()),
}));

const { listStudents } = await import("../store");

describe("listStudents", () => {
  it("stays within D1's limit of 100 parameters per query", async () => {
    expect(await listStudents()).toHaveLength(250);
    const sizes = mockQuery.mock.calls.map(([, params]) => params?.length ?? 0);
    expect(Math.max(...sizes)).toBe(100);
    // Four lookups, each in three batches.
    expect(sizes.filter((n) => n > 0)).toHaveLength(12);
  });
});
