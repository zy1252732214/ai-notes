# 设计系统

ai-notes 的界面按本地笔记工具来做：中性底、低对比分割、字优先。问答是普通功能，标签就叫「问答」。不使用紫色或靛蓝渐变、发光、火花图标、玻璃拟态或霓虹强调色。

令牌的唯一来源是 [`packages/ui/tokens.css`](../packages/ui/tokens.css)。[`packages/ui/src/tokens.ts`](../packages/ui/src/tokens.ts) 是同一套数值的类型化镜像，两处一起改。组件样式在 [`packages/ui/components.css`](../packages/ui/components.css)，桌面壳在 `apps/desktop/src/styles.css`。业务和插件样式只引用 `--an-*`，不写死颜色、字号、间距或圆角。

## 主题

浅色变量写在 `:root`。深色变量写在 `[data-theme='dark']`。`bindTheme` 把解析结果写到 `<html data-theme="light|dark">`。

- `system`：跟随操作系统，系统切换后更新
- `light` / `dark`：固定

设置对话框左侧有「外观」和「模型」。外观里可以选择跟随系统、浅色或深色，选择后立即预览；取消不保存这次预览。没有 API Key 也可以保存主题。顶栏「更多」里也可以在浅色和深色之间切换。

## 颜色

浅色是中性灰底，深色是中性近黑。主按钮在浅色用近黑，在深色用近白。文字和背景的对比按正文可读来取。

| 变量                  | 用途                         | 浅色      | 深色      |
| --------------------- | ---------------------------- | --------- | --------- |
| `--an-bg-base`        | 页面底                       | `#f6f6f7` | `#1c1c1e` |
| `--an-bg-subtle`      | 侧栏、选中标签、代码块底     | `#f1f1f3` | `#232325` |
| `--an-bg-recess`      | 更深的底，用于按下时混色     | `#e6e6e9` | `#121214` |
| `--an-bg-elevated`    | 编辑区、弹窗、卡片、输入框   | `#ffffff` | `#2e2e30` |
| `--an-text-primary`   | 正文、标题、设置标签         | `#1a1a1a` | `#f5f5f7` |
| `--an-text-secondary` | 次要控件文字                 | `#555555` | `#b0b0b0` |
| `--an-text-tertiary`  | 说明、占位符、状态栏         | `#666666` | `#9c9c9c` |
| `--an-border-subtle`  | 纯分隔线和卡片轮廓           | `#d9d9de` | `#3a3a3d` |
| `--an-border-control` | 输入框、次要按钮、选中行描边 | `#7e7e7e` | `#848484` |
| `--an-accent`         | 主按钮、焦点环               | `#1a1a1a` | `#f5f5f7` |
| `--an-on-accent`      | 主按钮上的文字               | `#ffffff` | `#1c1c1e` |
| `--an-ai`             | 与强调色相同，问答不另做色   | `#1a1a1a` | `#f5f5f7` |
| `--an-ai-subtle`      | 很淡的回答底色               | `#f3f3f4` | `#343436` |
| `--an-success`        | 成功状态用的文字色           | `#0c6b3c` | `#8fd4ae` |
| `--an-warning`        | 未保存、需要注意             | `#8a5a00` | `#e6c07a` |
| `--an-danger`         | 删除、错误                   | `#b42318` | `#f3b2aa` |
| `--an-selection`      | 编辑器选区底色               | `#868686` | `#6e6e73` |

悬停用 `color-mix` 从已有变量派生。分隔线用 `--an-border-subtle`，控件边界用 `--an-border-control`。1px 边框不是间距。

状态栏在笔记已保存时用 `--an-text-tertiary`，不用 `--an-success`。未保存用 `--an-warning`，保存失败用 `--an-danger`。

## 对比度

按 WCAG 2.1 AA。`packages/ui/src/contrast.test.ts` 解析 `tokens.css`，两种主题都要过。

- 正文、次要文字、三级文字，放在 `--an-bg-base`、`--an-bg-subtle`、`--an-bg-elevated` 上，至少 4.5:1。次要文字在 `--an-bg-recess` 上也至少 4.5:1。
- 作为文字使用的强调色、成功色、警告色、危险色，相对编辑区一类背景至少 4.5:1。主按钮上的文字相对强调色也是 4.5:1。
- 输入框、开关轨道、复选框和次要按钮用 `--an-border-control`，相对所在背景至少 3:1。不要把 `--an-border-subtle` 画在这些控件上。
- 纯分隔线和卡片轮廓用 `--an-border-subtle`。它故意浅于控件边框。
- 选区是实色。浅色选区相对三种主要背景至少 3:1，正文色落在选区上至少 4.5:1。深色选区相对编辑区和侧栏至少 3:1。测试允许深色选区相对 `--an-bg-elevated` 低于 3:1，因为选区画在编辑区上，不画在弹层上。选中范围内的文字，包括语法高亮，都改成 `--an-text-primary`。
- 焦点环是 `outline: 2px solid var(--an-accent)`，`outline-offset: 2px`。不用半透明强调色。
- 提问气泡上的「提问」，以及引用路径，用 `--an-text-secondary`。引导上的「推荐」放在 `--an-bg-subtle` 上。

## 字体

界面 `--an-font-ui`：

```text
-apple-system, BlinkMacSystemFont, 'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', 'Noto Sans CJK SC', 'Microsoft YaHei', 'Segoe UI', sans-serif
```

代码 `--an-font-code`：

```text
'JetBrains Mono', 'SF Mono', ui-monospace, 'Sarasa Mono SC', Menlo, Consolas, monospace
```

系统里有中文字体时优先用苹方、冬青黑、思源黑体或微软雅黑。没有 Inter 时落到系统界面字体。

| 级别  | 变量后缀 | 字号 | 行高 | 字重 | 用途                       |
| ----- | -------- | ---- | ---- | ---- | -------------------------- |
| H1    | `h1`     | 40px | 48px | 600  | 令牌里的大标题             |
| H2    | `h2`     | 28px | 36px | 600  | 令牌里的二级标题           |
| H3    | `h3`     | 18px | 28px | 600  | 令牌里的三级标题           |
| Body  | `body`   | 16px | 32px | 400  | 令牌里的正文               |
| UI    | `ui`     | 14px | 22px | 400  | 侧栏、按钮、菜单、设置标签 |
| Small | `small`  | 12px | 16px | 400  | 状态栏、说明、文件夹名     |
| Code  | `code`   | 13px | 22px | 400  | 代码块、行内代码           |

变量名是 `--an-font-size-*`、`--an-line-*`、`--an-font-weight-*`。

原文编辑器仍是 Markdown 源码，不渲染成预览。它在令牌之上把正文行高收成 28px，一级标题 22px / 32px，二级标题 18px / 28px，三级及以下 16px / 28px。代码块仍用 `--an-font-size-code`，底色是 `--an-bg-subtle`。正文栏限制在 `--an-editor-max-width`（640px）两侧留白里，并自动换行。

设置对话框的标题是 14px / 24px / 600，和 32px 的关闭按钮中线对齐，不用上表里的 H3。

## 间距、圆角、阴影、动效

间距是 4px 栅格：

| 变量           | 值   |
| -------------- | ---- |
| `--an-space-1` | 4px  |
| `--an-space-2` | 8px  |
| `--an-space-3` | 12px |
| `--an-space-4` | 16px |
| `--an-space-6` | 24px |
| `--an-space-8` | 32px |

圆角：`--an-radius-sm` 4px，`--an-radius-md` 6px，`--an-radius-lg` 8px，`--an-radius-xl` 12px。输入框、次要按钮和树里的选中行用 `md`。主按钮用 `lg`。设置卡片用 `xl`。

控件高度以 32px 为一档。树里的文件夹和笔记行是 28px。侧栏标题、新建一行和筛选框同为 32px。

阴影：

| 变量             | 用途         |
| ---------------- | ------------ |
| `--an-shadow-sm` | 很轻的浮起   |
| `--an-shadow-md` | 「更多」菜单 |
| `--an-shadow-lg` | 更大的浮层   |

阴影颜色用 `color-mix` 跟文字色走，所以只定义在 `:root`。工作台本身不用投影来分层，靠底色和 1px 分隔线。

动效只有两档：`--an-motion-fast`（120ms）和 `--an-motion-base`（180ms），用在背景、文字色和边框上。不做法位移动画，不加发光或扫光。`prefers-reduced-motion: reduce` 时这些过渡关掉。

焦点用 2px 强调色轮廓，`outline-offset: 2px`。不要去掉 `:focus-visible`。浅色主按钮按下时向 `--an-bg-recess` 混色，静止时仍是近黑。深色主按钮静止时是近白。

## 布局

| 变量                         | 值    | 含义                       |
| ---------------------------- | ----- | -------------------------- |
| `--an-topbar-height`         | 48px  | 顶栏                       |
| `--an-statusbar-height`      | 32px  | 状态栏                     |
| `--an-sidebar-width`         | 200px | 令牌里的左栏默认宽度       |
| `--an-sidebar-min-width`     | 180px | 令牌里的左栏下限           |
| `--an-sidebar-max-width`     | 320px | 令牌里的左栏上限           |
| `--an-ai-panel-width`        | 276px | 令牌里的右侧面板默认宽度   |
| `--an-ai-panel-min-width`    | 240px | 令牌里的右侧面板下限       |
| `--an-ai-panel-max-width`    | 420px | 令牌里的右侧面板上限       |
| `--an-editor-max-width`      | 640px | 正文栏                     |
| `--an-dialog-width`          | 480px | 一般对话框                 |
| `--an-command-palette-width` | 640px | 命令面板和搜索             |
| `--an-command-palette-top`   | 12%   | 面板距视口顶部             |
| `--an-breakpoint-compact`    | 900px | 窄于此宽度时左右栏改为抽屉 |

当前桌面壳没有按上面的侧栏令牌去拖宽度。左栏是固定 240px。问答打开后，右侧栏是 360px，和编辑区并排，不盖住正文。设置对话框宽到 `min(100%, 760px)`，比一般对话框宽，因为左侧有导航。

没打开笔记库时不显示问答。打开笔记后问答默认收起，点顶栏「问答」才展开。`Ctrl/Cmd+J` 同样开关右侧面板。

## 组件

基础控件在 `@ai-notes/ui`：`Button`、`IconButton`、`Input`、`Textarea`、`Select`、`Switch`、`Tabs`、`Tooltip`、`Dialog`、`Toast`、`CommandPalette`、`SearchResultItem`、`Panel`、`ChatMessage`、`SettingsRow`。

桌面壳里的图标用 Lucide，线宽 1.75。顶栏图标 14px，侧栏操作和设置导航 16px。文件树的每一行是文字，文件夹只有折叠箭头，不在每一行上再画文档图标。当前笔记是升高的底加 1px `--an-border-control` 内描边，圆角 6px。它所在的文件夹不再套同一圈描边。

设置是左导航加右侧卡片。「外观」只有主题。「模型」是提供方、地址、模型、嵌入模型，密钥单独一张卡片。说明文字用三级色，标签用 14px 主色。嵌入模型留空时只用全文检索，不请求嵌入接口。清除密钥只删掉当前提供方已保存的密钥，地址和模型保留；取消不会清掉已保存的密钥。密钥为空时，问答在发出请求之前就被挡住。

提问在问答栏底部。没有草稿时「发送」是 32px 的描边按钮；有草稿后变成实心主按钮。回答是普通正文。引用是带路径的短卡片。搜索和命令面板都是顶部浮层，宽 640px。

预览页：

```bash
pnpm --filter @ai-notes/ui-preview dev
```
