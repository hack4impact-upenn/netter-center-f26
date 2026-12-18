/**
 * Grant an app user access to one Box folder through their own Box connection.
 * Usage: cd apps/api && bun scripts/grant-box-folder.ts <user-email> <box-folder-id>
 * The user must have connected Box first (Settings → Box connection).
 */
import { query } from "../src/integrations/database";
import { inspectBoxConfiguration } from "../src/integrations/box/config";
import { BoxStore } from "../src/integrations/box/store";

const [email, folderId] = process.argv.slice(2);
if (!email || !folderId) {
  console.error("Usage: bun scripts/grant-box-folder.ts <user-email> <box-folder-id>");
  process.exit(1);
}

const settings = inspectBoxConfiguration();
if (settings.status !== "ready") {
  console.error("Box is not fully configured in .env");
  process.exit(1);
}

const [user] = await query<{ id: string }>("SELECT id FROM users WHERE email = ?", [
  email.toLowerCase(),
]);
if (!user) {
  console.error("No app user with that email");
  process.exit(1);
}

const store = new BoxStore({ encryptionKey: settings.config.tokenEncryptionKey });
const connection = await store.getConnection(user.id);
if (!connection) {
  console.error("That user has not connected Box yet");
  process.exit(1);
}

const granted = await store.grantFolder(user.id, connection.id, folderId);
console.log(
  granted ? "Granted." : "Not granted (already granted, or connection not active)."
);
