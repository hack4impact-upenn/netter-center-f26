import { deliver } from "../lib/notify";
import type { StudentRow } from "./shape";
import { getTemplate } from "./store";
import { templateEmail, type TemplateVariable } from "./template-text";

/** Emails one student using a saved template. */
export async function emailStudent(
  student: StudentRow,
  key: "resubmit" | "compliant",
  vars: Partial<Record<TemplateVariable, string>>,
  sentBy: string
): Promise<void> {
  const template = await getTemplate(key);
  if (!template) throw new Error(`The ${key} template is missing`);
  await deliver(
    key,
    [{ email: student.email, name: student.first_name }],
    () =>
      templateEmail(template, {
        first_name: student.first_name,
        upload_link: student.box_folder_url || "(your Box upload folder)",
        ...vars,
      }),
    sentBy
  );
}
