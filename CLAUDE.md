# rowz

A Rows-style spreadsheet: pages, tables, formulas, and formulas that describe side effects run by buttons. [README.md](README.md) covers the formula language, the architecture, and configuration.

## Project stage

rowz is a proof of concept. One person uses it, on their own machine. Features that make it more useful come before hardening for several users, hostile input, or a deployed server.

This applies when you are asked to review the code or the project, or to suggest priorities:

- Report every problem you find, including one that matters only with several users or hostile input. The project's stage changes the priority a finding gets, not whether you report it.
- Rank high a bug that one person would hit in ordinary use, and a design flaw that would make much later work harder.
- Rank low a race between simultaneous editors, abuse by a hostile user, a deployment concern, and a bug that needs unlikely input. These go in `todo.md` under "Before sharing with others".

The author sets priorities. When the author gives a task that is hardening work, do it without questioning its priority.

## Decision records

The decision records say why rowz works the way it does, so that later work does not undo a choice by accident or reargue it. They are not a list of permissions. Which file an entry is in says who has looked at it. Its standing says how firmly it holds.

[AGENT_DECISIONS.md](AGENT_DECISIONS.md) holds choices an agent made that the author has not seen. It is where the author looks to learn what agents decided. [DECISIONS.md](DECISIONS.md) holds decisions the author made, and agent choices the author has seen. Add an entry to it only for a decision the author stated or confirmed.

Each entry has a line `**Standing.**` with one of three values:

| Standing | Meaning                                                                                | What an agent does                                                                                |
| -------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Rule     | The author is committed to it. It is part of what rowz is.                             | Follows it. When a task conflicts with it, stops and says so before changing anything.            |
| Default  | How rowz works now. The author finds it acceptable, or has not looked.                 | Builds on it. Changes it when a task gives a reason, without asking first, and updates the entry. |
| Stopgap  | Known to be thin or wrong, and kept to move on. Its entry says what should replace it. | Builds on it, and avoids work that would make it harder to replace.                               |

An entry with no standing is a Default.

- **An agent's choice is a Default,** or a Stopgap when the agent knows it is one. It is safe to build on. Only the author makes a Rule.
- **The author's review moves an entry to `DECISIONS.md` and keeps its standing** unless the author names another. "That seems fine" is a Default the author has seen, and is not an endorsement. Move the entry whole, and change only its standing and the sentence that says who decided.
- **A decision by the author is also a Default** unless the author says it is a Rule. The author often decides something to keep the first version simple.
- **Ask for a review only when a choice is expensive to undo:** a database schema, the file format, what a formula means, or the contract of a route. Add an `Author` item to `todo.md` for such a choice. A label, a layout, or the wording of a menu gets an entry and no item.
- **A Rule also appears where the rules are stated:** under "Design rules" below, or in [docs/design/](docs/design/README.md). The entry in `DECISIONS.md` holds the reasoning.

## Design guidance

[docs/design/](docs/design/README.md) records how the author wants rowz to behave, look, and read. Read its README before feature work, [ui.md](docs/design/ui.md) before changing `apps/web`, [writing.md](docs/design/writing.md) before writing any text a person sees, and [formula-language.md](docs/design/formula-language.md) before changing a function or syntax. A reviewer checks a change against them.

The rules agents break most often:

- **No interface drawn by the browser.** No `alert`, `confirm`, `prompt`, `title` attribute, new `<select>`, or validation bubble. Use `useDialog()`, `ContextMenu.vue`, `NoticeMessage.vue`, and the popover in `CellError.vue`.
- **Reuse the shared component for a job.** One formula editor, one dialog host, one context menu, one open side panel.
- **Anything with actions has a right-click menu and a visible button that opens the same menu.** Items describe the current selection and leave out what cannot apply.
- **Confirm what undo cannot reverse and the removal of a whole page, block, or document.** Do not confirm a small edit in view that undo reverses. Confirm a delete beside the menu it was chosen from, not in a dialog across the screen.
- **A click on a thing in a list that exists for choosing opens or selects it.** One click renames a name only where the click has no more important job, as on the name of the document being viewed. In the document list, Rename is in the document's menu.
- **Do not copy a menu's whole list as buttons beside the thing.** A second way to an action needs a job of its own, as a toolbar's few one-click actions have beside a menu that lists everything. [ui.md](docs/design/ui.md), "Menus", explains.
- **An error says what could not be done and why in one sentence, with the actual names and numbers, then what to do.** It shows an underlying error word for word below the summary, and links to where it arose.
- **A delete control looks destructive.** A plain "×" means close.
- **Interface text is plain.** Say "document", "page", and "block". Do not explain what the screen makes obvious.
- **Excel and Sheets set the ceiling for problems outside the author's priorities.** If neither solves it, mention it and add a todo. Do not build a mechanism for it.
- **A function evaluates every argument unless choosing among them is its purpose,** as it is for `IF`, `IFS`, `SWITCH`, `IFERROR`, `IFNA`, `AND`, and `OR`. When the author describes a function by an equivalent formula, take the result from it and not the laziness or error handling.
- **A function matches its Excel or Sheets namesake** unless its help entry says otherwise.

## Commands

- `pnpm check` runs lint, typecheck, and unit tests. Run it before calling work done.
- `pnpm check:migrations` verifies that the SQL migration files match the Drizzle journal and committed checksums. Run it after adding a migration.
- `pnpm e2e` runs Playwright. It starts its own servers on ports 3100 and 5273 with an in-memory database. (This doesn't work in the Claude Code or Codex sandboxes.)
- `pnpm e2e:remote` runs the same tests with the browser in the `playwright` container of `compose.yaml`. (Agents running in Claude Code or Codex should use this.)
  - `pnpm e2e:remote:codex` should be used by agents running under Codex, as it adds a workaround for some Codex sandbox limitations.
- `pnpm exec vitest run --project engine` (or `server`, `web`) runs one package's tests.
- `pnpm --filter @spreadsheet-app/server db:generate` writes a migration after a schema change.

TypeScript is pinned to 6.0 because typescript-eslint and vue-tsc need its JavaScript API, which TypeScript 7 does not ship.

## Design rules

- **The engine stays pure.** `packages/engine` performs no I/O and has no dependencies. A new side effect is a new variant of `Effect`, an action function that returns it from `plan`, and a handler on the server in `apps/server/src/actions/run.ts`.
- **Functions report bad arguments by throwing.** The helpers in `packages/engine/src/functions/arguments.ts` (`number`, `text`, `scalar`, `grid`, `fail`) throw `Failure`, and the evaluator turns that into the cell's error. A function body converts its arguments and computes, with no error checks.
- **A function checks the size of an array before making it.** A function whose result can have more cells than each of its arguments calls `limitCells` in `arguments.ts` with the size of the result before allocating it. No array is then larger than the largest table, which bounds the memory a formula can ask for.
- **Every function has a help entry.** `packages/engine/src/docs.ts` holds the syntax, summary, and example the help page shows. A test fails when a function in the default registry has no entry or its example evaluates to an error.
- **Recalculation never runs an action.** Action functions evaluate to an `ActionValue` and their arguments are not evaluated until `Workbook.planAction`. Their arguments are also left out of the dependency graph, which is why a counter button is not a cycle.
- **Authorization lives in `SpreadsheetRepository`.** Route handlers reach spreadsheet data only through `c.var.repository`. The public API is in `apps/server/src/repo/spreadsheets.ts`; its concern modules share the context in `apps/server/src/repo/spreadsheets/context.ts`. A new query starts from `findSpreadsheet`, `findPage`, or `findTable`, which join the one subquery of who may open what (workspace members and shares) and take the access the caller needs: `read`, `write`, or `own`. That subquery leaves out a document in the trash (`spreadsheets.deleted_at` set), so every route answers 404 for one. Only the trash's operations in `apps/server/src/repo/spreadsheets/trash.ts` join `trashAccess`, the same rule for documents in the trash. `apps/server/src/access.test.ts` tries every route as each kind of caller. It fails for a route the app registers that is in none of its lists, so a new route goes in the list whose rule it follows. A route other than a GET must be in the list of writes unless the test names it in `CHANGES_NO_SPREADSHEET`.
- **The client names a cell; the server decides the effect.** The click endpoint takes row and column IDs and derives the action from stored inputs. The server resolves IDs under the spreadsheet lock and answers 409 if either is gone. The input endpoint for checkboxes and dropdowns also takes the chosen value, which the server checks against what the stored formula allows.
- **A block is anything that sits on a page within a sheet:** a table, a chart, a text view, a script, or a row of blocks. Charts, text views, and scripts are also views. A rectangle of cells is a range (`CellRange` in the engine, `GridRange` in the web app, which leaves out the table), so that "block" has one meaning.
- **A row of blocks is a `block_rows` record, and code calls it a block row.** "Row" alone means a table's row, as in `rowId` and `table_rows`. A table or view in a row of blocks names it in `blockRowId`, and its `position` is then its place in the row. With `blockRowId` null, `position` is its place on the page, in one ordering with the page's rows of blocks. Code that orders or counts a page's blocks starts from `placedBlocks` in `apps/server/src/repo/spreadsheets/pages.ts` on the server and `layoutOf` in `apps/web/src/stores/workbook/structure.ts` in the web app. `PUT /pages/:pageId/order` takes the whole arrangement, so every move within a page is one request and one undo step. The foreign key sets `block_row_id` to null when a row record is deleted, so only `ContentWriter.deleteBlockRow` deletes a row's blocks, and undo can bring them back.
- **The selection is a stored position, and a range is a rectangle of display places.** A data table can be sorted and filtered for display without changing its stored row order, so `A2` and `SUM(Sales[Amount])` read the same cells under any sort. `selection` holds a stored cell, which the formula bar, the format bar, and `refresh` read as an engine cell. `rowView` in `apps/web/src/stores/workbook/selection.ts` translates between stored rows and places, and only range operations (clear, copy, fill, paste, delete) and keyboard movement use places. `apps/web/src/stores/workbook.ts` keeps the public store API; its concern modules share the private dependencies in `workbook/context.ts`. Engine rebuilding remains in `workbook/sync.ts`.
- **Storage, requests, responses, and the journal use stable row and column IDs.** `TableLayout` translates between identities and positions for the engine and grid. Structural edits move no stored cell.
- **Cells store inputs only.** Computed values are never persisted.
- **Anything that holds a formula is rewritten in the same transaction.** A rename, a row or column edit, or a move to another page rewrites cell inputs (`rewrite.ts`), the sources of charts, text views, and scripts (`views.ts`), the formulas of formula columns, the filter of a data table, and a table's named formulas (`columns.ts`), and positional format rules in one transaction, and the server returns all of them for the client to apply. A new place to keep formulas needs the same treatment.
- **Content writes inside `change` go through `ContentWriter`.** This includes row records. It records before and after states for undo and redo. `apps/server/src/undo.test.ts` round-trips every content write route. It fails for a route other than a GET that has neither a round-trip case nor a line in its `NOT_JOURNALED` list.
- **A formula column's cells are not stored.** The column definition on the table holds the formula, and the engine gives every stored row a computed cell. The server refuses writes to those cells, and the engine refuses actions that target them.
- **Markdown never renders HTML it was given.** Text views and `MARKDOWN` cells share the renderer in `apps/web/src/markdown.ts`, which has `html: false`. The template engine escapes Markdown in the values it writes in, except a value made with `MARKDOWN`, so neither a view's author nor a cell's content can inject markup.
- **Page and table names are unique within their parent, ignoring case,** because formulas resolve them that way. The database enforces it with unique indexes on `lower(name)`.
- **A change to what a spreadsheet holds goes through `change`** in the repository's `spreadsheets/context.ts`, or through `changePage`, `changeTable`, or `changeView`, which also hand over the thing being changed. `locked` takes the spreadsheet lock and checks write access under it. `change` records content through `ContentWriter` and calls `touch`, which announces the change to other open sessions and keeps versions. Undo and redo use `locked` directly and call `touch` only when they write. Decide from what is read inside `change`: a table read before the lock may be stale by the time the work runs. A change to something else about a spreadsheet, such as its name or its shares, calls `noteChange` itself.
- Packages export TypeScript source. There is no build step between packages.
- **Applied migrations are immutable.** Never edit or remove an existing SQL migration or change its checksum. Add a new migration for follow-up schema or data changes, keep `_journal.json` append-only, and add the new migration's checksum to `apps/server/drizzle/meta/_checksums.json`. `pnpm check` verifies the journal, SQL files, and checksum manifest together.
- **A migration that has not been committed is also immutable once any dev server has run it.** A dev server applies a new migration to the PGlite database in `apps/server/.data/` and records its hash and journal timestamp. Regenerating the migration afterward gives it a new timestamp and hash, so the next start re-runs the SQL and fails with an error such as `column ... already exists`. Replace a draft migration with a follow-up migration, or delete the draft only after resetting the dev database.

## Tests

Tests sit next to the code as `*.test.ts`. Each package has a `testing.ts` with helpers: `workbookWith` and `evaluateFormula` for the engine, `startTestServer` for the server, `mockApi` and `snapshotWith` for the web app.

Server tests call the real app through `app.request()` against PGlite. Each test file gets its own database, and tests within a file isolate themselves by signing up a new user.

## Working in the Claude Code sandbox

- `tsx watch` and the `tsx` CLI fail with `EPERM` because they open a Unix socket. Use `node --import tsx <file>`, which the server's `start` script does.
- Each sandboxed command has its own network namespace. A server started in one command cannot be reached from another command or from the Playwright MCP browser.
- Chromium does not start inside the sandbox, so `pnpm e2e` must run outside it. `pnpm e2e:remote` runs inside it when the `playwright` container is up and the command is allowed to reach `127.0.0.1:3200`.
- Prettier is run on explicit globs, not `.`, because the sandbox places unreadable dotfiles in the working directory.
