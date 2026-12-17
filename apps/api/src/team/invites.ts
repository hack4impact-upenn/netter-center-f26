import { execute, query } from "../integrations/database";

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

async function hash(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Buffer.from(digest).toString("hex");
}

/** The web app's address, for links in emails. */
export function appUrl() {
  return (process.env.APP_URL || process.env.CORS_ORIGIN || "http://localhost:3000").replace(/\/$/, "");
}

/** A new set-password link. Any earlier link for this account stops working. */
export async function createInviteLink(userId: string): Promise<string> {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  await execute("DELETE FROM user_invites WHERE user_id = ?", [userId]);
  await execute("INSERT INTO user_invites (token_hash, user_id, expires_at) VALUES (?, ?, ?)", [
    await hash(token),
    userId,
    new Date(Date.now() + LIFETIME_MS).toISOString(),
  ]);
  return `${appUrl()}/invite?token=${token}`;
}

/** Creates an account nobody can sign in to until its invite link is used. */
export async function createAccount(email: string, name: string | null, role: "admin" | "ta") {
  const unusable = await Bun.password.hash(crypto.randomUUID());
  const [user] = await query<{ id: string }>(
    "INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?) RETURNING id",
    [email.toLowerCase(), unusable, name, role]
  );
  return user!.id;
}

/** Sets the password and spends the link. Returns null for a bad or expired link. */
export async function acceptInvite(token: string, password: string): Promise<string | null> {
  const [invite] = await query<{ user_id: string }>(
    "DELETE FROM user_invites WHERE token_hash = ? AND expires_at > ? RETURNING user_id",
    [await hash(token), new Date().toISOString()]
  );
  if (!invite) return null;
  await execute("UPDATE users SET password_hash = ? WHERE id = ?", [
    await Bun.password.hash(password),
    invite.user_id,
  ]);
  await execute("DELETE FROM sessions WHERE user_id = ?", [invite.user_id]);
  return invite.user_id;
}
