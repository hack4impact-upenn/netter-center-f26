import { useCallback, useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Search, Send } from "lucide-react";
import { get, post } from "../services/api";
import { useClearance } from "../state/clearance";
import { formatDay, pct } from "../lib/clearance";
import { CLEARANCES, fullName, matches, type StudentRow } from "../lib/students";
import { CompliantBadge } from "../components/StatusCell";
import { Button, Input, PageHeader, Segmented, StatTile, useToast } from "../components/ui";

const TEXT: Record<string, string> = {
  not_issued: "Missing",
  not_started: "Missing",
  in_progress: "Uploaded",
  complete: "Approved",
  affidavit: "Approved",
  not_applicable: "N/A",
};

/** A TA's or program director's view: status for their own courses, never the documents. */
export default function MyClass() {
  const { viewer } = useClearance();
  const { courseId = viewer.courses[0]?.id } = useParams();
  const toast = useToast();
  const [data, setData] = useState<{ courseId: string; students: StudentRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState<"incomplete" | "all">("incomplete");
  const [query, setQuery] = useState("");
  const [sending, setSending] = useState(false);
  const course = viewer.courses.find((c) => c.id === courseId);

  const load = useCallback(async () => {
    if (!course) return;
    try {
      const res = await get<{ students: StudentRow[] }>(`/api/class/${course.id}`);
      setData({ courseId: course.id, students: res.students });
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the class");
    }
  }, [course]);
  useEffect(() => void load(), [load]);

  if (viewer.courses.length === 0)
    return (
      <PageHeader
        title="My class"
        description="No classes are assigned to your account yet. Ask a Netter Center admin."
      />
    );
  if (!course) return <Navigate to="/class" replace />;
  if (error) return <p className="status error">{error}</p>;
  if (data?.courseId !== course.id) return <p className="muted">Loading…</p>;

  const students = data.students;
  const cells = students.flatMap((s) =>
    CLEARANCES.map(({ code }) => s.clearances[code]).filter((c) => c.required)
  );
  const approved = cells.filter((c) => c.status === "complete" || c.status === "affidavit").length;
  const uploaded = approved + cells.filter((c) => c.status === "in_progress").length;
  const incomplete = students.filter((s) => !s.compliant);
  const shown = (show === "incomplete" ? incomplete : students).filter((s) => matches(s, query));
  const reminded = students
    .map((s) => s.last_reminded)
    .filter((d): d is string => d !== null)
    .sort()
    .pop();

  async function remind() {
    setSending(true);
    try {
      const { sent } = await post<{ sent: number }>(`/api/class/${course!.id}/remind`, {});
      toast(`Reminder sent to ${sent} students in ${course!.name}`);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Reminder failed", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <PageHeader
        title={course.name}
        description="Upload status only: TAs can't see documents."
        actions={
          <>
            <span className="subtle">
              Last reminder {reminded ? formatDay(new Date(reminded)) : "never"}
            </span>
            <Button
              icon={<Send />}
              disabled={sending || incomplete.length === 0}
              onClick={() => void remind()}
            >
              Send reminder
            </Button>
          </>
        }
      />

      <div className="stack">
        <div className="stats">
          <StatTile
            label="Students"
            value={students.length}
            detail={`${students.length - incomplete.length} fully cleared`}
          />
          <StatTile
            label="Documents uploaded"
            value={`${pct(uploaded, cells.length)}%`}
            detail={`of ${cells.length} required across the class`}
          />
          <StatTile
            label="Documents approved"
            value={`${pct(approved, cells.length)}%`}
            detail="Checked by a Netter Center admin"
          />
        </div>

        <section>
          <div className="toolbar">
            <Input
              className="control--search"
              leading={<Search />}
              placeholder="Search students"
              aria-label="Search students"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Segmented
              label="Show"
              value={show}
              onChange={setShow}
              options={[
                { value: "incomplete", label: "Incomplete", count: incomplete.length },
                { value: "all", label: "All", count: students.length },
              ]}
            />
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Compliant</th>
                  {CLEARANCES.map((c) => (
                    <th key={c.code}>{c.short}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={CLEARANCES.length + 2} className="muted">
                      No students match.
                    </td>
                  </tr>
                )}
                {shown.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="cell-primary">{fullName(s)}</div>
                      <div className="cell-secondary">{s.email}</div>
                    </td>
                    <td>
                      <CompliantBadge ok={s.compliant} />
                    </td>
                    {CLEARANCES.map(({ code }) => {
                      const cell = s.clearances[code];
                      return (
                        <td key={code}>
                          <span
                            className={`pill pill--${cell.required ? cell.status : "na"}`}
                          >
                            {cell.required ? TEXT[cell.status] : "N/A"}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
