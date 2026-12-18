import { execute, query } from "../integrations/database";

export async function getSetting(key: string): Promise<string | null> {
  const [row] = await query<{ value: string }>("SELECT value FROM app_settings WHERE key = ?", [key]);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await execute(
    "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value]
  );
}

/** The compliance address students should reply to. Empty when none is set. */
export async function replyToAddress(): Promise<string> {
  return (await getSetting("reply_to")) ?? process.env.COMPLIANCE_EMAIL ?? "";
}
