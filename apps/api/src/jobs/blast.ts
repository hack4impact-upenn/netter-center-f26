import { remindStudents, studentRecipientIds } from "../students/remind";
import { getSetting, setSetting } from "../settings/store";

export const FREQUENCY_DAYS = { daily: 1, weekly: 7, biweekly: 14 } as const;
export type Frequency = keyof typeof FREQUENCY_DAYS;

export type ReminderSettings = {
  enabled: boolean;
  frequency: Frequency;
  lastSent: string | null;
  lastSentTo: number;
};

export async function reminderSettings(): Promise<ReminderSettings> {
  const frequency = await getSetting("reminders_frequency");
  return {
    enabled: (await getSetting("reminders_enabled")) === "true",
    frequency: frequency && frequency in FREQUENCY_DAYS ? (frequency as Frequency) : "weekly",
    lastSent: await getSetting("reminders_last_sent"),
    lastSentTo: Number(await getSetting("reminders_last_count")) || 0,
  };
}

/** Reminds every current student who is missing something, and records when. */
export async function sendBlast(sentBy: string | null, now = new Date()): Promise<number> {
  // Recorded before sending, so a slow or failing send isn't repeated every minute.
  await setSetting("reminders_last_sent", now.toISOString());
  await setSetting("reminders_last_count", "0");
  const sent = await remindStudents(await studentRecipientIds(), sentBy);
  await setSetting("reminders_last_count", String(sent));
  return sent;
}

export async function processAutoReminders(now = new Date()): Promise<number> {
  const { enabled, frequency, lastSent } = await reminderSettings();
  if (!enabled) return 0;
  const interval = FREQUENCY_DAYS[frequency] * 24 * 60 * 60 * 1000;
  if (lastSent && now.getTime() - Date.parse(lastSent) < interval) return 0;
  return sendBlast(null, now);
}
