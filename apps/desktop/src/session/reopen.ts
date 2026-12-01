import type { Vault } from '@ai-notes/core';
import type { PluginStorage } from '@ai-notes/plugin-host';
import { useAppStore } from '../store';
import type { VaultSession } from './vaultSession';

export interface OpenedRoot {
  vault: Vault;
  plugins?: PluginStorage;
}

let inflight: { key: string; task: Promise<boolean> } | null = null;

/** 测试用：清掉这次进程里合并过的恢复任务。 */
export function resetVaultSessionReopenForTests(): void {
  inflight = null;
}

/**
 * 重新打开上次的文件夹和笔记。
 * 严格模式会把启动效果跑两遍，第二次加入同一次打开，避免互相拆掉。
 */
export function reopenVaultSession(
  session: VaultSession,
  openRoot: (root: string) => Promise<OpenedRoot | null>,
): Promise<boolean> {
  const key = `${session.root}\0${session.note ?? ''}`;
  if (inflight?.key === key) return inflight.task;
  const task = performReopen(session, openRoot);
  inflight = { key, task };
  return task;
}

async function performReopen(
  session: VaultSession,
  openRoot: (root: string) => Promise<OpenedRoot | null>,
): Promise<boolean> {
  try {
    const opened = await openRoot(session.root);
    if (!opened || opened.vault.root !== session.root) return false;
    await useAppStore.getState().openVault(opened.vault, opened.plugins, { note: session.note });
  } catch {
    // 文件夹读不到时，openVault 会把这次打开撤掉，界面回到选库。
  }
  return useAppStore.getState().vault?.root === session.root;
}
