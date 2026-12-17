import { readOverview } from "../integrations/box/overview";
import { boxSetup } from "../routes/box";
import { getSetting } from "../settings/store";
import { applyBoxSync } from "../students/apply-box-sync";

/** Checks the folder an admin last synced, using that admin's Box connection. */
export async function syncBoxOnSchedule(): Promise<void> {
  const [folderId, userId] = [await getSetting("box_sync_folder"), await getSetting("box_sync_user")];
  if (!boxSetup?.listFolder || !folderId || !userId) return;
  const { service, listFolder } = boxSetup;
  await applyBoxSync(await readOverview({ service, listFolder }, userId, folderId));
}

export function startBoxSync(intervalMs = 15 * 60_000): void {
  setInterval(() => {
    syncBoxOnSchedule().catch((err) =>
      console.error("Scheduled Box sync failed:", err instanceof Error ? err.message : err)
    );
  }, intervalMs);
  console.log("✓ Box sync running (checks every 15 minutes after the first manual sync)");
}
