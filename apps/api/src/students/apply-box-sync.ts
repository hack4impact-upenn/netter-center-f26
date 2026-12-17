import type { Overview } from "../integrations/box/overview";
import { escapeHtml } from "../integrations/email/templates";
import { query } from "../integrations/database";
import { deliver } from "../lib/notify";
import { planBoxSync, type FileLink, type SyncChange, type SyncStudent } from "./box-sync";
import { CLEARANCE_SHORT } from "./shape";
import { listSyncTargets, setBoxFileId, setClearanceStatus } from "./store";

const FILE_URL = "https://upenn.app.box.com/file/";

/** Tells every admin what just arrived for review. */
async function notifyAdmins(changes: SyncChange[], links: FileLink[], students: SyncStudent[]) {
  const admins = await query<{ email: string }>("SELECT email FROM users WHERE role = 'admin'");
  if (admins.length === 0) return;
  const lines = changes.map((change) => {
    const student = students.find((s) => s.id === change.studentId)!;
    const link = links.find((l) => l.studentId === change.studentId && l.code === change.code);
    return `${student.first_name} ${student.last_name}, ${CLEARANCE_SHORT[change.code]}: ${FILE_URL}${link!.fileId}`;
  });
  const text = `New documents are waiting for review:\n\n${lines.join("\n")}`;
  await deliver(
    "upload",
    admins.map(({ email }) => ({ email })),
    () => ({
      subject: `${changes.length} new document${changes.length === 1 ? "" : "s"} to review`,
      text,
      html: `<p style="white-space: pre-wrap;">${escapeHtml(text)}</p>`,
    }),
    null
  );
}

/** Moves newly uploaded documents into the review queue. */
export async function applyBoxSync(overview: Overview) {
  const students = await listSyncTargets();
  const plan = planBoxSync(students, overview.students);
  for (const link of plan.links) {
    await setBoxFileId(link.studentId, link.code, link.fileId);
  }
  for (const change of plan.changes) {
    await setClearanceStatus(
      change.studentId,
      change.code,
      "in_progress",
      `${change.file} found in Box, waiting for review`
    );
  }
  if (plan.changes.length > 0) {
    // The queue is already updated, so a failed email shouldn't fail the sync.
    await notifyAdmins(plan.changes, plan.links, students).catch((err) =>
      console.error("Upload notification failed:", err instanceof Error ? err.message : err)
    );
  }
  return {
    updated: plan.changes.length,
    unmatchedFolders: plan.unmatched,
    ambiguousFolders: plan.ambiguous,
    unreadableFolders: plan.failed,
  };
}
