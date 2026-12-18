import { Fragment, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Upload } from "lucide-react";
import { post } from "../services/api";
import { AddStudent } from "../components/AddStudent";
import { CompliantBadge, StatusCell } from "../components/StatusCell";
import { Button, Input, PageHeader, Segmented, Select, useToast } from "../components/ui";
import {
  CLEARANCES,
  byName,
  fullName,
  matches,
  primaryCourse,
  useStudents,
} from "../lib/students";

// One row per student. Identity is email. Several programs/courses: separate with ";".
export const IMPORT_COLUMNS = [
  "first_name",
  "last_name",
  "email",
  "school",
  "position_type",
  "works_in_partner_afterschool",
  "is_international",
  "in_sdp",
  "programs",
  "courses",
  "pennkey",
];
const TEMPLATE = `${IMPORT_COLUMNS.join(",")}\nAlex,Kim,alex.kim@upenn.edu,other,volunteer,true,false,true,Program 1,Course A;Course B,akim\n`;

/**
 * Master sheet: every student once, grouped under their first course alphabetically,
 * with every clearance status. Read-only here; statuses link into the Review queue.
 * Reminders are sent from Students.
 */
export default function Roster() {
  const { students, error, reload } = useStudents();
  const toast = useToast();
  const [tab, setTab] = useState<"current" | "past">("current");
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState("");
  const [program, setProgram] = useState("");
  const [notCompliant, setNotCompliant] = useState(false);
  const [importing, setImporting] = useState(false);
  const [adding, setAdding] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const inTab = useMemo(
    () => (students ?? []).filter((s) => s.archived === (tab === "past")),
    [students, tab]
  );
  const courses = [...new Set(inTab.flatMap((s) => s.courses.map((c) => c.name)))].sort();
  const programs = [...new Set(inTab.flatMap((s) => s.programs.map((p) => p.name)))].sort();

  const shown = inTab
    .filter((s) => matches(s, query))
    .filter((s) => !course || s.courses.some((c) => c.name === course))
    .filter((s) => !program || s.programs.some((p) => p.name === program))
    .filter((s) => !notCompliant || !s.compliant)
    .sort(byName);

  // Group by primary course so nobody appears twice.
  const groups = new Map<string, typeof shown>();
  for (const s of shown) {
    const key = primaryCourse(s);
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  const keys = [...groups.keys()].sort();
  const colSpan = 4 + CLEARANCES.length + 1;

  async function onFile(file: File) {
    setImporting(true);
    try {
      const res = await post<{ added: number; updated: number }>("/api/students/import", {
        csv: await file.text(),
      });
      toast(`Imported: ${res.added} added, ${res.updated} updated`);
      await reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Import failed", "error");
    } finally {
      setImporting(false);
    }
  }

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "roster-template.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader
        title="Roster"
        description="Master record of who is enrolled and every clearance status. Each student appears once, under their first course alphabetically. Click a status to review it. Reminders are sent from Students."
        actions={
          <>
            <Button variant="secondary" onClick={downloadTemplate}>
              CSV template
            </Button>
            <Button variant="secondary" onClick={() => setAdding((open) => !open)}>
              Add student
            </Button>
            <Button icon={<Upload />} disabled={importing} onClick={() => picker.current?.click()}>
              {importing ? "Importing…" : "Import CSV"}
            </Button>
            <input
              ref={picker}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onFile(f);
                e.target.value = "";
              }}
            />
          </>
        }
      />

      {adding && (
        <AddStudent
          onDone={() => {
            setAdding(false);
            void reload();
          }}
        />
      )}

      <Segmented
        label="Roster"
        value={tab}
        onChange={setTab}
        options={[
          { value: "current", label: "Current" },
          { value: "past", label: "Past" },
        ]}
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
          <label className="checkbox">
            <input
              type="checkbox"
              checked={notCompliant}
              onChange={(e) => setNotCompliant(e.target.checked)}
            />{" "}
            Not compliant only
          </label>
        </div>
      </div>

      {error && <p className="status error">{error}</p>}
      {!students && !error && <p className="muted">Loading…</p>}

      {students && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th className="sticky">Student</th>
                <th>Compliant</th>
                <th>Course</th>
                <th>Program</th>
                {CLEARANCES.map((c) => (
                  <th key={c.code}>{c.short}</th>
                ))}
                <th>In SDP?</th>
              </tr>
            </thead>
            <tbody>
              {keys.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="muted">
                    {tab === "past" ? "No past students." : "No students match."}
                  </td>
                </tr>
              )}
              {keys.map((k) => (
                <Fragment key={k}>
                  <tr className="band">
                    <td colSpan={colSpan}>
                      <span className="band__label">
                        {k} <span className="muted">· {groups.get(k)!.length}</span>
                      </span>
                    </td>
                  </tr>
                  {groups.get(k)!.map((s) => (
                    <tr key={s.id}>
                      <td className="sticky">
                        <Link to={`/students/${s.id}`} className="cell-primary">
                          {fullName(s)}
                        </Link>
                        <div className="cell-secondary">{s.email}</div>
                      </td>
                      <td>
                        <CompliantBadge ok={s.compliant} />
                      </td>
                      <td>
                        <span className="pill pill--na">{k}</span>
                        {s.courses
                          .filter((c) => c.name !== k)
                          .map((c) => (
                            <span key={c.id} className="pill pill--also" title="Also enrolled">
                              also {c.name}
                            </span>
                          ))}
                      </td>
                      <td>{s.programs.map((p) => p.name).join(", ") || "—"}</td>
                      {CLEARANCES.map((c) => (
                        <td key={c.code}>
                          <StatusCell studentId={s.id} code={c.code} cell={s.clearances[c.code]} />
                        </td>
                      ))}
                      <td>{s.in_sdp ? "Yes" : <span className="pill pill--not_started">No</span>}</td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
