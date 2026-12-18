import { useState, type FormEvent } from "react";
import { post } from "../services/api";
import { Button, Card, Field, Input, Select, useToast } from "./ui";

const TEXT = [
  ["first_name", "First name", true],
  ["last_name", "Last name", true],
  ["email", "Email", true],
  ["pennkey", "PennKey (optional)", false],
  ["courses", "Courses (separate with ;)", false],
  ["programs", "Programs (separate with ;)", false],
] as const;

const FLAGS = [
  ["works_in_partner_afterschool", "Works in a partner afterschool program"],
  ["is_international", "International student"],
  ["in_sdp", "In SDP"],
] as const;

const EMPTY = { school: "other", position_type: "volunteer" } as Record<string, string>;

export function AddStudent({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await post("/api/students", form);
      toast(`Added ${form.first_name} ${form.last_name}`);
      onDone();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add the student", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form className="card__body add-student" onSubmit={submit}>
        {TEXT.map(([key, label, required]) => (
          <Field key={key} label={label} htmlFor={`add-${key}`}>
            <Input
              id={`add-${key}`}
              type={key === "email" ? "email" : "text"}
              required={required}
              value={form[key] ?? ""}
              onChange={(e) => set(key, e.target.value)}
            />
          </Field>
        ))}
        <Field label="School" htmlFor="add-school">
          <Select id="add-school" value={form.school} onChange={(e) => set("school", e.target.value)}>
            <option value="other">Other</option>
            <option value="SON">SON</option>
            <option value="PSOM">PSOM</option>
          </Select>
        </Field>
        <Field label="Position" htmlFor="add-position">
          <Select
            id="add-position"
            value={form.position_type}
            onChange={(e) => set("position_type", e.target.value)}
          >
            <option value="volunteer">Volunteer</option>
            <option value="paid">Paid</option>
          </Select>
        </Field>
        <div className="add-student__flags">
          {FLAGS.map(([key, label]) => (
            <label key={key} className="checkbox">
              <input
                type="checkbox"
                checked={form[key] === "true"}
                onChange={(e) => set(key, String(e.target.checked))}
              />{" "}
              {label}
            </label>
          ))}
        </div>
        <div className="add-student__actions">
          <Button type="submit" disabled={busy}>
            Save student
          </Button>
        </div>
      </form>
    </Card>
  );
}
