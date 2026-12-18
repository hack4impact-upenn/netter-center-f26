import { useEffect, useState, type FormEvent } from "react";
import { get, put } from "../services/api";
import { Button, Field, Input, useToast } from "./ui";

/** The compliance address that replies go to. */
export function ReplyTo() {
  const toast = useToast();
  const [value, setValue] = useState("");

  useEffect(() => {
    get<{ replyTo: string }>("/api/settings/contact")
      .then((res) => setValue(res.replyTo))
      .catch(() => toast("Couldn't load the reply address", "error"));
  }, [toast]);

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await put("/api/settings/contact", { replyTo: value });
      toast("Saved");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Save failed", "error");
    }
  }

  return (
    <form onSubmit={save}>
      <Field
        label="Replies go to"
        htmlFor="reply-to"
        hint="Emails are sent from the Center's sender account, with replies routed to this address."
      >
        <Input id="reply-to" type="email" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      <Button type="submit" size="sm" variant="secondary">
        Save
      </Button>
    </form>
  );
}
