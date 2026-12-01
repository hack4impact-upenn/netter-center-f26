import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../services/api";
import { Button, useToast } from "./ui";
import { missing, type StudentRow } from "../lib/students";

type Template = { key: string; name: string; subject: string; body: string };

/**
 * Reminders always use the saved "reminder" template. There is no way to change the
 * wording here, only to preview it. Admins edit the wording on the Templates page.
 */
export function RemindDialog({
  students,
  isAdmin,
  onClose,
  onSent,
}: {
  students: StudentRow[];
  isAdmin: boolean;
  onClose: () => void;
  onSent: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const [tpl, setTpl] = useState<Template | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only students who still have something missing get an email.
  const targets = students.filter((s) => missing(s).length > 0);
  const sample = targets[0];

  useEffect(() => {
    ref.current?.showModal();
    get<{ template: Template }>("/api/templates/reminder")
      .then((r) => setTpl(r.template))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load template"));
  }, []);

  const fill = (text: string) =>
    text
      .replaceAll("{first_name}", sample?.first_name ?? "Student")
      .replaceAll(
        "{missing_list}",
        sample ? missing(sample).map((m) => `• ${m.short}`).join("\n") : ""
      )
      .replaceAll("{upload_link}", "(your Box upload folder)");

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const res = await post<{ sent: number }>("/api/notifications/remind-students", {
        student_ids: targets.map((s) => s.id),
      });
      toast(`Reminder sent to ${res.sent} student${res.sent === 1 ? "" : "s"}`);
      onSent();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed");
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="dialog" onClose={onClose}>
      <h2 className="dialog__title display">
        Remind {targets.length} student{targets.length === 1 ? "" : "s"}
      </h2>
      {students.length > targets.length && (
        <p className="muted">
          {students.length - targets.length} selected already have nothing missing and are
          skipped.
        </p>
      )}

      <div className="field">
        <span className="field__label">To</span>
        <div className="chips">
          {targets.slice(0, 6).map((s) => (
            <span key={s.id} className="pill pill--na">
              {s.first_name} {s.last_name} · {s.email}
            </span>
          ))}
          {targets.length > 6 && <span className="muted">+{targets.length - 6} more</span>}
        </div>
      </div>

      <div className="field">
        <span className="field__label">
          Email preview{sample ? ` (as sent to ${sample.first_name})` : ""}
        </span>
        <div className="preview">
          {tpl ? (
            <>
              <strong>{fill(tpl.subject)}</strong>
              <pre>{fill(tpl.body)}</pre>
            </>
          ) : (
            <span className="muted">Loading template…</span>
          )}
        </div>
        {isAdmin && (
          <Link to="/templates" className="subtle">
            Edit template
          </Link>
        )}
      </div>

      {error && <p className="status error">{error}</p>}
      <div className="row">
        <Button onClick={send} disabled={busy || !tpl || targets.length === 0}>
          {busy ? "Sending…" : `Send to ${targets.length}`}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </dialog>
  );
}
