import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { ApiError, del, get, post } from "../services/api";
import { Button, Card, Field, Input, useToast } from "./ui";

type Connection = { boxUserId: string; status: string } | null;
type BoxFile = {
  id: string;
  name: string;
  createdAt: string | null;
  modifiedAt: string | null;
};
type StudentFolder = {
  folderId: string;
  folderName: string;
  files?: BoxFile[];
  error?: string;
};
type Overview = { folderName: string; students: StudentFolder[] };

const REQUIRED = ["PCA.pdf", "PATCH.pdf", "FBI.pdf"];

/** "ZHAO_GRACE" -> "Grace Zhao" */
function studentName(folderName: string) {
  const [last, first] = folderName.split("_");
  if (!last || !first) return folderName;
  const title = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  return `${title(first)} ${title(last)}`;
}

function lastUpload(files: BoxFile[]) {
  const times = files
    .map((f) => Date.parse(f.modifiedAt ?? f.createdAt ?? ""))
    .filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)).toLocaleDateString() : "—";
}

const STATUS_TEXT: Record<string, string> = {
  active: "Connected",
  refreshing: "Refreshing",
  reconnect_required: "Reconnect needed",
};

function message(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong";
}

export function BoxConnection() {
  const toast = useToast();
  const [connection, setConnection] = useState<Connection>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [folderId, setFolderId] = useState("");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [listing, setListing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await get<{ connection: Connection }>("/api/box/connection");
      setConnection(res.connection);
      // Start with the folder from the last sync, without overwriting what is being typed.
      const last = await get<{ folderId: string }>("/api/box/sync-folder").catch(() => null);
      if (last) setFolderId((current) => current || last.folderId);
      setUnavailable(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) setUnavailable(true);
      else toast(message(err), "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function connect() {
    try {
      const { authorizationUrl } = await post<{ authorizationUrl: string }>(
        "/api/box/connect",
        undefined
      );
      window.open(authorizationUrl, "_blank", "noopener");
      toast("Finish signing in to Box in the new tab, then press Check now.");
    } catch (err) {
      toast(message(err), "error");
    }
  }

  async function disconnect() {
    try {
      await del("/api/box/connection");
      setConnection(null);
      setOverview(null);
    } catch (err) {
      toast(message(err), "error");
    }
  }

  async function sync() {
    setSyncing(true);
    try {
      const res = await post<{
        updated: number;
        unmatchedFolders: string[];
        ambiguousFolders: string[];
        unreadableFolders: string[];
      }>(`/api/box/folders/${encodeURIComponent(folderId.trim())}/sync`, undefined);
      const skipped = [
        ...res.unmatchedFolders,
        ...res.ambiguousFolders,
        ...res.unreadableFolders,
      ];
      toast(
        `${res.updated} document${res.updated === 1 ? "" : "s"} moved to the Review queue` +
          (skipped.length ? `. Skipped (no single match): ${skipped.join(", ")}` : "")
      );
    } catch (err) {
      toast(message(err), "error");
    } finally {
      setSyncing(false);
    }
  }

  async function listFiles(e: FormEvent) {
    e.preventDefault();
    setListError(null);
    setOverview(null);
    setListing(true);
    try {
      setOverview(
        await get<Overview>(
          `/api/box/folders/${encodeURIComponent(folderId.trim())}/overview`
        )
      );
    } catch (err) {
      setListError(message(err));
    } finally {
      setListing(false);
    }
  }

  return (
    <>
      <Card>
        <dl className="facts" style={{ margin: 0, border: 0, borderRadius: 16 }}>
          <div>
            <dt>Status</dt>
            <dd>
              {unavailable
                ? "Box isn't set up on the server"
                : loading
                  ? "Checking…"
                  : connection
                    ? (STATUS_TEXT[connection.status] ?? connection.status)
                    : "Not connected"}
            </dd>
          </div>
          {connection && (
            <div>
              <dt>Box account ID</dt>
              <dd className="mono">{connection.boxUserId}</dd>
            </div>
          )}
        </dl>
      </Card>
      <div className="row">
        <Button variant="secondary" icon={<RefreshCw />} onClick={() => void refresh()}>
          Check now
        </Button>
        {connection ? (
          <Button variant="ghost" onClick={() => void disconnect()}>
            Disconnect
          </Button>
        ) : (
          <Button disabled={unavailable} onClick={() => void connect()}>
            Connect Box
          </Button>
        )}
      </div>

      {connection && (
        <form onSubmit={listFiles}>
          <Field
            label="Shared student folder"
            htmlFor="box-folder"
            hint="The number at the end of the big folder's URL in Box. It must be granted first."
          >
            <Input
              id="box-folder"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              placeholder="Folder ID, e.g. 123456789"
            />
          </Field>
          <div className="row">
            <Button
              type="submit"
              variant="secondary"
              disabled={!folderId.trim() || listing}
            >
              {listing ? "Loading…" : "Load students"}
            </Button>
            <Button
              type="button"
              disabled={!folderId.trim() || syncing}
              onClick={() => void sync()}
            >
              {syncing ? "Syncing…" : "Sync to roster"}
            </Button>
          </div>
        </form>
      )}
      {listError && <p className="error">{listError}</p>}
      {overview && (
        <Card>
          <h3>{overview.folderName}</h3>
          {overview.students.length === 0 ? (
            <p>No student folders inside.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Student</th>
                    {REQUIRED.map((n) => (
                      <th key={n}>{n.replace(".pdf", "")}</th>
                    ))}
                    <th>Other files</th>
                    <th>Last upload</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.students.map((s) => {
                    const files = s.files ?? [];
                    const names = new Set(files.map((f) => f.name));
                    return (
                      <tr key={s.folderId}>
                        <td>{studentName(s.folderName)}</td>
                        {s.error ? (
                          <td colSpan={REQUIRED.length + 2}>{s.error}</td>
                        ) : (
                          <>
                            {REQUIRED.map((n) => (
                              <td key={n}>{names.has(n) ? "Met" : "Missing"}</td>
                            ))}
                            <td>
                              {files.filter((f) => !REQUIRED.includes(f.name)).length ||
                                "—"}
                            </td>
                            <td>{lastUpload(files)}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
