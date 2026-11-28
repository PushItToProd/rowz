import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { noteChange } from "../../changes";
import { spreadsheets } from "../../db/schema";
import { notFound } from "../../errors";
import { authorize, lockSpreadsheetRow } from "./context";
import type { RepositoryContext } from "./context";
import type { TrashedSpreadsheet } from "./records";

/**
 * Moves a spreadsheet to the trash. It keeps everything it holds, and no one
 * can open it until its owner restores it or deletes it for good.
 */
export async function trashSpreadsheet(
  ctx: RepositoryContext,
  spreadsheetId: string,
): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    // Waits for a change in progress, which would otherwise finish on a spreadsheet in the trash.
    await lockSpreadsheetRow(tx, spreadsheetId);
    await ctx.within(tx).repository.findSpreadsheet(spreadsheetId, "own");
    await tx
      .update(spreadsheets)
      .set({ deletedAt: sql`now()` })
      .where(eq(spreadsheets.id, spreadsheetId));
  });
  // Sessions that have it open learn that it is gone.
  noteChange(spreadsheetId);
}

/** The spreadsheets in the trash that the caller owns, most recently deleted first. */
export async function listTrash(ctx: RepositoryContext): Promise<TrashedSpreadsheet[]> {
  return ctx.db
    .select({
      id: spreadsheets.id,
      name: spreadsheets.name,
      updatedAt: spreadsheets.updatedAt,
      // Never null here: the join keeps only spreadsheets in the trash.
      deletedAt: sql<Date>`${spreadsheets.deletedAt}`.mapWith(spreadsheets.deletedAt),
    })
    .from(spreadsheets)
    .innerJoin(ctx.trashAccess, ctx.granted(ctx.trashAccess))
    .where(eq(ctx.trashAccess.role, "owner"))
    .orderBy(desc(spreadsheets.deletedAt), desc(spreadsheets.updatedAt));
}

/** Finds a spreadsheet in the trash. Only its owner may restore it or delete it. */
async function findTrashed(ctx: RepositoryContext, spreadsheetId: string): Promise<void> {
  const [row] = await ctx.db
    .select({ id: spreadsheets.id, role: ctx.trashAccess.role })
    .from(spreadsheets)
    .innerJoin(ctx.trashAccess, ctx.granted(ctx.trashAccess))
    .where(eq(spreadsheets.id, spreadsheetId));
  authorize(row, "own", "Document in the trash");
}

/** Takes a spreadsheet out of the trash, back where it was in each person's list. */
export async function restoreSpreadsheet(
  ctx: RepositoryContext,
  spreadsheetId: string,
): Promise<void> {
  await findTrashed(ctx, spreadsheetId);
  const restored = await ctx.db
    .update(spreadsheets)
    .set({ deletedAt: null })
    .where(and(eq(spreadsheets.id, spreadsheetId), isNotNull(spreadsheets.deletedAt)))
    .returning({ id: spreadsheets.id });
  if (restored.length === 0) throw notFound("Document in the trash");
}

/** Deletes a spreadsheet in the trash and everything it holds. Nothing can bring it back. */
export async function deleteForever(ctx: RepositoryContext, spreadsheetId: string): Promise<void> {
  await findTrashed(ctx, spreadsheetId);
  const deleted = await ctx.db
    .delete(spreadsheets)
    .where(and(eq(spreadsheets.id, spreadsheetId), isNotNull(spreadsheets.deletedAt)))
    .returning({ id: spreadsheets.id });
  if (deleted.length === 0) throw notFound("Document in the trash");
}

/** Deletes every spreadsheet in the trash that the caller owns, and says how many. */
export async function emptyTrash(ctx: RepositoryContext): Promise<number> {
  const owned = await ctx.repository.listTrash();
  if (owned.length === 0) return 0;
  const deleted = await ctx.db
    .delete(spreadsheets)
    .where(
      and(
        inArray(
          spreadsheets.id,
          owned.map(({ id }) => id),
        ),
        isNotNull(spreadsheets.deletedAt),
      ),
    )
    .returning({ id: spreadsheets.id });
  return deleted.length;
}
