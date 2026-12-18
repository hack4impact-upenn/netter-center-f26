import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, ExternalLink, FileText, Info, X } from "lucide-react";
import type { RejectReason } from "../types";
import { patch } from "../services/api";
import { useHotkey } from "../hooks/useHotkey";
import { REASON_LABEL, daysAgoLabel } from "../lib/clearance";
import {
  CLEARANCES,
  byName,
  fullName,
  useStudents,
  type Code,
  type StudentRow,
} from "../lib/students";
import {
  Badge,
  Button,
  ButtonAnchor,
  Card,
  EmptyState,
  Field,
  IconTile,
  PageHeader,
  Segmented,
  Textarea,
  useToast,
} from "../components/ui";

const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl";

/** Where students' folders live. Each student has one folder; the file name is the document. */
const BOX_URL = "https://upenn.app.box.com/";

/** File name inside a student's Box folder, as the folder checklist expects it. */
const FILE: Record<Code, string> = {
  PA_CHILD_ABUSE: "PCA",
  PATCH: "PATCH",
  FBI_OR_AFFIDAVIT: "FBI",
  MANDATED_REPORTER: "MR",
  SDP_CODE_OF_CONDUCT: "SDP",
  INTL_AFFIDAVIT: "INTL",
};
const STATUS_TEXT: Record<string, string> = {
  not_issued: "Not issued",
  not_started: "Not started",
  in_progress: "In progress",
  complete: "Complete",
  affidavit: "Affidavit",
};
const short = (code: Code) => CLEARANCES.find((c) => c.code === code)!.short;

/** One document waiting for a decision: a required clearance that is in progress. */
interface QueueItem {
  key: string;
  student: StudentRow;
  code: Code;
  /** Epoch ms the item entered the queue; 0 when unknown. */
  addedAt: number;
}

type Order = "oldest" | "newest" | "name";

/** SQLite stores UTC as "YYYY-MM-DD HH:MM:SS". */
function addedAtOf(value: string | null) {
  if (!value) return 0;
  const ms = Date.parse(/T/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  return Number.isFinite(ms) ? ms : 0;
}

const addedLabel = (ms: number) =>
  ms ? `added ${daysAgoLabel(Math.floor((Date.now() - ms) / 86_400_000))}` : "";

function queueOf(students: StudentRow[]): QueueItem[] {
  return students
    .filter((s) => !s.archived)
    .sort(byName)
    .flatMap((student) =>
      CLEARANCES.filter(({ code }) => {
        const cell = student.clearances[code];
        return cell.required && cell.status === "in_progress";
      }).map(({ code }) => ({
        key: `${student.id}:${code}`,
        student,
        code,
        addedAt: addedAtOf(student.clearances[code].status_updated_at),
      }))
    );
}

const setStatus = (item: QueueItem, status: "complete" | "not_started", reason?: string) =>
  patch<{ emailError: string | null }>(
    `/api/students/${item.student.id}/clearances/${item.code}`,
    { status, reason }
  );

export default function ReviewQueue() {
  const { students, error, reload } = useStudents();
  const toast = useToast();
  const [params] = useSearchParams();
  const [order, setOrder] = useState<Order>("oldest");
  const byName = queueOf(students ?? []);
  const items =
    order === "name"
      ? byName
      : [...byName].sort((a, b) =>
          order === "oldest" ? a.addedAt - b.addedAt : b.addedAt - a.addedAt
        );
  const [selectedKey, setSelectedKey] = useState<string | undefined>();
  const studentParam = params.get("student");
  const docParam = params.get("doc");

  useEffect(() => {
    if (!studentParam) return;
    const match = items.find(
      (item) => item.student.id === studentParam && (!docParam || item.code === docParam)
    );
    if (match) setSelectedKey((current) => (current === match.key ? current : match.key));
  }, [studentParam, docParam, items]);
  const index = Math.max(
    0,
    items.findIndex((item) => item.key === selectedKey)
  );
  const current = items[index];

  const move = (step: number) => {
    const next = items[index + step];
    if (next) setSelectedKey(next.key);
  };
  useHotkey("j", () => move(1));
  useHotkey("k", () => move(-1));
  useHotkey("ArrowDown", () => move(1));
  useHotkey("ArrowUp", () => move(-1));

  /** Decide the current item, then land on the one after it. */
  async function decide(act: () => Promise<string>) {
    setSelectedKey((items[index + 1] ?? items[index - 1])?.key);
    try {
      toast(await act());
    } catch (e) {
      toast(e instanceof Error ? e.message : "Something went wrong", "error");
    }
    await reload();
  }

  return (
    <>
      <PageHeader
        title="Review queue"
        description="Open each file in Box, check it by hand, then mark it here. The app reads file names only; it never opens or stores a document."
      />

      {error && <p className="status error">{error}</p>}
      {!students && !error && <p className="muted">Loading…</p>}

      {students && !current ? (
        <Card>
          <EmptyState
            art={
              <IconTile size="xl" tone="green">
                <Check />
              </IconTile>
            }
            title="All caught up"
            description="Documents that are in progress show up here for a decision."
          />
        </Card>
      ) : current ? (
        <div className="queue">
          <Card className="queue-list">
            <div className="queue-list__head">
              <span className="card__title">
                <span className="num">{items.length}</span> to review
              </span>
              <Segmented
                size="sm"
                label="Sort"
                value={order}
                onChange={setOrder}
                options={[
                  { value: "oldest", label: "Oldest" },
                  { value: "newest", label: "Newest" },
                  { value: "name", label: "A–Z" },
                ]}
              />
            </div>
            <div
              className="queue-list__rows"
              role="listbox"
              aria-label="Documents to review"
            >
              {items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={item.key === current.key}
                  className="queue-row"
                  onClick={() => {
                    setSelectedKey(item.key);
                    // Stacked on a narrow screen, the document sits below the list.
                    if (window.matchMedia("(max-width: 1023px)").matches) {
                      document
                        .getElementById("review")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                  }}
                >
                  <span>
                    <span className="queue-row__name">{fullName(item.student)}</span>
                    <span className="queue-row__meta">
                      {[
                        item.student.courses.map((c) => c.name).join(", ") || "No course",
                        addedLabel(item.addedAt),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <Badge tone="outline">{short(item.code)}</Badge>
                </button>
              ))}
            </div>
            <div className="queue-list__foot">
              <kbd className="kbd">↑</kbd>
              <kbd className="kbd">↓</kbd>
              or
              <kbd className="kbd">J</kbd>
              <kbd className="kbd">K</kbd>
              to move between documents
            </div>
          </Card>

          <ReviewPanel
            key={current.key}
            item={current}
            onApprove={() =>
              void decide(async () => {
                const { emailError } = await setStatus(current, "complete");
                const name = `${current.student.first_name} ${current.student.last_name}`;
                const done = `Approved ${short(current.code)} for ${name}`;
                return emailError ? `${done}, but the email failed: ${emailError}` : done;
              })
            }
            onReject={(reason, note) =>
              void decide(async () => {
                const name = `${current.student.first_name} ${current.student.last_name}`;
                const { emailError } = await setStatus(
                  current,
                  "not_started",
                  note ? `${REASON_LABEL[reason]}. ${note}` : REASON_LABEL[reason]
                );
                return emailError
                  ? `Sent ${short(current.code)} back for ${name}, but the email failed: ${emailError}`
                  : `Rejected ${short(current.code)} and emailed ${name}`;
              })
            }
          />
        </div>
      ) : null}
    </>
  );
}

function ReviewPanel({
  item,
  onApprove,
  onReject,
}: {
  item: QueueItem;
  onApprove: () => void;
  onReject: (reason: RejectReason, note: string) => void;
}) {
  const { student, code } = item;
  const first = student.first_name;
  const fileId = student.clearances[code].box_file_id;
  const boxUrl = fileId ? `${BOX_URL}file/${fileId}` : BOX_URL;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<RejectReason>("wrong");
  const [note, setNote] = useState("");
  const canReject = reason !== "other" || note.trim().length > 0;

  useHotkey("a", onApprove, !rejecting);
  useHotkey("r", () => setRejecting(true), !rejecting);
  useHotkey("o", () => window.open(boxUrl, "_blank", "noreferrer"));
  // From the note field, the form's own key handler cancels instead.
  useHotkey("Escape", () => setRejecting(false), rejecting);

  return (
    <Card id="review" className="review">
      <div className="review__head">
        <div className="review__who">
          <IconTile size="lg">
            <FileText strokeWidth={1.75} />
          </IconTile>
          <div>
            <p className="muted">
              {student.courses.map((c) => c.name).join(", ") || "No course"}
            </p>
            <h2 className="review__title display">
              {first} {student.last_name} · {short(code)}
            </h2>
          </div>
        </div>
        <ButtonAnchor
          variant="secondary"
          href={boxUrl}
          target="_blank"
          rel="noreferrer"
          icon={<ExternalLink />}
          keys={["O"]}
        >
          Open in Box
        </ButtonAnchor>
      </div>

      <dl className="facts">
        <div>
          <dt>File in Box</dt>
          <dd className="mono">
            {FILE[code]}.pdf
            {!fileId && <span className="muted"> (run Sync to roster to link it)</span>}
          </dd>
        </div>
        <div>
          <dt>Document</dt>
          <dd>{short(code)}</dd>
        </div>
        <div>
          <dt>Student folder</dt>
          <dd className="mono">
            {student.last_name.toUpperCase()}_{first.toUpperCase()}
            {student.pennkey && `_${student.pennkey}`}
          </dd>
        </div>
        <div>
          <dt>Email</dt>
          <dd>{student.email}</dd>
        </div>
      </dl>

      <div className="review__docs">
        <span className="subtle">All of {first}'s documents</span>
        <div className="doc-chips">
          {CLEARANCES.filter(({ code: c }) => student.clearances[c].required).map(
            ({ code: c, short: label }) => (
              <span key={c} className={`pill pill--${student.clearances[c].status}`}>
                {label}: {STATUS_TEXT[student.clearances[c].status]}
              </span>
            )
          )}
        </div>
      </div>

      {!rejecting ? (
        <div className="review__actions">
          <Button icon={<Check />} keys={["A"]} onClick={onApprove}>
            Approve
          </Button>
          <Button
            variant="secondary"
            icon={<X />}
            keys={["R"]}
            onClick={() => setRejecting(true)}
          >
            Reject
          </Button>
        </div>
      ) : (
        <form
          className="reject"
          onSubmit={(event) => {
            event.preventDefault();
            if (canReject) onReject(reason, note.trim());
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setRejecting(false);
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && canReject) {
              event.preventDefault();
              onReject(reason, note.trim());
            }
          }}
        >
          <div className="field">
            <span className="field__label">Why is it being rejected?</span>
            <Segmented
              label="Reason"
              value={reason}
              onChange={setReason}
              options={(Object.keys(REASON_LABEL) as RejectReason[]).map((value) => ({
                value,
                label: REASON_LABEL[value],
              }))}
            />
          </div>
          <Field
            label={reason === "other" ? "Note to student" : "Note to student (optional)"}
            htmlFor="reject-note"
          >
            <Textarea
              id="reject-note"
              autoFocus
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={`For example: upload the full ${short(code)} result, not the receipt.`}
            />
          </Field>
          <div className="callout" style={{ marginTop: 0 }}>
            <Info />
            <span>
              {first} is emailed this reason and the document goes back to "Not started".
              The file in Box is not changed.
            </span>
          </div>
          <div className="row">
            <Button
              type="submit"
              variant="danger"
              keys={[MOD, "↩"]}
              disabled={!canReject}
            >
              Reject and email student
            </Button>
            <Button
              variant="secondary"
              keys={["Esc"]}
              onClick={() => setRejecting(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
