# @ai-notes/ui

ai-notes 的设计令牌和基础组件。令牌覆盖颜色、字体、间距、圆角、布局尺寸，以及深浅色切换。组件是一组 React 控件，颜色和尺寸只引用这些 `--an-*` 变量。

`tokens.css` 是令牌的唯一来源，桌面端通过 `@ai-notes/ui/tokens.css` 引用。`src/tokens.ts` 是同一套数值的类型化镜像，改令牌时两处一起改。完整说明在 [docs/design-system.md](../../docs/design-system.md)。组件样式在 `components.css`，文件开头会引入令牌。

```css
@import '@ai-notes/ui/tokens.css';
```

```ts
import { bindTheme, cssVar, cssVarNames } from '@ai-notes/ui';

const stop = bindTheme('system'); // 'system' | 'light' | 'dark'
document.body.style.color = cssVar(cssVarNames.color.textPrimary);
```

浅色变量写在 `:root`。深色变量写在 `[data-theme='dark']`。`bindTheme` 会把解析结果写到 `<html data-theme="light|dark">`：传 `'system'` 时跟随操作系统并在系统切换后更新；传 `'light'` 或 `'dark'` 时固定为手动主题。改偏好前先调用上一次返回的取消函数。

## 组件

```css
@import '@ai-notes/ui/components.css';
```

```tsx
import { Button, Dialog, ToastProvider, useToast } from '@ai-notes/ui';
```

只引用令牌的页面可以继续单独引入 `tokens.css`。用到组件时引入 `components.css` 即可，不必再引一次令牌。悬停和遮罩用 `color-mix` 从已有变量派生，不新增颜色。控件边界用 `--an-border-control`，纯分隔线才用 `--an-border-subtle`。1px 边框不是间距令牌。

图标由调用方传入。桌面壳沿用 Lucide，线宽 1.75，顶栏 14px，侧栏和设置导航 16px。`IconButton` 的 `label` 会写成 `aria-label`。

| 组件               | 做什么                                                                 |
| ------------------ | ---------------------------------------------------------------------- |
| `Button`           | `primary` / `secondary` / `ghost` / `danger`，尺寸 `md` / `sm`         |
| `IconButton`       | 图标按钮。`pressed` 为布尔值时带 `aria-pressed`                        |
| `Input`            | 单行输入。`label` 必填，`hint` 和 `error` 接到描述                     |
| `Textarea`         | 多行输入，关联方式和 `Input` 相同                                      |
| `Select`           | 按钮打开列表。方向键移动，Enter / Space 选中，Esc 关闭                 |
| `Switch`           | `role="switch"`。点按钮或文字都会切换                                  |
| `Tabs`             | 方向键、Home、End 移动，并跳过禁用项。`keepMounted` 保留未选中面板     |
| `Tooltip`          | 悬停或聚焦显示，Esc 关闭。子节点要能聚焦                               |
| `Dialog`           | 模态对话框。Esc、关闭按钮和点击遮罩都会关闭，Tab 在内部循环            |
| `Toast`            | `ToastProvider` + `useToast().push()`。错误是 `alert`，其余是 `status` |
| `CommandPalette`   | 顶部命令面板。输入过滤，上下选择，回车执行                             |
| `SearchResultItem` | 一条搜索结果。`active` 时设置 `aria-current`                           |
| `Panel`            | 可收起分区。标题按钮带 `aria-expanded`                                 |
| `ChatMessage`      | `user` / `assistant` 气泡，或 `citation` 引用卡片                      |
| `SettingsRow`      | 设置表单一行。`htmlFor` 把标签连到右侧控件                             |

`Input`、`Textarea`、`Select`、`Switch` 都可以把 `labelHidden` 设上，让标签只留给读屏。设置行自己有可见标签时用这个。

键盘和读屏：原生按钮保留 Enter / Space。对话框和命令面板打开时锁住背景滚动，关闭后把焦点还回去。危险通知使用 `role="alert"`，其他通知使用 `role="status"`。

预览页在 `apps/ui-preview`，同一页列出每个组件的默认、禁用、错误等状态，顶栏切换浅色、深色或跟随系统：

```bash
pnpm --filter @ai-notes/ui-preview dev
```

## 插件约定

插件样式必须使用这些 `--an-*` 变量，禁止写死颜色（十六进制、`rgb` / `hsl`、具名颜色都不行）。字号、字重、间距、圆角、布局宽度同样走令牌。这样深浅色切换和以后的主题调整才会一起生效。

图标沿用 Lucide。桌面壳的线宽是 1.75，尺寸是 14px 或 16px。

## 颜色

| 变量                  | 用途                           | 浅色      | 深色      |
| --------------------- | ------------------------------ | --------- | --------- |
| `--an-bg-base`        | 页面底                         | `#f6f6f7` | `#1c1c1e` |
| `--an-bg-subtle`      | 侧栏、选中标签、代码块底       | `#f1f1f3` | `#232325` |
| `--an-bg-recess`      | 更深的底，用于按下时混色       | `#e6e6e9` | `#121214` |
| `--an-bg-elevated`    | 编辑区、弹窗、卡片、输入框     | `#ffffff` | `#2e2e30` |
| `--an-text-primary`   | 正文、标题、设置标签           | `#1a1a1a` | `#f5f5f7` |
| `--an-text-secondary` | 次要控件文字                   | `#555555` | `#b0b0b0` |
| `--an-text-tertiary`  | 说明、占位符、状态栏           | `#666666` | `#9c9c9c` |
| `--an-border-subtle`  | 分隔线、卡片轮廓               | `#d9d9de` | `#3a3a3d` |
| `--an-border-control` | 输入框、次要按钮、选中行描边   | `#7e7e7e` | `#848484` |
| `--an-accent`         | 主按钮、焦点环                 | `#1a1a1a` | `#f5f5f7` |
| `--an-on-accent`      | 主按钮上的文字                 | `#ffffff` | `#1c1c1e` |
| `--an-ai`             | 与强调色相同，问答不另做品牌色 | `#1a1a1a` | `#f5f5f7` |
| `--an-ai-subtle`      | 很淡的回答底色                 | `#f3f3f4` | `#343436` |
| `--an-success`        | 成功状态用的文字色             | `#0c6b3c` | `#8fd4ae` |
| `--an-warning`        | 未保存、需要注意               | `#8a5a00` | `#e6c07a` |
| `--an-danger`         | 删除、错误、危险权限           | `#b42318` | `#f3b2aa` |
| `--an-selection`      | 编辑器选区                     | `#868686` | `#6e6e73` |

## 字体

界面字体 `--an-font-ui`：`-apple-system, BlinkMacSystemFont, 'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Segoe UI', sans-serif`。

代码字体 `--an-font-code`：`'JetBrains Mono', 'SF Mono', ui-monospace, 'Sarasa Mono SC', Menlo, Consolas, monospace`。

| 级别  | 字号 | 行高 | 字重 | 用途               |
| ----- | ---- | ---- | ---- | ------------------ |
| H1    | 40px | 48px | 600  | 令牌里的大标题     |
| H2    | 28px | 36px | 600  | 令牌里的二级标题   |
| H3    | 18px | 28px | 600  | 令牌里的三级标题   |
| Body  | 16px | 32px | 400  | 令牌里的正文       |
| UI    | 14px | 22px | 400  | 侧栏、按钮、菜单   |
| Small | 12px | 16px | 400  | 状态栏、说明、引用 |
| Code  | 13px | 22px | 400  | 代码块、行内代码   |

字号变量是 `--an-font-size-*`，行高是 `--an-line-*`，字重是 `--an-font-weight-*`。`*` 为 `h1`、`h2`、`h3`、`body`、`ui`、`small`、`code`。桌面端原文编辑器另把正文行高收成 28px，标题收成 22 / 18 / 16px，见 [设计系统](../../docs/design-system.md)。

## 间距与圆角

间距按 4px 栅格：`--an-space-1` 4px、`--an-space-2` 8px、`--an-space-3` 12px、`--an-space-4` 16px、`--an-space-6` 24px、`--an-space-8` 32px。

圆角：`--an-radius-sm` 4px、`--an-radius-md` 6px、`--an-radius-lg` 8px、`--an-radius-xl` 12px。

阴影：`--an-shadow-sm`、`--an-shadow-md`、`--an-shadow-lg`。颜色用 `color-mix` 从文字色派生，浅色和深色共用。

动效：`--an-motion-fast` 120ms、`--an-motion-base` 180ms。只用于颜色、背景和边框。`prefers-reduced-motion: reduce` 时关掉。

## 布局

| 变量                         | 值    | 含义                       |
| ---------------------------- | ----- | -------------------------- |
| `--an-topbar-height`         | 48px  | 顶栏高度                   |
| `--an-statusbar-height`      | 32px  | 状态栏高度                 |
| `--an-sidebar-width`         | 200px | 令牌里的左栏默认宽度       |
| `--an-sidebar-min-width`     | 180px | 令牌里的左栏下限           |
| `--an-sidebar-max-width`     | 320px | 令牌里的左栏上限           |
| `--an-ai-panel-width`        | 276px | 令牌里的右侧面板默认宽度   |
| `--an-ai-panel-min-width`    | 240px | 令牌里的右侧面板下限       |
| `--an-ai-panel-max-width`    | 420px | 令牌里的右侧面板上限       |
| `--an-editor-max-width`      | 640px | 编辑区正文最大宽度         |
| `--an-dialog-width`          | 480px | 设置对话框宽度             |
| `--an-command-palette-width` | 640px | 命令面板宽度               |
| `--an-command-palette-top`   | 12%   | 命令面板距顶部             |
| `--an-breakpoint-compact`    | 900px | 窄于此宽度时左右栏改为抽屉 |

当前桌面壳的左栏是固定 240px，问答打开后右侧栏是 360px，设置对话框宽到 760px。这些布局写在 `apps/desktop/src/styles.css`，没有改上表的令牌。
