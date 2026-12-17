/**
 * Makes an existing account an admin.
 *
 * Usage: cd apps/api && bun run make-admin person@upenn.edu
 */

import { query } from "../src/integrations/database";

const email = process.argv[2]?.trim();
if (!email) {
  console.error("Usage: bun run make-admin <email>");
  process.exit(1);
}

const updated = await query<{ email: string }>(
  "UPDATE users SET role = 'admin' WHERE lower(email) = lower(?) RETURNING email",
  [email]
);

if (updated.length === 0) {
  console.error(`No account for ${email}. Register it first, then run this again.`);
  process.exit(1);
}
console.log(`✓ ${updated[0]!.email} is now an admin`);
