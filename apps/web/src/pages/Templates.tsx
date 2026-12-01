import { useEffect, useState } from "react";
import { get, put } from "../services/api";
import { Button, Card, CardHeader, PageHeader, useToast } from "../components/ui";

type Template = { key: string; name: string; subject: string; body: string; updated_at?: string };

/** Variables the sender fills in. Only these are allowed in a template. */
const VARIABLES = ["{first_name}", "{missing_list}", "{upload_link}", "{reason}", "{document}"];

const SAMPLE: Record<string, string> = {
  "{first_name}": "Alex",
  "{missing_list}": "• PATCH\n• FBI",
  "{upload_link}": "(your Box upload folder)",
  "{reason}": "The file is unreadable. Please upload a clearer copy.",
  "{document}": "FBI",
};
const preview = (t: string) => VARIABLES.reduce((s, v) => s.replaceAll(v, SAMPLE[v]!), t);

/**
 * Admin only (the route is only registered for admins; the API must enforce it too).
 * This is the one place email wording changes. Nobody edits wording per send.
 */
export default function Templates() {
  const toast = useToast();
  const [list, setList] = useState<Template[] | null>(null);
  const [key, setKey] = useState("");
  const [draft, setDraft] = useState<Template | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    get<{ templates: Template[] }>("/api/templates")
      .then((r) => {
        setList(r.templates);
        setKey(r.templates[0]?.key ?? "");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load templates"));
  }, []);

  const saved = list?.find((t) => t.key === key);
  useEffect(() => setDraft(saved ? { ...saved } : null), [saved]);

  const dirty = !!saved && !!draft && (saved.subject !== draft.subject || saved.body !== draft.body);
  const unknown = draft
    ? [...(draft.subject + draft.body).matchAll(/\{[a-z_]+\}/g)]
        .map((m) => m[0])
        .filter((v) => !VARIABLES.includes(v))
    : [];

  async function save() {
    if (!draft) return;
    setBusy(true);
    try {
      await put(`/api/templates/${draft.key}`, { subject: draft.subject, body: draft.body });
      setList((l) => l!.map((t) => (t.key === draft.key ? draft : t)));
      toast("Template saved. New emails will use it.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Email templates"
        description="Every email the app sends uses one of these, so the wording stays the same no matter who sends it. Changes apply to all future emails."
      />
      {error && <p className="status error">{error}</p>}
      {!list && !error && <p className="muted">Loading…</p>}

      {list && (
        <div className="templates">
          <nav className="templates__list" aria-label="Templates">
            {list.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`templates__item${t.key === key ? " is-active" : ""}`}
                onClick={() => setKey(t.key)}
              >
                {t.name}
              </button>
            ))}
          </nav>

          {draft && (
            <Card>
              <CardHeader title={draft.name} />
              <div className="card__body">
                <label className="field">
                  <span className="field__label">Subject</span>
                  <input
                    value={draft.subject}
                    onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field__label">Body</span>
                  <textarea
                    rows={10}
                    value={draft.body}
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                  />
                </label>
                <div className="chips">
                  {VARIABLES.map((v) => (
                    <button
                      key={v}
                      type="button"
                      className="pill pill--na"
                      onClick={() => setDraft({ ...draft, body: draft.body + v })}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                {unknown.length > 0 && (
                  <p className="status error">Unknown variable: {unknown.join(", ")}</p>
                )}
                <div className="field">
                  <span className="field__label">Preview</span>
                  <div className="preview">
                    <strong>{preview(draft.subject)}</strong>
                    <pre>{preview(draft.body)}</pre>
                  </div>
                </div>
                <div className="row">
                  <Button onClick={save} disabled={!dirty || busy || unknown.length > 0}>
                    {busy ? "Saving…" : "Save template"}
                  </Button>
                  <Button variant="secondary" disabled={!dirty} onClick={() => setDraft({ ...saved! })}>
                    Revert
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
