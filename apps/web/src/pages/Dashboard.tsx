import { useNavigate } from "react-router-dom";
import { Send } from "lucide-react";
import { post } from "../services/api";
import { useReminderSettings } from "../hooks/useReminderSettings";
import { useHotkey } from "../hooks/useHotkey";
import { FREQUENCY_DAYS, addDays, formatDay, pct } from "../lib/clearance";
import { CLEARANCES, useStudents, type StudentRow } from "../lib/students";
import {
  Badge,
  Button,
  Meter,
  PageHeader,
  SectionTitle,
  StatTile,
  useToast,
} from "../components/ui";

const FREQUENCY_LABEL = { daily: "daily", weekly: "weekly", biweekly: "every two weeks" };

/** Required clearances for one student. */
const required = (s: StudentRow) =>
  CLEARANCES.map(({ code }) => s.clearances[code]).filter((c) => c.required);

export default function Dashboard() {
  const { settings: blast } = useReminderSettings();
  const { students: all, error } = useStudents();
  const navigate = useNavigate();
  const toast = useToast();
  useHotkey("q", () => navigate("/review"));

  const students = (all ?? []).filter((s) => !s.archived);
  const toReview = students.reduce(
    (n, s) => n + required(s).filter((c) => c.status === "in_progress").length,
    0
  );
  const incomplete = students.filter((s) => !s.compliant);

  // One row per course; a student in two courses counts in both.
  const names = [...new Set(students.flatMap((s) => s.courses.map((c) => c.name)))];
  const rows = names
    .map((name) => {
      const inCourse = students.filter((s) => s.courses.some((c) => c.name === name));
      const cells = inCourse.flatMap(required);
      const uploaded = cells.filter((c) =>
        ["in_progress", "complete", "affidavit"].includes(c.status)
      ).length;
      const approved = cells.filter((c) => ["complete", "affidavit"].includes(c.status)).length;
      const sorted = inCourse
        .map((s) => s.last_reminded)
        .filter((d): d is string => d !== null)
        .sort();
      const reminded = sorted[sorted.length - 1];
      return {
        name,
        students: inCourse,
        toReview: cells.filter((c) => c.status === "in_progress").length,
        uploadedPct: pct(uploaded, cells.length),
        approvedPct: pct(approved, cells.length),
        lastReminder: reminded ? formatDay(new Date(reminded)) : "—",
      };
    })
    .sort((a, b) => a.approvedPct - b.approvedPct);

  async function remind(row: (typeof rows)[number]) {
    const ids = row.students.filter((s) => !s.compliant).map((s) => s.id);
    if (ids.length === 0) return toast(`Everyone in ${row.name} is compliant`);
    try {
      const { sent } = await post<{ sent: number }>("/api/notifications/remind-students", {
        student_ids: ids,
      });
      toast(`Reminder sent to ${sent} students in ${row.name}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Reminder failed", "error");
    }
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Clearance progress across every course."
      />

      {error && <p className="status error">{error}</p>}
      <div className="stack">
        <div className="stats">
          <StatTile
            label="Documents to review"
            value={toReview}
            detail={toReview > 0 ? "Waiting for a decision" : "Nothing waiting"}
            action={
              <Button size="sm" keys={["Q"]} onClick={() => navigate("/review")}>
                Open review queue
              </Button>
            }
          />
          <StatTile
            label="Students missing documents"
            value={
              <>
                {incomplete.length}
                <small>of {students.length}</small>
              </>
            }
            detail={`${students.length - incomplete.length} fully cleared`}
            action={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => navigate("/students?show=incomplete")}
              >
                View list
              </Button>
            }
          />
          <StatTile
            label="Last reminder blast"
            aside={
              <Badge tone={blast?.enabled ? "green" : "neutral"} dot>
                {blast?.enabled ? "Automatic" : "Paused"}
              </Badge>
            }
            value={blast?.lastSent ? formatDay(new Date(blast.lastSent)) : "Never"}
            detail={
              blast?.lastSent
                ? `${blast.lastSentTo} non-compliant students · ${FREQUENCY_LABEL[blast.frequency]}${
                    blast.enabled
                      ? ` · next ${formatDay(addDays(new Date(blast.lastSent), FREQUENCY_DAYS[blast.frequency]))}`
                      : ""
                  }`
                : "No blast sent yet"
            }
            action={
              <Button size="sm" variant="secondary" onClick={() => navigate("/settings")}>
                Change schedule
              </Button>
            }
          />
        </div>

        <section>
          <SectionTitle
            title="Classes"
            description="Lowest share of approved documents first."
          />
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th className="align-right">To review</th>
                  <th>Uploaded</th>
                  <th>Approved</th>
                  <th>Last reminder</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name}>
                    <td>
                      <div className="cell-primary">{row.name}</div>
                      <div className="cell-secondary">{row.students.length} students</div>
                    </td>
                    <td className="align-right num">
                      {row.toReview > 0 ? row.toReview : <span className="subtle">0</span>}
                    </td>
                    <td>
                      <Meter value={row.uploadedPct} label={`${row.name} uploaded`} />
                    </td>
                    <td>
                      <Meter value={row.approvedPct} tone="green" label={`${row.name} approved`} />
                    </td>
                    <td className="muted num">{row.lastReminder}</td>
                    <td className="align-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Send />}
                        onClick={() => void remind(row)}
                      >
                        Email reminder
                      </Button>
                    </td>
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
