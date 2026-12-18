import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ExternalLink, Send } from "lucide-react";
import { get, patch } from "../services/api";
import { useClearance } from "../state/clearance";
import { RemindDialog } from "../components/RemindDialog";
import { CompliantBadge, StatusCell } from "../components/StatusCell";
import { Button, Card, CardHeader, PageHeader, useToast } from "../components/ui";
import { CLEARANCES, missing, type StudentDetail } from "../lib/students";

/** Attributes the rules depend on. Only admins can change them. */
const FLAGS = [
  ["works_in_partner_afterschool", "Works in a partner afterschool program"],
  ["is_international", "International student"],
  ["in_sdp", "In SDP"],
] as const;

const WHY: Record<string, string> = {
  MANDATED_REPORTER: "Required: works in a partner afterschool program",
  SDP_CODE_OF_CONDUCT: "Required: works in a partner afterschool program",
  INTL_AFFIDAVIT: "Only for international students",
};

export default function Student() {
  const { id } = useParams();
  const { viewer } = useClearance();
  const toast = useToast();
  const isAdmin = viewer.role === "admin";
  const [s, setS] = useState<StudentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reminding, setReminding] = useState(false);

  const load = useCallback(async () => {
    try {
      setS((await get<{ student: StudentDetail }>(`/api/students/${id}`)).student);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load student");
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  async function save(changes: Record<string, unknown>) {
    try {
      await patch(`/api/students/${id}`, changes);
      await load(); // requirements and Compliant are recomputed by the API
      toast("Saved");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Save failed", "error");
    }
  }

  if (error) return <p className="status error">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const miss = missing(s);
  return (
    <>
      <PageHeader
        title={`${s.first_name} ${s.last_name}`}
        description={`${s.email} · ${s.courses.map((c) => c.name).join(", ") || "No course"}${
          s.programs.length ? ` · ${s.programs.map((p) => p.name).join(", ")}` : ""
        }`}
        actions={
          <>
            {s.box_folder_url && (
              <a className="btn btn--secondary" href={s.box_folder_url} target="_blank" rel="noreferrer">
                <ExternalLink size={16} /> Box folder
              </a>
            )}
            <Button icon={<Send />} disabled={miss.length === 0} onClick={() => setReminding(true)}>
              Remind {s.first_name}
            </Button>
          </>
        }
      />
      <Link to="/roster" className="subtle">
        ← Roster
      </Link>

      <div className="stack">
        <Card>
          <CardHeader
            title="Clearances"
            description="Which clearances apply follows the student's school, position and placement. They are worked out by the app, not set per student."
          />
          <div className="card__body">
            <p>
              <CompliantBadge ok={s.compliant} />
            </p>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {CLEARANCES.map((c) => {
                    const cell = s.clearances[c.code];
                    return (
                      <tr key={c.code}>
                        <td className="cell-primary">{c.short}</td>
                        <td>
                          <StatusCell studentId={s.id} code={c.code} cell={cell} />
                        </td>
                        <td className="muted">{cell.required ? WHY[c.code] ?? "Required" : "Not required"}</td>
                        <td>
                          {cell.required && cell.status === "in_progress" && (
                            <Link className="btn btn--secondary" to={`/review?student=${s.id}&doc=${c.code}`}>
                              Review
                            </Link>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Placement"
            description={
              isAdmin
                ? "Changing these updates which clearances apply."
                : "Only admins can change these."
            }
          />
          <div className="card__body">
            <div className="row">
              <label className="field">
                <span className="field__label">School</span>
                <select
                  disabled={!isAdmin}
                  value={s.school}
                  onChange={(e) => save({ school: e.target.value })}
                >
                  <option value="SON">SON</option>
                  <option value="PSOM">PSOM</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="field">
                <span className="field__label">Position</span>
                <select
                  disabled={!isAdmin}
                  value={s.position_type}
                  onChange={(e) => save({ position_type: e.target.value })}
                >
                  <option value="volunteer">Volunteer</option>
                  <option value="paid">Paid</option>
                </select>
              </label>
            </div>
            {FLAGS.map(([key, label]) => (
              <label key={key} className="checkbox">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={s[key]}
                  onChange={(e) => save({ [key]: e.target.checked })}
                />{" "}
                {label}
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="History" description="Uploads, decisions and reminders." />
          <div className="card__body">
            {s.history.length === 0 ? (
              <p className="muted">Nothing yet.</p>
            ) : (
              <ul className="history">
                {s.history.map((h, i) => (
                  <li key={i}>
                    <span className="muted">{new Date(h.at).toLocaleDateString()}</span> {h.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {reminding && (
        <RemindDialog
          students={[s]}
          isAdmin={isAdmin}
          onClose={() => setReminding(false)}
          onSent={() => void load()}
        />
      )}
    </>
  );
}
