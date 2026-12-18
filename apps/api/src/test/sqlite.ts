import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";

/** An in-memory copy of the real schema, with the same query/execute shape as D1. */
export function testDb() {
  const db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  ["PA_CHILD_ABUSE", "PATCH", "FBI_OR_AFFIDAVIT", "MANDATED_REPORTER", "SDP_CODE_OF_CONDUCT", "INTL_AFFIDAVIT"]
    .forEach((code, i) =>
      db.run("INSERT INTO clearance_types (id, code, name, sort_order) VALUES (?, ?, ?, ?)", [i + 1, code, code, i + 1])
    );
  return {
    db,
    module: {
      query: async (sql: string, params: unknown[] = []) => db.query(sql).all(...(params as never[])),
      execute: async (sql: string, params: unknown[] = []) => void db.query(sql).run(...(params as never[])),
    },
  };
}
