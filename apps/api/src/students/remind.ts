import { deliver, type Recipient } from "../lib/notify";
import { missingOf } from "./shape";
import { getTemplate, listStudents, recordReminders, studentsByIds } from "./store";
import { templateEmail } from "./template-text";

/** Everyone on the current roster, or only those still missing a required document. */
export async function studentRecipients(onlyMissing: boolean): Promise<Recipient[]> {
  const students = await listStudents();
  return students
    .filter((s) => !s.archived && (!onlyMissing || missingOf(s).length > 0))
    .map((s) => ({ email: s.email, name: s.first_name }));
}

/** Ids of everyone on the current roster. remindStudents skips those with nothing missing. */
export async function studentRecipientIds(): Promise<string[]> {
  return (await listStudents()).filter((s) => !s.archived).map((s) => s.id);
}

export async function remindStudents(ids: string[], sentBy: string | null): Promise<number> {
  const unique = [...new Set(ids)];
  const students = await studentsByIds(unique);
  const targets = students.filter((student) => missingOf(student).length > 0);
  if (targets.length === 0) return 0;

  const template = await getTemplate("reminder");
  if (!template) throw new Error("The reminder template is missing");

  await deliver(
    "student_reminder",
    targets.map((student) => ({ email: student.email, name: student.first_name })),
    (recipient) => {
      const student = targets.find((row) => row.email === recipient.email) ?? targets[0]!;
      const missing = missingOf(student);
      return templateEmail(template, {
        first_name: student.first_name,
        missing_list: missing.map((item) => `• ${item.short}`).join("\n"),
        upload_link: student.box_folder_url || "(your Box upload folder)",
      });
    },
    sentBy
  );
  await recordReminders(targets.map((student) => student.id));
  return targets.length;
}
