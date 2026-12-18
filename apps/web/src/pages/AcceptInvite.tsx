import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { post } from "../services/api";

/** Where an invite link lands: choose a password, then sign in. */
export default function AcceptInvite() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post("/api/auth/accept-invite", { token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't set the password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page narrow">
      <h1>Set your password</h1>
      {done ? (
        <p>
          Password saved. <Link to="/login">Log in</Link>
        </p>
      ) : (
        <form className="card" onSubmit={onSubmit}>
          <label>
            New password (at least 8 characters)
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </label>
          {error && <p className="status error">{error}</p>}
          <button type="submit" disabled={busy || !token}>
            Save password
          </button>
        </form>
      )}
    </main>
  );
}
