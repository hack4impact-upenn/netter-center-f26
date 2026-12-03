import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { inspectBoxConfiguration } from "../integrations/box/config";
import { createBoxConnectionService } from "../integrations/box/connection-service";
import { createBoxOAuth } from "../integrations/box/oauth";
import {
  BoxListingError,
  readPageRequest,
  type FolderPage,
} from "../integrations/box/listing-contract";
import {
  createListingWorkerClient,
  inspectListingWorker,
} from "../integrations/box/listing-worker-client";
import { BoxStore } from "../integrations/box/store";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { planBoxSync, type BoxStudentFolder } from "../students/box-sync";
import { listSyncTargets, setBoxFileId, setClearanceStatus } from "../students/store";
import type { AppEnv } from "../types";

type Service = ReturnType<typeof createBoxConnectionService>;
type Overview = {
  folderId: string;
  folderName: string;
  students: (BoxStudentFolder & { folderId: string })[];
};
const CALLBACK = "/api/box/oauth/callback";
const STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const resultMessage = {
  connected: "Box connected. You can close this tab.",
  denied: "Box authorization was declined. Return to the app to try again.",
  invalid_state:
    "This Box authorization attempt is invalid or expired. Start again in the app.",
  invalid_code: "Box rejected the authorization code. Start again in the app.",
  conflict:
    "The Box connection could not be saved. Check your connection in the app and try again.",
  unavailable: "Box authorization is temporarily unavailable. Start again in the app.",
} as const;

export function createBoxRoutes(
  setup: {
    service: Service;
    secureCookies: boolean;
    listFolder?: ReturnType<typeof createListingWorkerClient>;
  } | null,
  auth = requireAuth
) {
  const box = new Hono<AppEnv>();
  const cookieOptions = {
    path: "/",
    httpOnly: true,
    sameSite: "Lax" as const,
    secure: setup?.secureCookies,
  };
  const cookie = setup?.secureCookies ? "__Host-box_oauth_nonce" : "box_oauth_nonce";

  const responseHeaders = {
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
  box.use("*", async (c, next) => {
    for (const [key, value] of Object.entries(responseHeaders)) c.header(key, value);
    await next();
  });
  box.onError((_error, c) => {
    // OAuth and database exceptions can include credentials or request data.
    console.error("Box connection operation failed");
    return c.json({ error: "Box connection operation failed" }, 500, responseHeaders);
  });

  box.post("/connect", auth, async (c) => {
    if (!setup) return c.json({ error: "Box is unavailable" }, 503);
    if (c.req.raw.body !== null || new URL(c.req.url).search) {
      return c.json({ error: "Connect does not accept a body or query parameters" }, 400);
    }
    const sessionToken = c.req.header("Authorization")?.slice(7);
    if (!sessionToken) return c.json({ error: "Invalid session" }, 401);
    const attempt = await setup.service.start(c.get("userId"), sessionToken);
    if (!attempt) return c.json({ error: "Invalid or expired session" }, 401);
    setCookie(c, cookie, attempt.browserNonce, { ...cookieOptions, maxAge: 600 });
    return c.json({ authorizationUrl: attempt.authorizationUrl });
  });

  box.get("/oauth/callback", async (c) => {
    if (!setup) return c.text("Box is unavailable.", 503);
    const params = new URL(c.req.url).searchParams;
    const result = params.get("result");
    if (result && [...params].length === 1 && Object.hasOwn(resultMessage, result)) {
      const outcome = result as keyof typeof resultMessage;
      return c.text(
        resultMessage[outcome],
        outcome === "unavailable"
          ? 502
          : outcome === "conflict"
            ? 409
            : outcome === "invalid_state" || outcome === "invalid_code"
              ? 400
              : 200
      );
    }

    const state = params.get("state");
    const code = params.get("code");
    const error = params.get("error");
    const nonce = getCookie(c, cookie);
    if (
      !state ||
      !STATE_PATTERN.test(state) ||
      !nonce ||
      !STATE_PATTERN.test(nonce) ||
      ["state", "code", "error"].some((key) => params.getAll(key).length > 1) ||
      params.has("result") ||
      (error !== null
        ? error !== "access_denied" || code !== null
        : !code || !/^[\x21-\x7e]{1,2048}$/.test(code))
    ) {
      return c.text(resultMessage.invalid_state, 400);
    }

    const outcome = await setup.service.finish(state, nonce, code);
    if (outcome !== "invalid_state") deleteCookie(c, cookie, cookieOptions);
    return c.redirect(`${CALLBACK}?result=${outcome}`, 303);
  });

  box.get("/connection", auth, async (c) => {
    if (!setup) return c.json({ error: "Box is unavailable" }, 503);
    if (new URL(c.req.url).search)
      return c.json({ error: "Unexpected query parameters" }, 400);
    return c.json({ connection: await setup.service.status(c.get("userId")) });
  });

  box.delete("/connection", auth, async (c) => {
    if (!setup) return c.json({ error: "Box is unavailable" }, 503);
    if (c.req.raw.body !== null || new URL(c.req.url).search) {
      return c.json(
        { error: "Disconnect does not accept a body or query parameters" },
        400
      );
    }
    const result = await setup.service.disconnect(c.get("userId"));
    deleteCookie(c, cookie, cookieOptions);
    return c.json(result);
  });

  box.get("/folders/:folderId/files", auth, async (c) => {
    const params = new URL(c.req.url).searchParams;
    const limit = params.get("limit") ?? "100";
    const input = readPageRequest(
      c.req.param("folderId"),
      /^[1-9][0-9]{0,3}$/.test(limit) ? Number(limit) : NaN,
      params.get("marker") ?? undefined
    );
    if (
      !input ||
      [...params.keys()].some(
        (key) => !["limit", "marker"].includes(key) || params.getAll(key).length !== 1
      )
    ) {
      return c.json({ error: "Invalid folder ID or pagination parameters" }, 400);
    }
    if (!setup?.listFolder) {
      return c.json({ code: "unavailable", error: "Box listing is unavailable" }, 503);
    }

    const { service, listFolder } = setup;
    const fetchPage = async () => {
      const token = await service.folderListingToken(c.get("userId"), input.folderId);
      return listFolder(input, token);
    };
    try {
      const page = await fetchPage().catch((error: unknown) => {
        if (error instanceof BoxListingError && error.code === "token_rejected")
          return fetchPage();
        throw error;
      });
      return c.json({
        folderId: page.folderId,
        folderName: page.folderName,
        files: page.files,
        nextMarker: page.nextMarker,
      });
    } catch (error) {
      if (!(error instanceof BoxListingError)) throw error;
      const safe =
        error.code === "token_rejected" ? new BoxListingError("upstream") : error;
      if (safe.retryAfter !== undefined) c.header("Retry-After", safe.retryAfter);
      return c.json({ code: safe.code, error: safe.message }, safe.status);
    }
  });

  // One grant on a big folder covers the student folders inside it. The restricted
  // token minted for the granted folder is valid for its contents, so the exact-ID
  // grant check above still runs once, on the folder the caller asked for.
  const overviewRoute =
    (finish: (c: Context<AppEnv>, overview: Overview) => Promise<Response>) =>
    async (c: Context<AppEnv>) => {
      if (new URL(c.req.url).search) {
        return c.json({ error: "Unexpected query parameters" }, 400);
      }
      const root = readPageRequest(c.req.param("folderId"), 1000, undefined);
      if (!root) return c.json({ error: "Invalid folder ID" }, 400);
      if (!setup?.listFolder) {
        return c.json({ code: "unavailable", error: "Box listing is unavailable" }, 503);
      }

      const { service, listFolder } = setup;
      const listAll = async (folderId: string, token: string) => {
        const files: FolderPage["files"] = [];
        const folders: FolderPage["folders"] = [];
        let name = "";
        let marker: string | undefined;
        for (let pages = 0; pages < 20; pages++) {
          const page = await listFolder({ folderId, limit: 1000, marker }, token);
          name = page.folderName;
          files.push(...page.files);
          folders.push(...page.folders);
          if (!page.nextMarker) return { name, files, folders };
          marker = page.nextMarker;
        }
        throw new BoxListingError("upstream");
      };
      const run = async (token: string) => {
        const top = await listAll(root.folderId, token);
        const students: {
          folderId: string;
          folderName: string;
          files?: FolderPage["files"];
          error?: string;
        }[] = [];
        const subfolders = top.folders.slice(0, 500);
        for (let i = 0; i < subfolders.length; i += 5) {
          const batch = subfolders.slice(i, i + 5);
          const results = await Promise.all(
            batch.map(async (folder) => {
              try {
                const listing = await listAll(folder.id, token);
                return {
                  folderId: folder.id,
                  folderName: folder.name,
                  files: listing.files,
                };
              } catch (error) {
                if (error instanceof BoxListingError && error.code === "token_rejected")
                  throw error;
                return {
                  folderId: folder.id,
                  folderName: folder.name,
                  error: "Could not read this folder",
                };
              }
            })
          );
          students.push(...results);
        }
        return { folderId: root.folderId, folderName: top.name, students };
      };

      try {
        const mint = () => service.folderListingToken(c.get("userId"), root.folderId);
        const result = await mint()
          .then(run)
          .catch(async (error: unknown) => {
            if (error instanceof BoxListingError && error.code === "token_rejected")
              return run(await mint());
            throw error;
          });
        return finish(c, result);
      } catch (error) {
        if (!(error instanceof BoxListingError)) throw error;
        const safe =
          error.code === "token_rejected" ? new BoxListingError("upstream") : error;
        if (safe.retryAfter !== undefined) c.header("Retry-After", safe.retryAfter);
        return c.json({ code: safe.code, error: safe.message }, safe.status);
      }
    };

  box.get(
    "/folders/:folderId/overview",
    auth,
    overviewRoute(async (c, overview) => c.json(overview))
  );

  // Read the same folders, then reopen for review whatever a student has uploaded.
  box.post(
    "/folders/:folderId/sync",
    auth,
    requireAdmin,
    overviewRoute(async (c, overview) => {
      const plan = planBoxSync(await listSyncTargets(), overview.students);
      for (const link of plan.links) {
        await setBoxFileId(link.studentId, link.code, link.fileId);
      }
      for (const change of plan.changes) {
        await setClearanceStatus(
          change.studentId,
          change.code,
          "in_progress",
          `${change.file} found in Box, waiting for review`
        );
      }
      return c.json({
        updated: plan.changes.length,
        unmatchedFolders: plan.unmatched,
        ambiguousFolders: plan.ambiguous,
        unreadableFolders: plan.failed,
      });
    })
  );

  return box;
}

const settings = inspectBoxConfiguration();
const worker = inspectListingWorker();
const configured =
  settings.status === "ready"
    ? {
        service: createBoxConnectionService(
          new BoxStore({ encryptionKey: settings.config.tokenEncryptionKey }),
          createBoxOAuth(settings.config)
        ),
        secureCookies: settings.config.redirectUri.startsWith("https:"),
        listFolder: worker ? createListingWorkerClient(worker) : undefined,
      }
    : null;

export default createBoxRoutes(configured);
