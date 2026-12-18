import { describe, expect, it } from "bun:test";
import { folderKey, planBoxSync, type SyncStudent } from "../box-sync";

const grace = (status: string, updatedAt = "2026-12-01 12:00:00"): SyncStudent => ({
  id: "s1",
  first_name: "Grace",
  last_name: "Zhao",
  clearances: { PA_CHILD_ABUSE: { status, updatedAt } },
});
const pca = (modifiedAt: string | null) => [
  {
    folderName: "ZHAO_GRACE",
    files: [{ id: "900", name: "PCA.pdf", createdAt: null, modifiedAt }],
  },
];

describe("folderKey", () => {
  it("matches the LASTNAME_FIRSTNAME folder format", () => {
    expect(folderKey("Zhao", "Grace")).toBe("ZHAO_GRACE");
    expect(folderKey(" De  La Cruz ", "Maria")).toBe("DE LA CRUZ_MARIA");
  });
});

describe("planBoxSync", () => {
  it("opens a never-touched clearance for any matching file", () => {
    const plan = planBoxSync([grace("not_issued")], pca("2020-01-01T00:00:00Z"));
    expect(plan.changes).toEqual([
      { studentId: "s1", code: "PA_CHILD_ABUSE", file: "PCA.pdf" },
    ]);
  });

  it("does not reopen a rejected clearance for the old file", () => {
    const plan = planBoxSync([grace("not_started")], pca("2026-11-30T00:00:00Z"));
    expect(plan.changes).toEqual([]);
  });

  it("reopens a rejected clearance once a newer file arrives", () => {
    const plan = planBoxSync([grace("not_started")], pca("2026-12-02T00:00:00Z"));
    expect(plan.changes).toHaveLength(1);
  });

  it("records the Box file for a matching document whatever its status", () => {
    for (const status of ["not_issued", "in_progress", "complete"]) {
      expect(planBoxSync([grace(status)], pca("2020-01-01T00:00:00Z")).links).toEqual([
        { studentId: "s1", code: "PA_CHILD_ABUSE", fileId: "900" },
      ]);
    }
  });

  it("leaves in-progress and approved clearances alone", () => {
    for (const status of ["in_progress", "complete", "affidavit"]) {
      expect(planBoxSync([grace(status)], pca("2030-01-01T00:00:00Z")).changes).toEqual(
        []
      );
    }
  });

  it("ignores files that are not documents, and wrong-case names", () => {
    const folders = [
      {
        folderName: "ZHAO_GRACE",
        files: [
          { id: "1", name: "notes.pdf", createdAt: null, modifiedAt: null },
          { id: "2", name: "pca.pdf", createdAt: null, modifiedAt: null },
        ],
      },
    ];
    expect(planBoxSync([grace("not_issued")], folders).changes).toEqual([]);
  });

  it("reports folders that match nobody, two students, or could not be read", () => {
    const twin: SyncStudent = { ...grace("not_issued"), id: "s2" };
    const plan = planBoxSync(
      [grace("not_issued"), twin],
      [
        { folderName: "ZHAO_GRACE", files: [] },
        { folderName: "NOBODY_HERE", files: [] },
        { folderName: "BROKEN_FOLDER", error: "Could not read this folder" },
      ]
    );
    expect(plan.ambiguous).toEqual(["ZHAO_GRACE"]);
    expect(plan.unmatched).toEqual(["NOBODY_HERE"]);
    expect(plan.failed).toEqual(["BROKEN_FOLDER"]);
    expect(plan.changes).toEqual([]);
  });

  it("uses the PennKey in a folder name to tell namesakes apart", () => {
    const first = { ...grace("not_issued"), pennkey: "gzhao" };
    const second = { ...grace("not_issued"), id: "s2", pennkey: "gz2" };
    const plan = planBoxSync(
      [first, second],
      [{ ...pca(null)[0]!, folderName: "ZHAO_GRACE_gz2" }]
    );
    expect(plan.changes.map((c) => c.studentId)).toEqual(["s2"]);
    expect(plan.ambiguous).toEqual([]);
  });
});
