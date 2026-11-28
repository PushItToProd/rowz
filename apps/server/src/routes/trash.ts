import { zValidator } from "@hono/zod-validator";
import { spreadsheetParam } from "@spreadsheet-app/shared";
import { Hono } from "hono";
import { onInvalid, type Env } from "../http";

/**
 * The caller's trash: the spreadsheets they own that were deleted.
 * `DELETE /spreadsheets/:spreadsheetId` puts a spreadsheet here.
 */
export function trashRoutes() {
  return new Hono<Env>()
    .get("/", async (c) => c.json(await c.var.repository.listTrash()))
    .post(
      "/:spreadsheetId/restore",
      zValidator("param", spreadsheetParam, onInvalid),
      async (c) => {
        await c.var.repository.restoreSpreadsheet(c.req.valid("param").spreadsheetId);
        return c.body(null, 204);
      },
    )
    .delete("/:spreadsheetId", zValidator("param", spreadsheetParam, onInvalid), async (c) => {
      await c.var.repository.deleteForever(c.req.valid("param").spreadsheetId);
      return c.body(null, 204);
    })
    .delete("/", async (c) => c.json({ deleted: await c.var.repository.emptyTrash() }));
}
