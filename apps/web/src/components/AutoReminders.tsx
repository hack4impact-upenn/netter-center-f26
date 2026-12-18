import { useState } from "react";
import { Send } from "lucide-react";
import type { BlastFrequency } from "../types";
import { post, put } from "../services/api";
import { FREQUENCY_DAYS, addDays, formatDay } from "../lib/clearance";
import { useReminderSettings, type ReminderSettings } from "../hooks/useReminderSettings";
import { Button, Segmented, Switch, useToast } from "./ui";

export function AutoReminders() {
  const toast = useToast();
  const { settings, setSettings, reload } = useReminderSettings();
  const [sending, setSending] = useState(false);

  if (!settings) return <p className="muted">Loading…</p>;
  const { enabled, frequency, lastSent, lastSentTo } = settings;
  const fail = (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong", "error");

  async function save(patch: Partial<ReminderSettings>) {
    try {
      setSettings(
        await put<ReminderSettings>("/api/settings/reminders", { enabled, frequency, ...patch })
      );
    } catch (e) {
      fail(e);
    }
  }

  function toggle(on: boolean) {
    // A first or overdue blast goes out within a minute of turning this on.
    if (on && !confirm("Turn on automatic reminders? Students may be emailed within a minute.")) return;
    void save({ enabled: on });
  }

  async function sendNow() {
    if (!confirm("Email every student who is missing a document?")) return;
    setSending(true);
    try {
      const { sent } = await post<{ sent: number }>("/api/settings/reminders/send", {});
      toast(`Reminder sent to ${sent} students`);
      await reload();
    } catch (e) {
      fail(e);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span>Send automatically</span>
        <Switch label="Send reminder emails automatically" checked={enabled} onChange={toggle} />
      </div>
      <div className="field">
        <span className="field__label">How often</span>
        <Segmented<BlastFrequency>
          label="How often"
          value={frequency}
          onChange={(value) => void save({ frequency: value })}
          options={[
            { value: "daily", label: "Daily" },
            { value: "weekly", label: "Weekly" },
            { value: "biweekly", label: "Every two weeks" },
          ]}
        />
      </div>
      <div
        className="callout"
        style={{ alignItems: "center", justifyContent: "space-between", marginTop: 0 }}
      >
        <span>
          {lastSent
            ? `Last sent ${formatDay(new Date(lastSent))} to ${lastSentTo} students`
            : "No blast sent yet"}
          {enabled &&
            lastSent &&
            ` · next ${formatDay(addDays(new Date(lastSent), FREQUENCY_DAYS[frequency]))}`}
        </span>
        <Button size="sm" variant="secondary" icon={<Send />} disabled={sending} onClick={() => void sendNow()}>
          Send now
        </Button>
      </div>
    </>
  );
}
