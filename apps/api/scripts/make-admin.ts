/**
 * Creates an admin account, or makes an existing account an admin.
 *
 * Usage: cd apps/api && bun run make-admin person@upenn.edu
 */

import { query } from "../src/integrations/database";
import { createAccount, createInviteLink } from "../src/team/invites";

const email = process.argv[2]?.trim();
if (!email) {
  console.error("Usage: bun run make-admin <email>");
  process.exit(1);
}

const [updated] = await query<{ email: string }>(
  "UPDATE users SET role = 'admin' WHERE lower(email) = lower(?) RETURNING email",
  [email]
);

if (updated) {
  console.log(`✓ ${updated.email} is now an admin`);
} else {
  const id = await createAccount(email, null, "admin");
  console.log(`✓ Created admin ${email}. Set a password here:\n  ${await createInviteLink(id)}`);
}
