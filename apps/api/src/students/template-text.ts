import { escapeHtml, type EmailContent } from "../integrations/email/templates";

export const TEMPLATE_VARIABLES = [
  "first_name",
  "missing_list",
  "upload_link",
  "reason",
  "document",
] as const;

export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

export type EmailTemplate = {
  key: string;
  name: string;
  subject: string;
  body: string;
  updated_at?: string;
};

export const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    key: "reminder",
    name: "Reminder",
    subject: "Clearances still needed",
    body: "Hi {first_name},\n\nYou still need to submit:\n\n{missing_list}\n\nUpload them here: {upload_link}",
  },
  {
    key: "resubmit",
    name: "Resubmit",
    subject: "Please resubmit your {document}",
    body: "Hi {first_name},\n\nYour {document} needs a new copy.\n\n{reason}\n\nUpload it here: {upload_link}",
  },
  {
    key: "compliant",
    name: "All cleared",
    subject: "Your clearances are complete",
    body: "Hi {first_name},\n\nAll of your required clearances have been approved. No further action is needed.",
  },
];

export function unknownVariables(...parts: string[]): string[] {
  const found = parts.join("\n").match(/\{[a-z_]+\}/g) ?? [];
  const allowed = new Set<string>(TEMPLATE_VARIABLES);
  return [...new Set(found.filter((token) => !allowed.has(token.slice(1, -1))))];
}

export function fillTemplate(text: string, vars: Partial<Record<TemplateVariable, string>>): string {
  return TEMPLATE_VARIABLES.reduce(
    (out, key) => out.replaceAll(`{${key}}`, vars[key] ?? ""),
    text
  );
}

export function templateEmail(
  template: Pick<EmailTemplate, "subject" | "body">,
  vars: Partial<Record<TemplateVariable, string>>
): EmailContent {
  const subject = fillTemplate(template.subject, vars);
  const text = fillTemplate(template.body, vars);
  const html = `
    <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 20px; color: #222;">
      <p style="white-space: pre-wrap;">${escapeHtml(text)}</p>
      <p style="color: #888; font-size: 13px; margin-top: 24px;">Netter Center</p>
    </div>
  `;
  return { subject, html, text };
}
