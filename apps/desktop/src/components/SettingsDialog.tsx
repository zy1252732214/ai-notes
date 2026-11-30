import { Button, Dialog, Input, Select, SettingsRow } from '@ai-notes/ui';
import { Box, Palette } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  defaultAiSettings,
  loadAiSettings,
  normalizeAiSettings,
  saveAiSettings,
  secretsInKeychain,
  withoutActiveApiKey,
  type AiProviderId,
  type AiSettings,
  type ProviderSettings,
} from '../ai/settings';
import { getNoteIndex } from '../search/client';
import { useAppStore, type ThemeMode } from '../store';
import { applyTheme } from '../theme';
import { commitDialogSave } from './settingsSave';

export function SettingsDialog() {
  const open = useAppStore((state) => state.settingsOpen);
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);
  const themeMode = useAppStore((state) => state.themeMode);
  const setThemeMode = useAppStore((state) => state.setThemeMode);
  const [draft, setDraft] = useState<AiSettings>(defaultAiSettings);
  const [themeDraft, setThemeDraft] = useState<ThemeMode>(themeMode);
  const [section, setSection] = useState<'appearance' | 'model'>('appearance');
  const [error, setError] = useState<string | null>(null);
  const themeWhenOpened = useRef<ThemeMode>(themeMode);

  useEffect(() => {
    if (!open) return;
    const current = useAppStore.getState().themeMode;
    themeWhenOpened.current = current;
    setThemeDraft(current);
    setDraft(loadAiSettings());
    setSection('appearance');
    setError(null);
  }, [open]);

  const dismiss = () => {
    applyTheme(themeWhenOpened.current);
    setThemeDraft(themeWhenOpened.current);
    setSettingsOpen(false);
  };

  const active = draft.provider === 'ollama' ? draft.ollama : draft.openai;
  const secure = secretsInKeychain();

  const updateActive = (patch: Partial<ProviderSettings>) => {
    setDraft((current) => {
      const key = current.provider;
      return { ...current, [key]: { ...current[key], ...patch } };
    });
    setError(null);
  };

  return (
    <Dialog
      open={open}
      onClose={dismiss}
      title="设置"
      footer={
        <div className="settings-footer">
          {error ? (
            <p className="ai-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="settings-footer-actions">
            <Button onClick={dismiss}>取消</Button>
            <Button
              variant="primary"
              onClick={() => {
                void (async () => {
                  const result = await commitDialogSave({
                    draft,
                    theme: themeDraft,
                    rememberTheme: (theme) => {
                      themeWhenOpened.current = theme;
                      setThemeMode(theme);
                    },
                    saveAi: (next) => saveAiSettings(normalizeAiSettings(next)),
                  });
                  if (result.error) {
                    setError(result.error);
                    if (/接口|模型|密钥|API/.test(result.error)) setSection('model');
                  }
                  if (!result.closed) return;
                  void getNoteIndex()?.syncEmbeddings();
                  setSettingsOpen(false);
                })();
              }}
            >
              保存
            </Button>
          </div>
        </div>
      }
    >
      <div className="ai-settings">
        <div className="settings-shell">
          <nav
            className="settings-nav"
            aria-label="设置分段"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
              event.preventDefault();
              setSection((current) => (current === 'appearance' ? 'model' : 'appearance'));
            }}
          >
            <button
              type="button"
              id="settings-nav-appearance"
              aria-current={section === 'appearance' ? 'true' : undefined}
              onClick={() => setSection('appearance')}
            >
              <Palette size={16} strokeWidth={1.75} aria-hidden="true" />
              外观
            </button>
            <button
              type="button"
              id="settings-nav-model"
              aria-current={section === 'model' ? 'true' : undefined}
              onClick={() => setSection('model')}
            >
              <Box size={16} strokeWidth={1.75} aria-hidden="true" />
              模型
            </button>
          </nav>
          <div className="settings-pane">
            <p className="settings-privacy">
              {secure
                ? 'API Key 存在系统钥匙串里。其余设置只在这台设备上，不会写进笔记库。'
                : '密钥和其余设置只在这台设备上，不会写进笔记库。'}
            </p>
            <div className="settings-stage">
              <div
                className={section === 'appearance' ? 'settings-stack' : 'settings-stack is-off'}
                inert={section !== 'appearance'}
              >
                <section className="settings-card" aria-labelledby="settings-nav-appearance">
                  <SettingsRow
                    label="主题"
                    htmlFor="theme-mode"
                    description="跟随系统，或固定为浅色、深色。"
                  >
                    <Select
                      id="theme-mode"
                      label="主题"
                      labelHidden
                      value={themeDraft}
                      options={[
                        { value: 'system', label: '跟随系统' },
                        { value: 'light', label: '浅色' },
                        { value: 'dark', label: '深色' },
                      ]}
                      onChange={(value) => {
                        const next = value as ThemeMode;
                        setThemeDraft(next);
                        applyTheme(next);
                      }}
                    />
                  </SettingsRow>
                </section>
              </div>
              <div
                className={section === 'model' ? 'settings-stack' : 'settings-stack is-off'}
                inert={section !== 'model'}
              >
                <section className="settings-card" aria-labelledby="settings-nav-model">
                  <SettingsRow
                    label="提供方"
                    htmlFor="ai-provider"
                    description="OpenAI 兼容接口，或本机 Ollama。"
                  >
                    <Select
                      id="ai-provider"
                      label="提供方"
                      labelHidden
                      value={draft.provider}
                      options={[
                        { value: 'openai', label: 'OpenAI 兼容' },
                        { value: 'ollama', label: 'Ollama' },
                      ]}
                      onChange={(value) => {
                        setDraft((current) => ({ ...current, provider: value as AiProviderId }));
                        setError(null);
                      }}
                    />
                  </SettingsRow>
                  <SettingsRow label="接口地址" htmlFor="ai-base-url">
                    <Input
                      id="ai-base-url"
                      label="接口地址"
                      labelHidden
                      value={active.baseUrl}
                      spellCheck={false}
                      onChange={(event) => updateActive({ baseUrl: event.target.value })}
                    />
                  </SettingsRow>
                  <SettingsRow label="模型" htmlFor="ai-model">
                    <Input
                      id="ai-model"
                      label="模型"
                      labelHidden
                      value={active.model}
                      spellCheck={false}
                      onChange={(event) => updateActive({ model: event.target.value })}
                    />
                  </SettingsRow>
                  <SettingsRow
                    label="嵌入模型"
                    htmlFor="ai-embed-model"
                    description="留空则只用全文检索，不会请求嵌入接口。只提供对话的服务保持留空。"
                  >
                    <Input
                      id="ai-embed-model"
                      label="嵌入模型"
                      labelHidden
                      value={draft.embedModel}
                      spellCheck={false}
                      placeholder={
                        draft.provider === 'ollama' ? 'nomic-embed-text' : '留空，只用全文'
                      }
                      onChange={(event) => {
                        setDraft((current) => ({ ...current, embedModel: event.target.value }));
                        setError(null);
                      }}
                    />
                  </SettingsRow>
                </section>
                <section className="settings-card" aria-label="密钥">
                  <SettingsRow
                    label="API Key"
                    htmlFor="ai-api-key"
                    description={
                      draft.provider === 'ollama'
                        ? '本机 Ollama 通常不需要。留空并保存会清除已填写的密钥。'
                        : secure
                          ? '存在系统钥匙串里。留空并保存会从钥匙串删掉，接口地址和模型保留。取消不会清除。'
                          : '只存在本地。留空并保存会清除已保存的密钥，接口地址和模型保留。取消不会清除。'
                    }
                  >
                    <div className="settings-key-line">
                      <Input
                        id="ai-api-key"
                        label="API Key"
                        labelHidden
                        type="password"
                        autoComplete="off"
                        value={active.apiKey}
                        onChange={(event) => updateActive({ apiKey: event.target.value })}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={!active.apiKey}
                        onClick={() => {
                          setDraft((current) => withoutActiveApiKey(current));
                          setError(null);
                        }}
                      >
                        清除密钥
                      </Button>
                    </div>
                  </SettingsRow>
                </section>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
