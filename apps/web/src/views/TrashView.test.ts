import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import type { TrashedSpreadsheetItem } from "../api/client";
import { api } from "../api/client";
import { appDialog, mountDialogHost, respondToDialog, type MockedApi } from "../testing";
import { bodyFindAll, bodyGet } from "../testing/teleported";
import TrashView from "./TrashView.vue";

vi.mock("../api/client", async () => {
  const testing = await import("../testing");
  return { api: testing.mockApi(), setJournaledHandler: testing.setJournaledHandler };
});

const server = api as unknown as MockedApi;
let wrapper: VueWrapper | undefined;
let dialogHost: VueWrapper | undefined;

function trashed(id: string, name: string): TrashedSpreadsheetItem {
  return {
    id,
    name,
    updatedAt: "2026-11-01T12:00:00.000Z",
    deletedAt: "2026-11-27T12:00:00.000Z",
  };
}

async function render(): Promise<VueWrapper> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", name: "spreadsheets", component: { template: "<div />" } },
      { path: "/trash", name: "trash", component: { template: "<div />" } },
      { path: "/s/:spreadsheetId", name: "editor", component: { template: "<div />" } },
    ],
  });
  await router.push("/trash");
  wrapper = mount(TrashView, { attachTo: document.body, global: { plugins: [router] } });
  await flushPromises();
  return wrapper;
}

async function openMenu(view: VueWrapper, name: string): Promise<void> {
  await view.get(`button[aria-label="Actions for ${name}"]`).trigger("click", {
    clientX: 40,
    clientY: 60,
  });
  await flushPromises();
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  dialogHost?.unmount();
  dialogHost = undefined;
});

it("says when the trash is empty", async () => {
  const view = await render();
  expect(view.text()).toContain("The trash is empty.");
  expect(view.find("button.danger").exists()).toBe(false);
});

it("restores a document from its menu and offers to open it", async () => {
  server.listTrash
    .mockResolvedValueOnce([trashed("d1", "Plan"), trashed("d2", "Budget")])
    .mockResolvedValueOnce([trashed("d2", "Budget")]);
  const view = await render();

  await openMenu(view, "Plan");
  expect(bodyFindAll('[role="menuitem"]').map((item) => item.text())).toEqual([
    "Restore",
    "Delete forever",
  ]);
  await bodyGet('[role="menuitem"]').trigger("click");
  await flushPromises();

  expect(server.restoreSpreadsheet).toHaveBeenCalledExactlyOnceWith("d1");
  expect(view.findAll(".list__name").map((name) => name.text())).toEqual(["Budget"]);
  expect(view.get('.notice[role="status"] > span').text()).toBe('Restored "Plan"');
  expect(view.get("a.notice__action").attributes("href")).toBe("/s/d1");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Actions for Budget");
});

it("opens the same menu on right-click", async () => {
  server.listTrash.mockResolvedValue([trashed("d1", "Plan")]);
  const view = await render();
  await view.get("li").trigger("contextmenu", { clientX: 40, clientY: 60 });
  await flushPromises();
  expect(bodyFindAll('[role="menuitem"]').map((item) => item.text())).toEqual([
    "Restore",
    "Delete forever",
  ]);
});

it("confirms before deleting a document forever", async () => {
  dialogHost = mountDialogHost();
  server.listTrash.mockResolvedValueOnce([trashed("d1", "Plan")]).mockResolvedValueOnce([]);
  const view = await render();

  await openMenu(view, "Plan");
  await bodyGet('[role="menuitem"][class*="danger"]').trigger("click");
  await flushPromises();

  expect(appDialog()?.textContent).toContain("Delete Plan forever? This cannot be undone.");
  expect(server.deleteForever).not.toHaveBeenCalled();
  await respondToDialog("confirm");
  await flushPromises();

  expect(server.deleteForever).toHaveBeenCalledExactlyOnceWith("d1");
  expect(view.text()).toContain("The trash is empty.");
});

it("empties the trash after confirming how many documents it deletes", async () => {
  dialogHost = mountDialogHost();
  server.listTrash
    .mockResolvedValueOnce([trashed("d1", "Plan"), trashed("d2", "Budget")])
    .mockResolvedValueOnce([]);
  server.emptyTrash.mockResolvedValue({ deleted: 2 });
  const view = await render();

  await view.get("button.danger").trigger("click");
  await flushPromises();
  expect(appDialog()?.textContent).toContain("Delete 2 documents forever? This cannot be undone.");
  await respondToDialog("cancel");
  await flushPromises();
  expect(server.emptyTrash).not.toHaveBeenCalled();

  await view.get("button.danger").trigger("click");
  await respondToDialog("confirm");
  await flushPromises();

  expect(server.emptyTrash).toHaveBeenCalledOnce();
  expect(view.get('.notice[role="status"] > span').text()).toBe("Deleted 2 documents forever");
  expect(view.text()).toContain("The trash is empty.");
});
