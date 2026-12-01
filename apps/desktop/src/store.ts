import { isCardPath, serializeCard, todayIso } from '@ai-notes/ai';
import {
  VaultError,
  assertEntryName,
  basename,
  createDebouncedSaver,
  createSampleVault,
  ensureMarkdownName,
  joinVaultPath,
  parentVaultPath,
  remapVaultPath,
  type DebouncedSaver,
  type Vault,
  type VaultNode,
} from '@ai-notes/core';
import { MemoryPluginStorage, type PluginStorage } from '@ai-notes/plugin-host';
import type { NoteEvent } from '@ai-notes/plugin-sdk';
import { create } from 'zustand';
import type { ComposerRequest } from './cards/actions';
import {
  countDueCards,
  remapCardSources,
  syncAllHandwritten,
  syncHandwritten,
} from './cards/library';
import { cursorFromOffset } from './editor/position';
import { rememberVaultOpened } from './onboarding/guide';
import { rememberVaultSession } from './session/vaultSession';
import { INFO_NOTICE_MS, nextNotice, toneForPluginLog } from './notices';
import { pluginController } from './plugins/controller';
import { ensureHelloNotes } from './plugins/example';
import { createVaultPluginServices } from './plugins/services';
import { closeNoteIndex, getNoteIndex, openNoteIndex } from './search/client';
import { listNoteFiles } from './search/files';
import { linkLabel, resolveNoteLink } from './search/links';

export interface NoteTab {
  path: string;
  content: string;
  savedContent: string;
  dirty: boolean;
}

export interface DialogRequest {
  kind: 'create-note' | 'create-folder' | 'rename' | 'delete';
  path?: string;
  entryKind?: 'file' | 'directory';
}

export type ThemeMode = 'light' | 'dark' | 'system';

export interface NoteReveal {
  path: string;
  from: number;
  to: number;
  nonce: number;
}

export interface NoteJump {
  from: number;
  to?: number;
}

interface AppState {
  themeMode: ThemeMode;
  leftOpen: boolean;
  rightOpen: boolean;
  commandOpen: boolean;
  searchOpen: boolean;
  switcherOpen: boolean;
  settingsOpen: boolean;
  pluginsOpen: boolean;
  dialog: DialogRequest | null;
  banner: string | null;
  bannerTone: 'danger' | 'info';
  vault: Vault | null;
  tree: VaultNode[];
  expanded: Record<string, boolean>;
  filter: string;
  selectedDirectory: string;
  tabs: NoteTab[];
  activePath: string | null;
  saveError: string | null;
  cursor: { line: number; column: number };
  indexRevision: number;
  vaultEpoch: number;
  reveal: NoteReveal | null;
  reviewOpen: boolean;
  composer: ComposerRequest | null;
  editorSelection: { path: string; from: number; to: number } | null;
  dueCount: number;
  setThemeMode: (mode: ThemeMode) => void;
  toggleLeft: () => void;
  toggleRight: () => void;
  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  setCommandOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setSwitcherOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setPluginsOpen: (open: boolean) => void;
  setFilter: (filter: string) => void;
  setCursor: (cursor: { line: number; column: number }) => void;
  setBanner: (banner: string | null, tone?: 'danger' | 'info') => void;
  openDialog: (dialog: DialogRequest) => void;
  closeDialog: () => void;
  openVault: (
    vault: Vault,
    plugins?: PluginStorage,
    options?: { note?: string | null },
  ) => Promise<void>;
  openSampleVault: () => Promise<void>;
  refreshTree: () => Promise<void>;
  toggleExpanded: (path: string) => void;
  selectDirectory: (path: string) => void;
  setReviewOpen: (open: boolean) => void;
  setComposer: (composer: ComposerRequest | null) => void;
  setEditorSelection: (selection: { from: number; to: number } | null) => void;
  refreshDueCount: () => Promise<void>;
  openNote: (path: string, at?: NoteJump) => Promise<void>;
  openLink: (target: string) => Promise<void>;
  closeTab: (path: string) => Promise<void>;
  updateContent: (path: string, content: string) => void;
  saveActive: () => Promise<void>;
  createNote: (name: string) => Promise<void>;
  createFolder: (name: string) => Promise<void>;
  renameEntry: (path: string, name: string) => Promise<void>;
  deleteEntry: (path: string) => Promise<void>;
}

const THEME_KEY = 'ai-notes.theme';
const AUTOSAVE_MS = 800;

const savers = new Map<string, DebouncedSaver>();
let stopWatch: (() => void) | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let refreshing = false;
let refreshAgain = false;

function loadTheme(): ThemeMode {
  if (typeof localStorage === 'undefined') return 'system';
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    // 隐私模式可能禁用 localStorage。
  }
  return 'system';
}

function rememberTheme(mode: ThemeMode) {
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    // 记不住主题时，这次会话里的选择仍然生效。
  }
}

function rememberOpenLocation(note: string | null) {
  const root = useAppStore.getState().vault?.root;
  if (!root) return;
  rememberVaultSession({ root, note });
}

function disposeSavers() {
  for (const saver of savers.values()) saver.dispose();
  savers.clear();
}

function defaultExpanded(
  nodes: readonly VaultNode[],
  depth = 0,
  acc: Record<string, boolean> = {},
) {
  for (const node of nodes) {
    if (node.kind !== 'directory') continue;
    if (depth < 2) acc[node.path] = true;
    defaultExpanded(node.children, depth + 1, acc);
  }
  return acc;
}

function findNode(nodes: readonly VaultNode[], path: string): VaultNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    const nested = findNode(node.children, path);
    if (nested) return nested;
  }
  return null;
}

function findByName(nodes: readonly VaultNode[], name: string): string | null {
  for (const node of nodes) {
    if (node.kind === 'file' && node.name === name) return node.path;
    const nested = findByName(node.children, name);
    if (nested) return nested;
  }
  return null;
}

function firstFile(nodes: readonly VaultNode[]): string | null {
  for (const node of nodes) {
    if (node.kind === 'file') return node.path;
    const nested = firstFile(node.children);
    if (nested) return nested;
  }
  return null;
}

function remapExpanded(expanded: Record<string, boolean>, from: string, to: string) {
  const next: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(expanded)) {
    next[remapVaultPath(key, from, to)] = value;
  }
  return next;
}

let saveFailureMessage: string | null = null;

async function persist(path: string, content: string): Promise<void> {
  const vault = useAppStore.getState().vault;
  if (!vault) return;
  try {
    await vault.writeNote(path, content);
    if (!isCardPath(path)) {
      try {
        const plan = await syncHandwritten(vault, [{ path, content }], todayIso());
        if (plan.upserts.length > 0 || plan.removals.length > 0) {
          adoptCleanTabs(
            plan.upserts.map((card) => ({ path: card.path, content: serializeCard(card) })),
          );
          dropRemovedTabs(plan.removals);
          void useAppStore.getState().refreshTree();
        }
      } catch {
        // 笔记已经落盘。手写卡片没能同步时，收集命令还可以再跑一遍。
      }
    }
    await getNoteIndex()
      ?.noteSaved(path, content)
      .catch(() => undefined);
    const failure = saveFailureMessage;
    useAppStore.setState((state) => {
      const savedThisNote = state.activePath === path;
      const clearErrorBanner =
        savedThisNote &&
        failure !== null &&
        state.bannerTone === 'danger' &&
        state.banner === failure;
      if (savedThisNote) saveFailureMessage = null;
      return {
        indexRevision: state.indexRevision + 1,
        tabs: state.tabs.map((tab) =>
          tab.path === path
            ? { ...tab, savedContent: content, dirty: tab.content !== content }
            : tab,
        ),
        saveError: savedThisNote ? null : state.saveError,
        ...(clearErrorBanner ? { banner: null, bannerTone: 'danger' as const } : {}),
      };
    });
    pluginController.emit({ type: 'note:modified', path });
    void useAppStore.getState().refreshDueCount();
  } catch (error) {
    const message = error instanceof Error ? error.message : '保存失败';
    saveFailureMessage = message;
    useAppStore.setState({ saveError: message });
    publishNotice(message, 'danger');
    throw error;
  }
}

function saverFor(path: string): DebouncedSaver {
  const existing = savers.get(path);
  if (existing) return existing;
  const saver = createDebouncedSaver((content) => persist(path, content), AUTOSAVE_MS);
  savers.set(path, saver);
  return saver;
}

function scheduleRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    void runRefresh();
  }, 150);
}

async function runRefresh() {
  if (refreshing) {
    refreshAgain = true;
    return;
  }
  refreshing = true;
  try {
    await useAppStore.getState().refreshTree();
  } finally {
    refreshing = false;
    if (refreshAgain) {
      refreshAgain = false;
      await runRefresh();
    }
  }
}

function attachWatch(vault: Vault) {
  stopWatch?.();
  stopWatch = vault.watch(() => scheduleRefresh());
}

function abandonOpenedVault(): void {
  stopWatch?.();
  stopWatch = null;
  disposeSavers();
  saveFailureMessage = null;
  pluginController.detach();
  closeNoteIndex();
  if (refreshTimer) clearTimeout(refreshTimer);
  useAppStore.setState({
    vault: null,
    tree: [],
    expanded: {},
    tabs: [],
    activePath: null,
    selectedDirectory: '',
    filter: '',
    saveError: null,
    reveal: null,
    reviewOpen: false,
    composer: null,
    editorSelection: null,
    dueCount: 0,
  });
}

async function flushAffected(path: string) {
  const affected = [...savers.keys()].filter((key) => key === path || key.startsWith(`${path}/`));
  for (const key of affected) {
    await savers.get(key)?.flush();
  }
  return affected;
}

function dropSavers(paths: readonly string[]) {
  for (const path of paths) {
    savers.get(path)?.dispose();
    savers.delete(path);
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  themeMode: loadTheme(),
  leftOpen: true,
  rightOpen: false,
  commandOpen: false,
  searchOpen: false,
  switcherOpen: false,
  settingsOpen: false,
  pluginsOpen: false,
  dialog: null,
  banner: null,
  bannerTone: 'danger',
  vault: null,
  tree: [],
  expanded: {},
  filter: '',
  selectedDirectory: '',
  tabs: [],
  activePath: null,
  saveError: null,
  cursor: { line: 1, column: 1 },
  indexRevision: 0,
  vaultEpoch: 0,
  reveal: null,
  reviewOpen: false,
  composer: null,
  editorSelection: null,
  dueCount: 0,

  setThemeMode: (themeMode) => {
    rememberTheme(themeMode);
    set({ themeMode });
  },
  toggleLeft: () => set((state) => ({ leftOpen: !state.leftOpen })),
  toggleRight: () => set((state) => ({ rightOpen: !state.rightOpen })),
  setLeftOpen: (leftOpen) => set({ leftOpen }),
  setRightOpen: (rightOpen) => set({ rightOpen }),
  setCommandOpen: (commandOpen) =>
    set(
      commandOpen
        ? {
            commandOpen: true,
            searchOpen: false,
            switcherOpen: false,
            settingsOpen: false,
            pluginsOpen: false,
          }
        : { commandOpen: false },
    ),
  setSearchOpen: (searchOpen) =>
    set(
      searchOpen
        ? {
            searchOpen: true,
            commandOpen: false,
            switcherOpen: false,
            settingsOpen: false,
            pluginsOpen: false,
          }
        : { searchOpen: false },
    ),
  setSwitcherOpen: (switcherOpen) =>
    set(
      switcherOpen
        ? {
            switcherOpen: true,
            commandOpen: false,
            searchOpen: false,
            settingsOpen: false,
            pluginsOpen: false,
          }
        : { switcherOpen: false },
    ),
  setSettingsOpen: (settingsOpen) =>
    set(
      settingsOpen
        ? {
            settingsOpen: true,
            commandOpen: false,
            searchOpen: false,
            switcherOpen: false,
            pluginsOpen: false,
          }
        : { settingsOpen: false },
    ),
  setPluginsOpen: (pluginsOpen) =>
    set(
      pluginsOpen
        ? {
            pluginsOpen: true,
            commandOpen: false,
            searchOpen: false,
            switcherOpen: false,
            settingsOpen: false,
          }
        : { pluginsOpen: false },
    ),
  setFilter: (filter) => set({ filter }),
  setCursor: (cursor) => set({ cursor }),
  setBanner: (banner, tone = 'danger') => set({ banner, bannerTone: banner ? tone : 'danger' }),
  setReviewOpen: (reviewOpen) =>
    set((state) => ({
      reviewOpen,
      commandOpen: reviewOpen ? false : state.commandOpen,
      composer: reviewOpen ? null : state.composer,
    })),
  setComposer: (composer) =>
    set(
      composer
        ? {
            composer,
            commandOpen: false,
            searchOpen: false,
            switcherOpen: false,
            settingsOpen: false,
            pluginsOpen: false,
          }
        : { composer: null },
    ),
  setEditorSelection: (selection) => {
    const path = get().activePath;
    if (!path || !selection || selection.from === selection.to) {
      set({ editorSelection: null });
      return;
    }
    set({ editorSelection: { path, from: selection.from, to: selection.to } });
  },
  refreshDueCount: async () => {
    const vault = get().vault;
    if (!vault) {
      set({ dueCount: 0 });
      return;
    }
    try {
      const dueCount = await countDueCards(vault);
      if (get().vault !== vault) return;
      set({ dueCount });
    } catch {
      // 保持上一次的数字。下一次保存或打开库时会再算。
    }
  },
  openDialog: (dialog) => set({ dialog, commandOpen: false }),
  closeDialog: () => set({ dialog: null }),

  openVault: async (vault, plugins, options) => {
    rememberVaultOpened();
    stopWatch?.();
    stopWatch = null;
    disposeSavers();
    saveFailureMessage = null;
    pluginController.detach();
    closeNoteIndex();
    if (refreshTimer) clearTimeout(refreshTimer);
    set({
      vault,
      tree: [],
      expanded: {},
      tabs: [],
      activePath: null,
      selectedDirectory: '',
      filter: '',
      saveError: null,
      banner: null,
      bannerTone: 'danger',
      cursor: { line: 1, column: 1 },
      dialog: null,
      commandOpen: false,
      searchOpen: false,
      switcherOpen: false,
      settingsOpen: false,
      pluginsOpen: false,
      reveal: null,
      reviewOpen: false,
      composer: null,
      editorSelection: null,
      dueCount: 0,
      vaultEpoch: get().vaultEpoch + 1,
    });
    try {
      await get().refreshTree();
    } catch (error) {
      if (get().vault === vault) abandonOpenedVault();
      throw error;
    }
    try {
      await openNoteIndex(vault);
      set((state) => ({ indexRevision: state.indexRevision + 1 }));
    } catch (error) {
      const message = error instanceof Error ? error.message : '索引失败';
      set({ banner: message, bannerTone: 'danger' });
    }
    try {
      await syncAllHandwritten(vault, todayIso());
      await get().refreshTree();
      await get().refreshDueCount();
    } catch (error) {
      const message = error instanceof Error ? error.message : '记忆卡片同步失败';
      set({ banner: message, bannerTone: 'danger' });
    }
    attachWatch(vault);
    if (plugins) {
      await ensureHelloNotes(plugins);
      await pluginController.attach(plugins, vaultServices(), {
        onLog: (message, level) => publishNotice(message, toneForPluginLog(level)),
      });
    }
    const tree = get().tree;
    const requested = options?.note;
    if (requested && findNode(tree, requested)?.kind === 'file') {
      await get().openNote(requested);
      return;
    }
    if (options && options.note === null) {
      rememberOpenLocation(null);
      return;
    }
    const initial = findByName(tree, '欢迎.md') ?? firstFile(tree);
    if (initial) await get().openNote(initial);
    else rememberOpenLocation(null);
  },

  openSampleVault: async () => {
    await get().openVault(createSampleVault(), new MemoryPluginStorage());
  },

  refreshTree: async () => {
    const vault = get().vault;
    if (!vault) return;
    const tree = await vault.listTree();
    set((state) => {
      const expanded = { ...state.expanded };
      for (const [path, open] of Object.entries(defaultExpanded(tree))) {
        if (!(path in expanded)) expanded[path] = open;
      }
      return { tree, expanded };
    });

    const activePath = get().activePath;
    const tab = get().tabs.find((item) => item.path === activePath);
    if (!activePath || !tab || tab.dirty) return;
    try {
      const content = await vault.readNote(activePath);
      if (content === tab.content) return;
      set((state) => ({
        tabs: state.tabs.map((item) =>
          item.path === activePath
            ? { ...item, content, savedContent: content, dirty: false }
            : item,
        ),
      }));
    } catch {
      set((state) => {
        const tabs = state.tabs.filter((item) => item.path !== activePath);
        return { tabs, activePath: tabs.at(-1)?.path ?? null };
      });
      rememberOpenLocation(get().activePath);
    }
  },

  toggleExpanded: (path) =>
    set((state) => ({
      expanded: { ...state.expanded, [path]: !state.expanded[path] },
    })),

  selectDirectory: (selectedDirectory) => set({ selectedDirectory }),

  openNote: async (path, at) => {
    const vault = get().vault;
    if (!vault) return;
    const revealFor = (nonce: number): NoteReveal | null =>
      at ? { path, from: at.from, to: at.to ?? at.from, nonce } : null;
    const existing = get().tabs.find((tab) => tab.path === path);
    if (existing) {
      set((state) => ({
        activePath: path,
        selectedDirectory: parentVaultPath(path),
        saveError: null,
        reveal: revealFor((state.reveal?.nonce ?? 0) + 1),
        editorSelection: null,
        cursor: at ? cursorFromOffset(existing.content, at.from) : { line: 1, column: 1 },
      }));
      rememberOpenLocation(path);
      pluginController.emit({ type: 'note:opened', path });
      return;
    }
    const content = await vault.readNote(path);
    set((state) => ({
      tabs: [...state.tabs, { path, content, savedContent: content, dirty: false }],
      activePath: path,
      selectedDirectory: parentVaultPath(path),
      saveError: null,
      reveal: revealFor((state.reveal?.nonce ?? 0) + 1),
      editorSelection: null,
      cursor: at ? cursorFromOffset(content, at.from) : { line: 1, column: 1 },
    }));
    rememberOpenLocation(path);
    pluginController.emit({ type: 'note:opened', path });
  },

  openLink: async (target) => {
    const path = resolveNoteLink(target, listNoteFiles(get().tree));
    if (!path) {
      set({ banner: `找不到笔记「${linkLabel(target, null)}」`, bannerTone: 'danger' });
      return;
    }
    await get().openNote(path);
  },

  closeTab: async (path) => {
    try {
      await savers.get(path)?.flush();
    } catch {
      return;
    }
    savers.get(path)?.dispose();
    savers.delete(path);
    set((state) => {
      const tabs = state.tabs.filter((tab) => tab.path !== path);
      const activePath = state.activePath === path ? (tabs.at(-1)?.path ?? null) : state.activePath;
      return { tabs, activePath, saveError: null };
    });
    rememberOpenLocation(get().activePath);
  },

  updateContent: (path, content) => {
    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.path === path ? { ...tab, content, dirty: content !== tab.savedContent } : tab,
      ),
      saveError: state.activePath === path ? null : state.saveError,
    }));
    const tab = get().tabs.find((item) => item.path === path);
    if (!tab?.dirty) {
      savers.get(path)?.cancel();
      return;
    }
    saverFor(path).schedule(content);
  },

  saveActive: async () => {
    const path = get().activePath;
    if (!path) return;
    const tab = get().tabs.find((item) => item.path === path);
    if (!tab) return;
    if (!savers.has(path)) {
      if (!tab.dirty) return;
      saverFor(path).schedule(tab.content);
    }
    try {
      await savers.get(path)?.flush();
    } catch {
      // persist 已经把原因写进 saveError。
    }
  },

  createNote: async (name) => {
    const vault = get().vault;
    if (!vault) throw new VaultError('还没有打开笔记库');
    const fileName = ensureMarkdownName(name);
    const path = joinVaultPath(get().selectedDirectory, fileName);
    const title = fileName.replace(/\.md$/i, '');
    const content = `# ${title}\n\n`;
    await vault.createNote(path, content);
    pluginController.emit({ type: 'note:created', path });
    await getNoteIndex()
      ?.noteSaved(path, content)
      .catch(() => undefined);
    set((state) => ({ indexRevision: state.indexRevision + 1 }));
    await get().refreshTree();
    const directory = parentVaultPath(path);
    if (directory) {
      set((state) => ({ expanded: { ...state.expanded, [directory]: true } }));
    }
    await get().openNote(path);
  },

  createFolder: async (name) => {
    const vault = get().vault;
    if (!vault) throw new VaultError('还没有打开笔记库');
    const path = joinVaultPath(get().selectedDirectory, assertEntryName(name));
    await vault.createFolder(path);
    await get().refreshTree();
    set((state) => ({
      selectedDirectory: path,
      expanded: {
        ...state.expanded,
        [path]: true,
        ...(parentVaultPath(path) ? { [parentVaultPath(path)]: true } : {}),
      },
    }));
  },

  renameEntry: async (path, name) => {
    const vault = get().vault;
    if (!vault) throw new VaultError('还没有打开笔记库');
    const node = findNode(get().tree, path);
    if (!node) throw new VaultError('找不到要重命名的项目');
    const nextName = node.kind === 'file' ? ensureMarkdownName(name) : assertEntryName(name);
    const target = joinVaultPath(parentVaultPath(path), nextName);
    if (target === path) return;
    const affected = await flushAffected(path);
    await vault.rename(path, target);
    pluginController.emit({ type: 'note:renamed', from: path, to: target });
    await getNoteIndex()
      ?.noteRenamed(path, target)
      .catch(() => undefined);
    try {
      const changed = await remapCardSources(vault, path, target);
      adoptCleanTabs(changed.map((card) => ({ path: card.path, content: serializeCard(card) })));
    } catch {
      // 来源路径没能改写时，卡片仍指向旧路径，复习页会显示来源不在库里。
    }
    set((state) => ({ indexRevision: state.indexRevision + 1 }));
    dropSavers(affected);
    set((state) => ({
      tabs: state.tabs.map((tab) => {
        const next = remapVaultPath(tab.path, path, target);
        return next === tab.path ? tab : { ...tab, path: next };
      }),
      activePath: state.activePath ? remapVaultPath(state.activePath, path, target) : null,
      selectedDirectory: state.selectedDirectory
        ? remapVaultPath(state.selectedDirectory, path, target)
        : '',
      expanded: remapExpanded(state.expanded, path, target),
    }));
    rememberOpenLocation(get().activePath);
    await get().refreshTree();
    await get().refreshDueCount();
  },

  deleteEntry: async (path) => {
    const vault = get().vault;
    if (!vault) throw new VaultError('还没有打开笔记库');
    const affected = [...savers.keys()].filter((key) => key === path || key.startsWith(`${path}/`));
    for (const key of affected) savers.get(key)?.cancel();
    for (const key of affected) await savers.get(key)?.flush();
    await vault.delete(path);
    pluginController.emit({ type: 'note:deleted', path });
    await getNoteIndex()
      ?.noteDeleted(path)
      .catch(() => undefined);
    set((state) => ({ indexRevision: state.indexRevision + 1 }));
    dropSavers(affected);
    set((state) => {
      const tabs = state.tabs.filter(
        (tab) => tab.path !== path && !tab.path.startsWith(`${path}/`),
      );
      const activeGone =
        state.activePath === path || Boolean(state.activePath?.startsWith(`${path}/`));
      const directoryGone =
        state.selectedDirectory === path || state.selectedDirectory.startsWith(`${path}/`);
      return {
        tabs,
        activePath: activeGone ? (tabs.at(-1)?.path ?? null) : state.activePath,
        selectedDirectory: directoryGone ? parentVaultPath(path) : state.selectedDirectory,
      };
    });
    rememberOpenLocation(get().activePath);
    await get().refreshTree();
    await get().refreshDueCount();
  },
}));

export function adoptCleanTabs(writes: readonly { path: string; content: string }[]): void {
  if (writes.length === 0) return;
  useAppStore.setState((state) => ({
    tabs: state.tabs.map((tab) => {
      const next = writes.find((item) => item.path === tab.path);
      if (!next || tab.dirty) return tab;
      return { ...tab, content: next.content, savedContent: next.content, dirty: false };
    }),
  }));
}

export function dropRemovedTabs(paths: readonly string[]): void {
  if (paths.length === 0) return;
  const removed = new Set(paths);
  const previous = useAppStore.getState().activePath;
  useAppStore.setState((state) => {
    const tabs = state.tabs.filter((tab) => !removed.has(tab.path));
    const activeGone = state.activePath != null && removed.has(state.activePath);
    return {
      tabs,
      activePath: activeGone ? (tabs.at(-1)?.path ?? null) : state.activePath,
    };
  });
  const next = useAppStore.getState().activePath;
  if (next !== previous) rememberOpenLocation(next);
}

function vaultServices() {
  return createVaultPluginServices({
    getVault: () => useAppStore.getState().vault,
    getActive: () => {
      const state = useAppStore.getState();
      const tab = state.tabs.find((item) => item.path === state.activePath);
      return tab && state.activePath ? { path: state.activePath, content: tab.content } : null;
    },
    onEvent: (event: NoteEvent) => pluginController.emit(event),
    onRefresh: () => useAppStore.getState().refreshTree(),
    onIndexChange: () =>
      useAppStore.setState((state) => ({ indexRevision: state.indexRevision + 1 })),
    insertAtCursor: (text) => appendToActive(text),
    replaceSelection: (text) => appendToActive(text),
  });
}

function appendToActive(text: string) {
  const state = useAppStore.getState();
  if (!state.activePath) return;
  const tab = state.tabs.find((item) => item.path === state.activePath);
  if (!tab) return;
  state.updateContent(state.activePath, `${tab.content}${text}`);
}

let noticeToken = 0;

/** 插件的普通日志是短暂提示。真正的错误留在横幅里，直到关闭或这次保存成功。 */
export function publishNotice(message: string | null, tone: 'danger' | 'info' = 'danger'): void {
  const state = useAppStore.getState();
  const next = nextNotice(state, message, tone);
  const unchanged = next.banner === state.banner && next.bannerTone === state.bannerTone;
  if (unchanged && !(message && tone === 'info')) return;
  noticeToken += 1;
  const token = noticeToken;
  if (!unchanged) state.setBanner(next.banner, next.bannerTone);
  if (!next.banner || next.bannerTone !== 'info') return;
  setTimeout(() => {
    if (token !== noticeToken) return;
    const current = useAppStore.getState();
    if (current.banner === next.banner && current.bannerTone === 'info') current.setBanner(null);
  }, INFO_NOTICE_MS);
}

export function noteTitle(path: string): string {
  return basename(path).replace(/\.md$/i, '');
}
