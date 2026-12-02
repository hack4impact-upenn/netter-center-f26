import { describe, expect, it } from "bun:test";
import { createMiddleware } from "hono/factory";
import {
  BoxListingError,
  type FolderPage,
} from "../../integrations/box/listing-contract";
import type { AppEnv } from "../../types";
import { createBoxRoutes } from "../box";

const auth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.req.header("Authorization")) return c.json({ error: "no" }, 401);
  c.set("userId", "u1");
  await next();
});

const file = (id: string, name: string) => ({
  id,
  name,
  createdAt: null,
  modifiedAt: null,
});

function build(pages: Record<string, Partial<FolderPage>>, granted = true) {
  const tokens: string[] = [];
  const service = {
    folderListingToken: async () => {
      if (!granted) throw new BoxListingError("not_found");
      return "restricted-token";
    },
  };
  const listFolder = async (
    input: { folderId: string },
    token: string
  ): Promise<FolderPage> => {
    tokens.push(token);
    const page = pages[input.folderId];
    if (!page) throw new BoxListingError("not_found");
    return {
      folderId: input.folderId,
      folderName: `Folder ${input.folderId}`,
      files: [],
      folders: [],
      nextMarker: null,
      ...page,
    };
  };
  const app = createBoxRoutes(
    { service, secureCookies: false, listFolder } as never,
    auth
  );
  return { app, tokens };
}

const headers = { Authorization: "Bearer x" };

describe("GET /folders/:id/overview", () => {
  it("lists each student folder with its files using one restricted token", async () => {
    const { app, tokens } = build({
      "100": {
        folderName: "Netter Center Test",
        folders: [
          { id: "201", name: "ZHAO_GRACE" },
          { id: "202", name: "SMITH_JOHN" },
        ],
        files: [file("9", "ignored-top-level.pdf")],
      },
      "201": { files: [file("1", "PCA.pdf"), file("2", "PATCH.pdf")] },
      "202": { files: [] },
    });
    const res = await app.request("/folders/100/overview", { headers });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      folderId: "100",
      folderName: "Netter Center Test",
      students: [
        {
          folderId: "201",
          folderName: "ZHAO_GRACE",
          files: [file("1", "PCA.pdf"), file("2", "PATCH.pdf")],
        },
        { folderId: "202", folderName: "SMITH_JOHN", files: [] },
      ],
    });
    expect(new Set(tokens)).toEqual(new Set(["restricted-token"]));
  });

  it("reports a student folder it cannot read without failing the rest", async () => {
    const { app } = build({
      "100": {
        folders: [
          { id: "201", name: "A_B" },
          { id: "202", name: "C_D" },
        ],
      },
      "201": { files: [file("1", "PCA.pdf")] },
    });
    const body = (await (
      await app.request("/folders/100/overview", { headers })
    ).json()) as {
      students: { folderName: string; error?: string }[];
    };
    expect(body.students[0]?.error).toBeUndefined();
    expect(body.students[1]?.error).toBe("Could not read this folder");
  });

  it("requires a session", async () => {
    const { app } = build({ "100": {} });
    expect((await app.request("/folders/100/overview")).status).toBe(401);
  });

  it("returns 404 when the folder is not granted", async () => {
    const { app } = build({ "100": {} }, false);
    expect((await app.request("/folders/100/overview", { headers })).status).toBe(404);
  });

  it("rejects an invalid folder ID", async () => {
    const { app } = build({});
    expect((await app.request("/folders/abc/overview", { headers })).status).toBe(400);
  });
});
