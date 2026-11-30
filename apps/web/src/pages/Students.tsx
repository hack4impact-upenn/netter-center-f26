import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Send } from "lucide-react";
import { useClearance } from "../state/clearance";
import { RemindDialog } from "../components/RemindDialog";
import { CompliantBadge } from "../components/StatusCell";
import { Button, Input, PageHeader, Segmented, Select } from "../components/ui";
import {
  byName,
  fullName,
  matches,
  missing,
  useStudents,
  waiting,
  type StudentRow,
} from "../lib/students";

/**
 * Worklist: who still needs what, and sending reminders.
 * (The Roster is the master record with every status.)
 */
export default function Students() {
  const { viewer } = useClearance();
  const { students, error, reload } = useStudents();
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState("");
  const [program, setProgram] = useState("");
  const [show, setShow] = useState<"incomplete" | "all">("incomplete");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reminding, setReminding] = useState<StudentRow[] | null>(null);

  const current = useMemo(() => (students ?? []).filter((s) => !s.archived), [students]);
  const courses = [...new Set(current.flatMap((s) => s.courses.map((c) => c.name)))].sort();
  const programs = [...new Set(current.flatMap((s) => s.programs.map((p) => p.name)))].sort();

  const scoped = current
    .filter((s) => matches(s, query))
    .filter((s) => !course || s.courses.some((c) => c.name === course))
    .filter((s) => !program || s.programs.some((p) => p.name === program))
    .sort(byName);
  const incomplete = scoped.filter((s) => !s.compliant);
  const rows = show === "incomplete" ? incomplete : scoped;

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const allPicked = rows.length > 0 && rows.every((s) => picked.has(s.id));
  const chosen = rows.filter((s) => picked.has(s.id));

  return (
    <>
      <PageHeader
        title="Students"
        description="Who still needs what. Remind one student or several; every reminder uses the fixed email template. To see every status for everyone, use the Roster."
        actions={
          <Button
            icon={<Send />}
            disabled={incomplete.length === 0}
            onClick={() => setReminding(chosen.length ? chosen : incomplete)}
          >
            {chosen.length ? `Remind ${chosen.length} selected` : `Remind all ${incomplete.length}`}
          </Button>
        }
      />

      <div className="toolbar">
        <div className="toolbar__filters">
          <Input
            className="control--search"
            leading={<Search />}
            placeholder="Search by name or email"
            aria-label="Search students"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Select aria-label="Course" value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="">All courses</option>
            {courses.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Select aria-label="Program" value={program} onChange={(e) => setProgram(e.target.value)}>
            <option value="">All programs</option>
            {programs.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </div>
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: "incomplete", label: "Incomplete", count: incomplete.length },
            { value: "all", label: "All", count: scoped.length },
          ]}
        />
      </div>

      {error && <p className="status error">{error}</p>}
      {!students && !error && <p className="muted">Loading…</p>}

      {students && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="sticky" style={{ width: 44 }}>
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={allPicked}
                    onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((s) => s.id)))}
                  />
                </th>
                <th className="sticky2">Student</th>
                <th>Compliant</th>
                <th>Still missing</th>
                <th>Waiting on admin</th>
                <th>Last reminded</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const miss = missing(s);
                const wait = waiting(s);
                return (
                  <tr key={s.id} className={picked.has(s.id) ? "sel" : undefined}>
                    <td className="sticky">
                      <input
                        type="checkbox"
                        aria-label={`Select ${s.first_name} ${s.last_name}`}
                        checked={picked.has(s.id)}
                        onChange={() => toggle(s.id)}
                      />
                    </td>
                    <td className="sticky2">
                      <Link to={`/students/${s.id}`} className="cell-primary">
                        {fullName(s)}
                      </Link>
                      <div className="cell-secondary">{s.email}</div>
                    </td>
                    <td>
                      <CompliantBadge ok={s.compliant} />
                    </td>
                    <td>
                      {miss.length ? (
                        miss.map((m) => (
                          <span key={m.code} className="pill pill--na">
                            {m.short}
                          </span>
                        ))
                      ) : (
                        <span className="muted">Nothing missing</span>
                      )}
                    </td>
                    <td>
                      {wait.length ? (
                        <Link to={`/review?student=${s.id}`} className="pill pill--in_progress">
                          {wait.length} to review
                        </Link>
                      ) : (
                        <span className="muted">–</span>
                      )}
                    </td>
                    <td className="muted">
                      {s.last_reminded ? new Date(s.last_reminded).toLocaleDateString() : "—"}
                    </td>
                    <td>
                      <Button
                        variant="secondary"
                        disabled={miss.length === 0}
                        onClick={() => setReminding([s])}
                        aria-label={`Remind ${s.first_name}`}
                      >
                        Remind
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {reminding && (
        <RemindDialog
          students={reminding}
          isAdmin={viewer.role === "admin"}
          onClose={() => setReminding(null)}
          onSent={() => {
            setPicked(new Set());
            void reload();
          }}
        />
      )}
    </>
  );
}
