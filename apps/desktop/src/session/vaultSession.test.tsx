import { MemoryFileSystem, Vault } from '@ai-notes/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WelcomeScreen } from '../components/WelcomeScreen';
import { EditorPane } from '../components/EditorPane';
import { folderName } from '../fs/runtime';
import type { KeyValueStore } from '../ai/settings';
import { VAULT_OPENED_KEY } from '../onboarding/guide';
import { pluginController } from '../plugins/controller';
import { closeNoteIndex } from '../search/client';
import { useAppStore } from '../store';
import { reopenVaultSession, resetVaultSessionReopenForTests } from './reopen';
import {
  VAULT_SESSION_KEY,
  editorBootState,
  launchPlan,
  loadVaultSession,
  rememberVaultSession,
} from './vaultSession';

const root = '/workspace/ai-notes-main-accept-vault';

function memoryStore(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function installLocalStorage(): void {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
    clear: () => values.clear(),
    key: (index: number) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
  vi.stubGlobal('localStorage', storage);
}

function storageKeys(): string[] {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key) keys.push(key);
  }
  return keys;
}

function restartProcess(): void {
  resetVaultSessionReopenForTests();
  closeNoteIndex();
  pluginController.detach();
  useAppStore.setState({
    vault: null,
    tree: [],
    tabs: [],
    activePath: null,
    expanded: {},
    selectedDirectory: '',
    banner: null,
    bannerTone: 'danger',
    saveError: null,
    reviewOpen: false,
    dialog: null,
  });
}

function acceptanceFiles(): MemoryFileSystem {
  return new MemoryFileSystem({
    '验收首页.md': '# 验收首页\n\n[[银杏目标笔记]]\n',
    '银杏目标笔记.md': '# 银杏目标笔记\n\n虚构成验收笔记。唯一检索关键词：银杏目标笔记\n',
  });
}

describe('vault session', () => {
  beforeEach(() => {
    installLocalStorage();
    restartProcess();
  });

  afterEach(() => {
    restartProcess();
    vi.unstubAllGlobals();
  });

  it('shows the first-run picker for a fresh profile', () => {
    const store = memoryStore();
    expect(launchPlan(store)).toEqual({ kind: 'welcome', mode: 'first-run' });
    expect(editorBootState(launchPlan(store), true)).toBe('first-run');
    expect(store.getItem(VAULT_SESSION_KEY)).toBeNull();
    expect(store.getItem(VAULT_OPENED_KEY)).toBeNull();
    expect(store.getItem('ai-notes.theme')).toBeNull();

    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const html = renderToStaticMarkup(<EditorPane />);
    expect(html).toContain('先打开示例库');
    expect(html).toContain('打开本地文件夹');
    expect(html).not.toContain('打开一个笔记库');
    expect(html).not.toContain('正在打开上次的笔记库');
  });

  it('keeps the library picker when only the opened flag was stored', () => {
    const store = memoryStore();
    store.setItem(VAULT_OPENED_KEY, '1');
    expect(launchPlan(store)).toEqual({ kind: 'welcome', mode: 'library' });
    expect(editorBootState(launchPlan(store), true)).toBe('library');
    const html = renderToStaticMarkup(
      <WelcomeScreen
        mode="library"
        hint={null}
        onOpenSample={() => undefined}
        onOpenFolder={() => undefined}
      />,
    );
    expect(html).toContain('打开一个笔记库');
    expect(html).toContain('打开文件夹');
    expect(html).not.toContain('先打开示例库');
  });

  it('ignores a broken session and drops notes that leave the vault', () => {
    const store = memoryStore();
    store.setItem(VAULT_SESSION_KEY, '{');
    expect(loadVaultSession(store)).toBeNull();
    expect(launchPlan(store)).toEqual({ kind: 'welcome', mode: 'first-run' });

    store.setItem(
      VAULT_SESSION_KEY,
      JSON.stringify({ root: '  /tmp/vault/  ', note: '../secret.md' }),
    );
    expect(loadVaultSession(store)).toEqual({ root: '/tmp/vault', note: null });

    store.setItem('ai-notes.theme', 'dark');
    rememberVaultSession({ root: '/tmp/vault/', note: '银杏目标笔记.md' }, store);
    expect(loadVaultSession(store)).toEqual({ root: '/tmp/vault', note: '银杏目标笔记.md' });
    expect(store.getItem('ai-notes.theme')).toBe('dark');
    expect(store.getItem(VAULT_OPENED_KEY)).toBe('1');
    expect(editorBootState(launchPlan(store), false)).toBe('library');
    expect(editorBootState(launchPlan(store), true)).toBe('restore');
  });

  it('reopens the last local vault and note after a restart', async () => {
    localStorage.setItem('ai-notes.theme', 'dark');
    const fs = acceptanceFiles();
    await useAppStore.getState().openVault(new Vault(folderName(root), fs, root));
    const openedFirst = useAppStore.getState().activePath;
    expect(openedFirst).toMatch(/\.md$/);
    const other = openedFirst === '银杏目标笔记.md' ? '验收首页.md' : '银杏目标笔记.md';
    await useAppStore.getState().openNote(other);
    expect(loadVaultSession(localStorage)?.note).toBe(other);
    await useAppStore.getState().openNote('银杏目标笔记.md');

    expect(loadVaultSession(localStorage)).toEqual({ root, note: '银杏目标笔记.md' });
    expect(localStorage.getItem('ai-notes.theme')).toBe('dark');
    expect(storageKeys().sort()).toEqual(
      ['ai-notes.theme', 'ai-notes.vault-opened', 'ai-notes.vault-session'].sort(),
    );

    restartProcess();
    expect(useAppStore.getState().vault).toBeNull();
    expect(useAppStore.getState().activePath).toBeNull();
    const plan = launchPlan(localStorage);
    expect(editorBootState(plan, true)).toBe('restore');
    if (plan.kind !== 'restore') throw new Error('expected restore');

    const opened = await reopenVaultSession(plan, async (path) => ({
      vault: new Vault(folderName(path), fs, path),
    }));
    expect(opened).toBe(true);
    const restored = useAppStore.getState();
    expect(restored.vault?.root).toBe(root);
    expect(restored.vault?.name).toBe('ai-notes-main-accept-vault');
    expect(restored.activePath).toBe('银杏目标笔记.md');
    expect(restored.tabs.find((tab) => tab.path === '银杏目标笔记.md')?.content).toContain(
      '唯一检索关键词：银杏目标笔记',
    );
    expect(localStorage.getItem('ai-notes.theme')).toBe('dark');

    await useAppStore.getState().openSampleVault();
    expect(useAppStore.getState().vault?.name).toBe('示例库');
    expect(useAppStore.getState().vault?.root).toBeUndefined();
    expect(useAppStore.getState().activePath).toBe('欢迎.md');
    expect(loadVaultSession(localStorage)).toEqual({ root, note: '银杏目标笔记.md' });

    restartProcess();
    const again = launchPlan(localStorage);
    if (again.kind !== 'restore') throw new Error('expected restore');
    const restoredAgain = await reopenVaultSession(again, async (path) => ({
      vault: new Vault(folderName(path), fs, path),
    }));
    expect(restoredAgain).toBe(true);
    expect(useAppStore.getState().activePath).toBe('银杏目标笔记.md');
  });

  it('shows the restore state on the first frame instead of the library picker', () => {
    rememberVaultSession({ root, note: '银杏目标笔记.md' });
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const html = renderToStaticMarkup(<EditorPane />);
    expect(html).toContain('正在打开上次的笔记库');
    expect(html).not.toContain('打开一个笔记库');
    expect(html).not.toContain('先打开示例库');
  });

  it('does not restore a sample vault, and a missing folder leaves the picker', async () => {
    await useAppStore.getState().openSampleVault();
    expect(useAppStore.getState().activePath).toBe('欢迎.md');
    expect(localStorage.getItem(VAULT_SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(VAULT_OPENED_KEY)).toBe('1');
    expect(editorBootState(launchPlan(localStorage), true)).toBe('library');

    const fs = acceptanceFiles();
    await useAppStore.getState().openVault(new Vault(folderName(root), fs, root));
    await useAppStore.getState().openNote('银杏目标笔记.md');
    expect(loadVaultSession(localStorage)?.note).toBe('银杏目标笔记.md');

    class MissingFolder extends MemoryFileSystem {
      override list(): Promise<never> {
        return Promise.reject(new Error('笔记库文件夹不存在'));
      }
    }

    const missing = '/tmp/missing-vault';
    await expect(
      useAppStore.getState().openVault(new Vault('gone', new MissingFolder(), missing)),
    ).rejects.toThrow('笔记库文件夹不存在');
    expect(useAppStore.getState().vault).toBeNull();
    expect(loadVaultSession(localStorage)).toEqual({ root, note: '银杏目标笔记.md' });

    restartProcess();
    const session = loadVaultSession(localStorage);
    if (!session) throw new Error('expected session');
    const opened = await reopenVaultSession(session, async (path) => ({
      vault: new Vault(folderName(path), new MissingFolder(), path),
    }));
    expect(opened).toBe(false);
    expect(useAppStore.getState().vault).toBeNull();
    expect(useAppStore.getState().activePath).toBeNull();
    expect(loadVaultSession(localStorage)).toEqual(session);
  });

  it('falls back inside the vault when the saved note is gone', async () => {
    const fs = acceptanceFiles();
    rememberVaultSession({ root, note: '不存在.md' });
    const session = loadVaultSession(localStorage);
    if (!session) throw new Error('expected session');
    const opened = await reopenVaultSession(session, async (path) => ({
      vault: new Vault(folderName(path), fs, path),
    }));
    expect(opened).toBe(true);
    expect(useAppStore.getState().vault?.root).toBe(root);
    expect(['验收首页.md', '银杏目标笔记.md']).toContain(useAppStore.getState().activePath);
    expect(useAppStore.getState().activePath).not.toBe('不存在.md');
  });

  it('restores a vault with no note after the last tab is closed', async () => {
    const fs = acceptanceFiles();
    await useAppStore.getState().openVault(new Vault(folderName(root), fs, root));
    const path = useAppStore.getState().activePath;
    expect(path).toBeTruthy();
    await useAppStore.getState().closeTab(path ?? '');
    expect(useAppStore.getState().activePath).toBeNull();
    expect(loadVaultSession(localStorage)).toEqual({ root, note: null });

    restartProcess();
    const plan = launchPlan(localStorage);
    if (plan.kind !== 'restore') throw new Error('expected restore');
    const opened = await reopenVaultSession(plan, async (folder) => ({
      vault: new Vault(folderName(folder), fs, folder),
    }));
    expect(opened).toBe(true);
    expect(useAppStore.getState().vault?.root).toBe(root);
    expect(useAppStore.getState().activePath).toBeNull();
  });

  it('restores a renamed note under its new path', async () => {
    const fs = acceptanceFiles();
    await useAppStore.getState().openVault(new Vault(folderName(root), fs, root));
    await useAppStore.getState().openNote('银杏目标笔记.md');
    await useAppStore.getState().renameEntry('银杏目标笔记.md', '银杏改名');
    expect(useAppStore.getState().activePath).toBe('银杏改名.md');
    expect(loadVaultSession(localStorage)?.note).toBe('银杏改名.md');

    restartProcess();
    const plan = launchPlan(localStorage);
    if (plan.kind !== 'restore') throw new Error('expected restore');
    const opened = await reopenVaultSession(plan, async (path) => ({
      vault: new Vault(folderName(path), fs, path),
    }));
    expect(opened).toBe(true);
    expect(useAppStore.getState().activePath).toBe('银杏改名.md');
  });

  it('joins a second restore of the same session onto the first attempt', async () => {
    const fs = acceptanceFiles();
    const session = { root, note: '银杏目标笔记.md' };
    let release: (value: { vault: Vault }) => void = () => undefined;
    const gate = new Promise<{ vault: Vault }>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const first = reopenVaultSession(session, () => {
      calls += 1;
      return gate;
    });
    const second = reopenVaultSession(session, () => {
      calls += 1;
      return Promise.reject(new Error('should join the in-flight restore'));
    });
    expect(second).toBe(first);
    release({ vault: new Vault(folderName(root), fs, root) });
    await expect(first).resolves.toBe(true);
    expect(calls).toBe(1);
    expect(useAppStore.getState().activePath).toBe('银杏目标笔记.md');
  });
});
