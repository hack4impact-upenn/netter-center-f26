import type { ReactNode } from "react";
import { useClearance } from "../state/clearance";
import { BoxConnection } from "../components/BoxConnection";
import { TeamSettings } from "../components/TeamSettings";
import { ReplyTo } from "../components/ReplyTo";
import { AutoReminders } from "../components/AutoReminders";
import {
  CORE_DOCS,
  DOCS,
  EXTRA_DOCS,
} from "../lib/clearance";
import {
  PageHeader,
  Switch,
} from "../components/ui";

function Setting({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="setting">
      <div className="setting__label">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="setting__body">{children}</div>
    </section>
  );
}

export default function Settings() {
  const { courses, toggleExtraDoc, students } = useClearance();

  return (
    <>
      <PageHeader
        title="Settings"
        description="Reminders, the Box connection, and who needs what."
      />

      <Setting
        title="Reminder emails"
        description="A blast to every student who still has documents missing or rejected."
      >
        <AutoReminders />
        <ReplyTo />
      </Setting>

      <Setting
        title="Box connection"
        description="One dedicated reader account lists folder and file names. It can't open or download documents."
      >
        <BoxConnection />
      </Setting>

      <Setting
        title="Required documents"
        description={
          <>
            Everyone needs {CORE_DOCS.map((d) => DOCS[d].short).join(", ")}. International
            students without an SSN file the {DOCS.affidavit.name} instead. Turn on what
            each course adds.
          </>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Course</th>
                {EXTRA_DOCS.map((doc) => (
                  <th key={doc}>{DOCS[doc].name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {courses.map((course) => (
                <tr key={course.id}>
                  <td>
                    <div className="cell-primary">{course.name}</div>
                    <div className="cell-secondary">
                      {course.program} ·{" "}
                      {students.filter((s) => s.courseId === course.id).length} students
                    </div>
                  </td>
                  {EXTRA_DOCS.map((doc) => (
                    <td key={doc}>
                      <Switch
                        label={`${course.name} requires ${DOCS[doc].name}`}
                        checked={course.extraDocs.includes(doc)}
                        onChange={() => toggleExtraDoc(course.id, doc)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Setting>

      <Setting
        title="Team"
        description="Admins approve documents. TAs and program directors see upload status for their own courses only."
      >
        <TeamSettings />
      </Setting>
    </>
  );
}
