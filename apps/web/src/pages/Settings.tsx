import type { ReactNode } from "react";
import { BoxConnection } from "../components/BoxConnection";
import { TeamSettings } from "../components/TeamSettings";
import { ReplyTo } from "../components/ReplyTo";
import { AutoReminders } from "../components/AutoReminders";
import {
  CORE_DOCS,
  DOCS,
  EXTRA_DOCS,
} from "../lib/clearance";
import { PageHeader } from "../components/ui";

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
        description="Which documents each student needs. These rules apply automatically from the roster."
      >
        <ul className="rules">
          <li>
            Everyone needs {CORE_DOCS.map((d) => DOCS[d].short).join(", ")}.
          </li>
          <li>
            International students file the {DOCS.affidavit.name} instead of those three.
          </li>
          <li>School of Nursing and medical school volunteers don't need those three.</li>
          <li>
            {EXTRA_DOCS.map((d) => DOCS[d].name).join(" and ")} are needed only by students
            who work in a partner afterschool program.
          </li>
        </ul>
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
