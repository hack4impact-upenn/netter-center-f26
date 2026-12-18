import type { createBoxConnectionService } from "./connection-service";
import { BoxListingError, type FolderPage } from "./listing-contract";
import type { createListingWorkerClient } from "./listing-worker-client";
import type { BoxStudentFolder } from "../../students/box-sync";

export type Overview = {
  folderId: string;
  folderName: string;
  students: (BoxStudentFolder & { folderId: string })[];
};

type Deps = {
  service: Pick<ReturnType<typeof createBoxConnectionService>, "folderListingToken">;
  listFolder: ReturnType<typeof createListingWorkerClient>;
};

/**
 * File and folder names under one granted folder. One grant on a big folder covers
 * the student folders inside it: the restricted token minted for it is valid for
 * its contents, so the grant check runs once, on the folder asked for.
 */
export async function readOverview(
  { service, listFolder }: Deps,
  userId: string,
  rootFolderId: string
): Promise<Overview> {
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
    const top = await listAll(rootFolderId, token);
    const students: Overview["students"] = [];
    const subfolders = top.folders.slice(0, 500);
    for (let i = 0; i < subfolders.length; i += 5) {
      const results = await Promise.all(
        subfolders.slice(i, i + 5).map(async (folder) => {
          try {
            const listing = await listAll(folder.id, token);
            return { folderId: folder.id, folderName: folder.name, files: listing.files };
          } catch (error) {
            if (error instanceof BoxListingError && error.code === "token_rejected") throw error;
            return { folderId: folder.id, folderName: folder.name, error: "Could not read this folder" };
          }
        })
      );
      students.push(...results);
    }
    return { folderId: rootFolderId, folderName: top.name, students };
  };
  const mint = () => service.folderListingToken(userId, rootFolderId);
  return mint()
    .then(run)
    .catch(async (error: unknown) => {
      if (error instanceof BoxListingError && error.code === "token_rejected") return run(await mint());
      throw error;
    });
}
