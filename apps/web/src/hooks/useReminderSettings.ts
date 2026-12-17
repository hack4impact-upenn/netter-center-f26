import { useCallback, useEffect, useState } from "react";
import { get } from "../services/api";
import type { BlastFrequency } from "../types";

export type ReminderSettings = {
  enabled: boolean;
  frequency: BlastFrequency;
  lastSent: string | null;
  lastSentTo: number;
};

export function useReminderSettings() {
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const reload = useCallback(
    () =>
      get<ReminderSettings>("/api/settings/reminders")
        .then(setSettings)
        .catch(() => {}),
    []
  );
  useEffect(() => void reload(), [reload]);
  return { settings, setSettings, reload };
}
