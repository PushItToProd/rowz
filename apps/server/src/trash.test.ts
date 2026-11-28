import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DocumentList, Snapshot, TrashedSpreadsheet } from "./app";
import { spreadsheets } from "./db/schema";
import {
  cellsBody,
  createSpreadsheet,
  readSnapshot,
  startTestServer,
  type TestServer,
  type TestUser,
} from "./testing";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server.close());

type Trashed = Omit<TrashedSpreadsheet, "updatedAt" | "deletedAt"> & {
  updatedAt: string;
  deletedAt: string;
};

const listed = async (user: TestUser): Promise<string[]> =>
  (await user.json<DocumentList>("GET", "/spreadsheets")).documents.map(({ name }) => name);

const trash = (user: TestUser): Promise<Trashed[]> => user.json<Trashed[]>("GET", "/trash");

async function stored(id: string): Promise<boolean> {
  const rows = await server.db
    .select({ id: spreadsheets.id })
    .from(spreadsheets)
    .where(eq(spreadsheets.id, id));
  return rows.length > 0;
}

describe("deleting a document", () => {
  it("moves it to the trash, where nothing can open it, and keeps what it holds", async () => {
    const owner = await server.signUp("Owner");
    const document = await createSpreadsheet(owner, "Budget");
    const table = document.tables[0]!;
    await owner.json("PUT", `/tables/${table.id}/cells`, cellsBody({ A1: "kept" }));
    await createSpreadsheet(owner, "Other");

    await owner.json("DELETE", `/spreadsheets/${document.id}`, undefined, 204);

    expect(await listed(owner)).toEqual(["Other"]);
    expect(await trash(owner)).toEqual([
      {
        id: document.id,
        name: "Budget",
        updatedAt: expect.any(String),
        deletedAt: expect.any(String),
      },
    ]);
    await owner.json("GET", `/spreadsheets/${document.id}`, undefined, 404);
    await owner.json("PUT", `/tables/${table.id}/cells`, cellsBody({ A1: "lost" }), 404);
    await owner.json("POST", `/spreadsheets/${document.id}/copy`, undefined, 404);
    await owner.json("DELETE", `/spreadsheets/${document.id}`, undefined, 404);
    expect(await owner.json("GET", "/search?q=kept")).toEqual([]);
    expect(await stored(document.id)).toBe(true);
  });

  it("restores it with its contents and its folder", async () => {
    const owner = await server.signUp("Owner");
    const document = await createSpreadsheet(owner, "Budget");
    const table = document.tables[0]!;
    await owner.json("PUT", `/tables/${table.id}/cells`, cellsBody({ A1: "kept" }));
    const folder = await owner.json<{ id: string }>("POST", "/folders", { name: "Money" }, 201);
    await owner.json("PUT", `/spreadsheets/${document.id}/folder`, { folderId: folder.id }, 204);
    const before = await owner.json<Snapshot>("GET", `/spreadsheets/${document.id}`);

    await owner.json("DELETE", `/spreadsheets/${document.id}`, undefined, 204);
    await owner.json("POST", `/trash/${document.id}/restore`, undefined, 204);

    expect(await trash(owner)).toEqual([]);
    expect((await owner.json<DocumentList>("GET", "/spreadsheets")).documents).toMatchObject([
      { id: document.id, folderId: folder.id },
    ]);
    expect(await owner.json<Snapshot>("GET", `/spreadsheets/${document.id}`)).toEqual(before);
    await owner.json("PUT", `/tables/${table.id}/cells`, cellsBody({ A2: "editable" }));
  });

  it("refuses to restore or delete for good a document that is not in the trash", async () => {
    const owner = await server.signUp("Owner");
    const document = await createSpreadsheet(owner, "Budget");
    await owner.json("POST", `/trash/${document.id}/restore`, undefined, 404);
    await owner.json("DELETE", `/trash/${document.id}`, undefined, 404);
    expect(await listed(owner)).toEqual(["Budget"]);
  });
});

describe("deleting for good", () => {
  it("removes one document from the trash and the database", async () => {
    const owner = await server.signUp("Owner");
    const gone = await createSpreadsheet(owner, "Gone");
    const kept = await createSpreadsheet(owner, "Kept");
    await owner.json("DELETE", `/spreadsheets/${gone.id}`, undefined, 204);
    await owner.json("DELETE", `/spreadsheets/${kept.id}`, undefined, 204);

    await owner.json("DELETE", `/trash/${gone.id}`, undefined, 204);

    expect((await trash(owner)).map(({ name }) => name)).toEqual(["Kept"]);
    expect(await stored(gone.id)).toBe(false);
    await owner.json("POST", `/trash/${gone.id}/restore`, undefined, 404);
  });

  it("empties only the caller's trash", async () => {
    const owner = await server.signUp("Owner");
    const other = await server.signUp("Other");
    const first = await createSpreadsheet(owner, "First");
    const second = await createSpreadsheet(owner, "Second");
    await createSpreadsheet(owner, "Open");
    const theirs = await createSpreadsheet(other, "Theirs");
    for (const id of [first.id, second.id]) {
      await owner.json("DELETE", `/spreadsheets/${id}`, undefined, 204);
    }
    await other.json("DELETE", `/spreadsheets/${theirs.id}`, undefined, 204);

    expect(await owner.json("DELETE", "/trash")).toEqual({ deleted: 2 });

    expect(await trash(owner)).toEqual([]);
    expect(await listed(owner)).toEqual(["Open"]);
    expect((await trash(other)).map(({ name }) => name)).toEqual(["Theirs"]);
    expect(await owner.json("DELETE", "/trash")).toEqual({ deleted: 0 });
  });
});

describe("a document shared with others", () => {
  it("is closed to them while in the trash, and only the owner sees and acts on the trash", async () => {
    const owner = await server.signUp("Owner");
    const editor = await server.signUp("Editor");
    const viewer = await server.signUp("Viewer");
    const stranger = await server.signUp("Stranger");
    const document = await createSpreadsheet(owner, "Shared");
    for (const [user, role] of [
      [editor, "editor"],
      [viewer, "viewer"],
    ] as const) {
      await owner.json("PUT", `/spreadsheets/${document.id}/members`, { email: user.email, role });
    }

    await editor.json("DELETE", `/spreadsheets/${document.id}`, undefined, 403);
    await owner.json("DELETE", `/spreadsheets/${document.id}`, undefined, 204);

    for (const user of [editor, viewer]) {
      expect(await listed(user)).toEqual([]);
      expect(await trash(user)).toEqual([]);
      await user.json("GET", `/spreadsheets/${document.id}`, undefined, 404);
    }
    // The members' role still says what they would get back, so they learn it is the owner's to restore.
    for (const [user, status] of [
      [editor, 403],
      [viewer, 403],
      [stranger, 404],
    ] as const) {
      await user.json("POST", `/trash/${document.id}/restore`, undefined, status);
      await user.json("DELETE", `/trash/${document.id}`, undefined, status);
    }
    expect(await stranger.json("DELETE", "/trash")).toEqual({ deleted: 0 });
    expect(await stored(document.id)).toBe(true);

    await owner.json("POST", `/trash/${document.id}/restore`, undefined, 204);
    expect((await readSnapshot(viewer, document.id)).role).toBe("viewer");
    expect(await listed(editor)).toEqual(["Shared"]);
  });
});
