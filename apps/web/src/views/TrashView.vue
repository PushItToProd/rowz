<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import ContextMenu from "../components/ContextMenu.vue";
import NoticeMessage from "../components/NoticeMessage.vue";
import { api, type TrashedSpreadsheetItem } from "../api/client";
import type { MenuItem } from "../components/menu";
import type { Notice } from "../notice";
import { APP_NAME } from "../appName";
import { usePageTitle } from "../pageTitle";
import { useDialog } from "../useDialog";

const dialog = useDialog();
usePageTitle("Trash");

const documents = ref<TrashedSpreadsheetItem[] | null>(null);
const notice = ref<Notice | null>(null);
const menu = ref<{ document: TrashedSpreadsheetItem; x: number; y: number } | null>(null);

async function run(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (cause) {
    notice.value = {
      kind: "error",
      text: cause instanceof Error ? cause.message : "Something went wrong",
    };
  }
}

async function refresh(): Promise<void> {
  documents.value = await api.listTrash();
}

function actionsId(id: string): string {
  return `trash-actions-${id}`;
}

/** Reloads the list after `id` left it, and puts focus on its neighbor. */
async function refreshAfterRemoving(id: string): Promise<void> {
  const before = documents.value ?? [];
  const index = before.findIndex((document) => document.id === id);
  await refresh();
  await nextTick();
  const after = documents.value ?? [];
  const neighbor = after[Math.min(index, after.length - 1)];
  if (neighbor) globalThis.document.getElementById(actionsId(neighbor.id))?.focus();
}

const restore = (document: TrashedSpreadsheetItem): Promise<void> =>
  run(async () => {
    await api.restoreSpreadsheet(document.id);
    await refreshAfterRemoving(document.id);
    notice.value = {
      kind: "success",
      text: `Restored "${document.name}"`,
      action: { label: "Open", to: { name: "editor", params: { spreadsheetId: document.id } } },
    };
  });

const deleteForever = (document: TrashedSpreadsheetItem): Promise<void> =>
  run(async () => {
    const confirmed = await dialog.confirm({
      title: "Delete forever",
      message: `Delete ${document.name} forever? This cannot be undone.`,
      confirmLabel: "Delete forever",
      danger: true,
    });
    if (!confirmed) return;
    await api.deleteForever(document.id);
    await refreshAfterRemoving(document.id);
    notice.value = { kind: "success", text: `Deleted "${document.name}" forever` };
  });

function documentCount(count: number): string {
  return count === 1 ? "1 document" : `${String(count)} documents`;
}

const emptyTrash = (): Promise<void> =>
  run(async () => {
    const count = documents.value?.length ?? 0;
    const confirmed = await dialog.confirm({
      title: "Empty trash",
      message: `Delete ${documentCount(count)} forever? This cannot be undone.`,
      confirmLabel: "Empty trash",
      danger: true,
    });
    if (!confirmed) return;
    const { deleted } = await api.emptyTrash();
    await refresh();
    notice.value = {
      kind: "success",
      text: `Deleted ${documentCount(deleted)} forever`,
    };
  });

function openMenu(event: MouseEvent, document: TrashedSpreadsheetItem): void {
  menu.value = { document, x: event.clientX, y: event.clientY };
}

const menuItems = computed<MenuItem[]>(() => {
  const target = menu.value?.document;
  if (!target) return [];
  return [
    { label: "Restore", run: () => void restore(target) },
    {
      label: "Delete forever",
      danger: true,
      separated: true,
      run: () => void deleteForever(target),
    },
  ];
});

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

onMounted(() => void run(refresh));
</script>

<template>
  <div class="list">
    <header class="list__header">
      <span class="brand">{{ APP_NAME }}</span>
      <h1>Trash</h1>
      <RouterLink :to="{ name: 'spreadsheets' }">Documents</RouterLink>
    </header>

    <NoticeMessage v-if="notice" :notice="notice" @dismiss="notice = null" />

    <p v-if="documents === null && !notice">Loading…</p>
    <p v-else-if="documents?.length === 0" class="list__empty">The trash is empty.</p>
    <template v-else-if="documents !== null">
      <div class="list__actions list__trash">
        <p class="list__empty list__trash-note">
          Documents stay here until you delete them forever.
        </p>
        <button type="button" class="danger" @click="emptyTrash">Empty trash</button>
      </div>
      <ul class="list__items">
        <li
          v-for="document in documents"
          :key="document.id"
          @contextmenu.prevent="openMenu($event, document)"
        >
          <span class="list__name">{{ document.name }}</span>
          <time :datetime="document.deletedAt">Deleted {{ formatDate(document.deletedAt) }}</time>
          <button
            :id="actionsId(document.id)"
            type="button"
            aria-haspopup="menu"
            :aria-expanded="menu?.document.id === document.id"
            :aria-label="`Actions for ${document.name}`"
            @click="openMenu($event, document)"
          >
            ⋯
          </button>
        </li>
      </ul>
    </template>

    <ContextMenu
      v-if="menu"
      :x="menu.x"
      :y="menu.y"
      :label="`Actions for ${menu.document.name}`"
      :items="menuItems"
      @close="menu = null"
    />
  </div>
</template>
