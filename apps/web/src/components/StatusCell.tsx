import { Link } from "react-router-dom";
import type { Cell, Code } from "../lib/students";

const TEXT: Record<string, string> = {
  not_issued: "Not issued",
  not_started: "Not started",
  in_progress: "In progress",
  complete: "Complete",
  affidavit: "Affidavit",
};

/**
 * One clearance for one student.
 * N/A cells are plain text from the API label and never link anywhere.
 * Everything else opens the Review queue on that student and document.
 */
export function StatusCell({
  studentId,
  code,
  cell,
}: {
  studentId: string;
  code: Code;
  cell: Cell;
}) {
  if (!cell.required)
    return <span className="pill pill--na">{cell.label ?? "N/A"}</span>;

  const pill = (
    <span className={`pill pill--${cell.status}`}>{TEXT[cell.status] ?? cell.status}</span>
  );
  const reviewable =
    cell.status === "in_progress" || cell.status === "complete" || cell.status === "affidavit";
  return reviewable ? (
    <Link to={`/review?student=${studentId}&doc=${code}`} className="pill-link">
      {pill}
    </Link>
  ) : (
    pill
  );
}

export const CompliantBadge = ({ ok }: { ok: boolean }) => (
  <span className={`pill ${ok ? "pill--complete" : "pill--not_started"}`}>
    {ok ? "Compliant" : "Not compliant"}
  </span>
);
