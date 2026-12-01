import type { KeyValueStore } from '../ai/settings';
import { VAULT_OPENED_KEY, welcomeMode, type WelcomeMode } from '../onboarding/guide';

/**
 * 上次打开的真实文件夹，以及当时正在看的笔记。
 * `ai-notes.vault-opened` 只说明曾经打开过库，不能用来恢复路径。
 * 示例库和浏览器里的目录句柄没有磁盘路径，不会写这里。
 */
export const VAULT_SESSION_KEY = 'ai-notes.vault-session';

export interface VaultSession {
  /** 用户选中的文件夹。 */
  root: string;
  /** 退出时正在看的笔记。没有打开笔记时是 null。 */
  note: string | null;
}

export type LaunchPlan =
  ({ kind: 'restore' } & VaultSession) | { kind: 'welcome'; mode: WelcomeMode };

/** 启动画面：恢复上次的库，或进入某一种选库界面。 */
export type EditorBoot = 'restore' | WelcomeMode;

export function rememberVaultSession(session: VaultSession, store?: KeyValueStore): void {
  const target = store ?? browserStore();
  if (!target) return;
  const root = normalizeRoot(session.root);
  if (!root) return;
  const note = typeof session.note === 'string' ? normalizeNote(session.note) : null;
  try {
    target.setItem(VAULT_SESSION_KEY, JSON.stringify({ root, note }));
    target.setItem(VAULT_OPENED_KEY, '1');
  } catch {
    // 隐私模式可能禁用本地存储。这次会话里库已经打开了。
  }
}

export function loadVaultSession(store: KeyValueStore): VaultSession | null {
  let raw: string | null;
  try {
    raw = store.getItem(VAULT_SESSION_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  return parseVaultSession(raw);
}

/** 有文件夹记录就恢复；否则沿用原来的首次引导或选库界面。 */
export function launchPlan(store: KeyValueStore): LaunchPlan {
  const session = loadVaultSession(store);
  if (session) return { kind: 'restore', root: session.root, note: session.note };
  return { kind: 'welcome', mode: welcomeMode(store) };
}

export function shouldReopenLastVault(
  plan: LaunchPlan,
  runningInTauri: boolean,
): plan is Extract<LaunchPlan, { kind: 'restore' }> {
  return runningInTauri && plan.kind === 'restore';
}

export function editorBootState(plan: LaunchPlan, runningInTauri: boolean): EditorBoot {
  if (shouldReopenLastVault(plan, runningInTauri)) return 'restore';
  if (plan.kind === 'welcome') return plan.mode;
  return 'library';
}

function parseVaultSession(raw: string): VaultSession | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const record = parsed as { root?: unknown; note?: unknown };
  if (typeof record.root !== 'string') return null;
  const root = normalizeRoot(record.root);
  if (!root) return null;
  const note = typeof record.note === 'string' ? normalizeNote(record.note) : null;
  return { root, note };
}

function normalizeRoot(root: string): string {
  const trimmed = root.trim();
  if (!trimmed || trimmed.includes('\0')) return '';
  return trimmed.replace(/[\\/]+$/, '') || trimmed;
}

function normalizeNote(note: string): string | null {
  const trimmed = note.trim();
  if (!trimmed || trimmed.includes('\0')) return null;
  const normalized = trimmed.replaceAll('\\', '/');
  if (normalized.startsWith('/')) return null;
  const parts = normalized.split('/');
  if (parts.some((part) => part === '' || part === '.' || part === '..')) return null;
  return normalized;
}

function browserStore(): KeyValueStore | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage;
}
