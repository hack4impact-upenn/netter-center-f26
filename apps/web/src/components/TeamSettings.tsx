import { useCallback, useEffect, useState, type FormEvent } from "react";
import { del, get, post } from "../services/api";
import { Badge, Button, Field, Input, useToast } from "./ui";

type Course = { id: string; name: string };
type Member = {
  id: string;
  email: string;
  name: string | null;
  role: "admin" | "ta";
  courses: Course[];
};

export function TeamSettings() {
  const toast = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = useCallback(
    (e: unknown) => toast(e instanceof Error ? e.message : "Something went wrong", "error"),
    [toast]
  );
  const load = useCallback(
    () =>
      get<{ members: Member[]; courses: Course[] }>("/api/team")
        .then((res) => {
          setMembers(res.members);
          setCourses(res.courses);
        })
        .catch(fail),
    [fail]
  );
  useEffect(() => void load(), [load]);

  async function invite(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLink(null);
    try {
      const res = await post<{ emailed: boolean; link?: string }>("/api/team/invite", {
        email,
        name,
        courseIds: picked,
      });
      if (res.link) setLink(res.link);
      toast(res.emailed ? `Invite sent to ${email}` : "The email failed. Copy the link below.");
      setEmail("");
      setName("");
      setPicked([]);
      await load();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(member: Member) {
    if (!confirm(`Remove ${member.email}?`)) return;
    try {
      await del(`/api/team/${member.id}`);
      await load();
    } catch (err) {
      fail(err);
    }
  }

  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Courses</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {members.map((person) => (
              <tr key={person.id}>
                <td>
                  <div className="cell-primary">{person.name || person.email}</div>
                  {person.name && <div className="cell-secondary">{person.email}</div>}
                </td>
                <td>
                  <Badge tone={person.role === "admin" ? "blue" : "neutral"}>
                    {person.role === "admin" ? "Admin" : "TA"}
                  </Badge>
                </td>
                <td className="muted">
                  {person.role === "admin"
                    ? "All"
                    : person.courses.map((c) => c.name).join(", ") || "None"}
                </td>
                <td className="align-right">
                  {person.role === "ta" && (
                    <Button size="sm" variant="ghost" onClick={() => void remove(person)}>
                      Remove
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form className="team-invite" onSubmit={invite}>
        <div className="team-invite__row">
        <Field
          label="TA email"
          htmlFor="ta-email"
          hint="Inviting an existing TA again replaces their classes and sends a new password link."
        >
          <Input
            id="ta-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Name (optional)" htmlFor="ta-name">
          <Input id="ta-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        </div>
        <div className="field">
          <span className="field__label">Classes</span>
          {courses.length === 0 && <span className="muted">Import a roster first.</span>}
          <div className="course-picks">
          {courses.map((course) => (
            <label key={course.id} className="checkbox">
              <input
                type="checkbox"
                checked={picked.includes(course.id)}
                onChange={(e) =>
                  setPicked((ids) =>
                    e.target.checked ? [...ids, course.id] : ids.filter((id) => id !== course.id)
                  )
                }
              />{" "}
              {course.name}
            </label>
          ))}
          </div>
        </div>
        <div className="team-invite__actions">
          <Button type="submit" disabled={busy || !email || picked.length === 0}>
            Send invite
          </Button>
        </div>
      </form>
      {link && <p className="mono">{link}</p>}
    </>
  );
}
