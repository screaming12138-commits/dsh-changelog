# 更新日志面板（dsh-changelog）

在左侧栏加一个图标，点开就是更新日志面板：默认显示**当前 dsh 客户端版本**的变更内容，也可以从下拉框里切换到任意已发布版本。

面板右上角可以切换**更新渠道**，两个渠道的数据来源完全独立：

| 渠道 | 版本列表 | 变更正文 |
| --- | --- | --- |
| npm 仓库 | npm registry `@deepseek-ai/dsh` 的 `versions` / `time` / `dist-tags` | 包内 `docs/upgrade-guide/README.md`，一份文件覆盖全部历史版本 |
| GitHub Releases（默认） | `deepseek-ai/deepseek-harness` 的 Releases | 每个 release 的正文，按 `<h3 id="cn-…">` / `<h3 id="en-…">` 切成中英两半后按位置配对 |

两个渠道共用的信息：当前版本、渠道、构建号取自安装包清单 `resources/app.asar/package.json`（`version`、`dshDesktopUpdateChannel`、`dshBuildCommit`）。

抓取和解析都在 host 半部完成，每个渠道各自缓存 5 分钟；浏览器半部只读同源路由 `/dsh-changelog/data`（默认 GitHub Releases，可带 `?channel=npm` 与 `?refresh=<任意值>`），相对 `document.baseURI` 解析，桌面 `dsh-app://app/` 与带部署前缀的 Web 入口都能命中。

## npm 渠道：「版本 → 变更」的对应关系

`docs/upgrade-guide/README.md` 里的 `## v<T>` 一节写的是**从 vT 升级到下一个版本**要做的改动，vT 是升级前的版本，不是目标版本。所以面板把一节拆成两个角度：

- **升级到 vX 的变更** ← 版本序列里 vX 的前一个版本那一节（例如看当前 `0.2.2-rc.5`，读到的是 `## v0.2.2-rc.4`）
- **离开 vX 时需要注意的迁移项** ← `## vX` 那一节

补丁版本通常没有独立分节，面板会说明「这个版本没有单独的升级说明」，而不是假装空列表。

## GitHub 渠道：一个 release 的正文怎么读

官方 Releases 的正文是双语的：开头一行 `[中文](#cn-<tag>) | [English](#en-<tag>)` 语言切换，接着中英两段结构完全对应的分组与条目。面板按下面的规则还原：

- `<h3 id="cn-<tag>">新增功能</h3>` 与后续的普通 markdown `### 体验优化` 都当作分组标题；`- 条目 @作者` 是条目，紧跟在后面的非列表行会并入上一条；
- `#cn-` 锚点把内容切成中文区与英文区，中英两组按**出现位置**配对，于是每条变更同时带着中文摘要与英文原文；
- 中文优先显示，英文原文作为悬浮提示，同时参与搜索匹配；
- 末尾 `Full Changelog: …/compare/a...b` 抽取成「完整对比」链接；
- 中文组名与英文组名分别作为卡片标题和副标题。

取数顺序：`api.github.com` → 镜像前缀（`gh-proxy.com`、`ghfast.top`）→ `releases.atom`。atom 回退只包含最近 10 个版本，面板会在「附加信息」里说明。API 返回 403/429 时会先重试一次再换镜像。

## 界面

- 侧栏图标固定在面板图标区，order 30；`id` 与主面板的 `key` 相同（`dsh-changelog`），点图标即切换到该面板。
- 界面固定中文：标题「更新日志」+ 副标题；右上角是**渠道下拉**（默认 GitHub Releases，可切到 npm 仓库）与刷新按钮。加载中与失败卡片上同样可以切换渠道。
- 切换渠道会清空已选版本与搜索词——两个渠道的版本列表不同，保留旧选择只会指向不存在的版本。
- 概览卡片：当前（或所选）版本号大号显示、`最新`/`预发布` 徽章，下面是元信息。npm 渠道为发布时间、更新渠道、构建、数据获取时间；GitHub 渠道为发布时间、标签、数据获取时间、数据来源（GitHub API / GitHub Atom）。
- 工具行：版本下拉框（带发布时间）、变更搜索框、「回到当前版本」（仅在查看其它版本时出现）。
- npm 正文：两张卡片——**升级到 vX 的变更** 与 **离开 vX 时的迁移项**，各带条数徽章与一句说明；每条是品牌色圆点 + 中文摘要 + 「查看指南」外链。
- GitHub 正文：每个分组一张卡片（标题中文、副标题英文），每条是圆点 + 中文摘要 + 外链区块；概览卡片下方还有「在 GitHub 打开」「完整对比」「GitHub Releases」三个外链。
- 面板宽度铺满主栏（左右各 26px 内边距），窄屏（≤760px）工具行与顶栏改为竖排。
- 样式通过固定 id 的 `<style>` 元素注入（`dsh-changelog-style`），bundle 重载时覆盖同一元素，不会堆叠。

## 失败时

- registry 取不到：面板仍显示当前版本的指南内容，并提示「没有取到版本列表」。
- 指南取不到：面板仍显示版本列表与发布时间，并提示「没有取到升级说明」。
- GitHub 的 API 与 atom 都取不到：显示错误卡片和重试按钮，错误文本直接列出每个尝试过的 URL 与失败原因。
- GitHub 只能取到 atom：正常渲染，并在「附加信息」里说明只包含最近 10 个版本。

## 权限与副作用

- 只注册两个 Slot 和一条只读 GET/HEAD 路由 `/dsh-changelog/data`；不写文件、不改配置、不起定时器。
- 路由显式声明 `auth: 'required'`，接入 DSH 宿主的原生路由准入：WebServer 经 `webserver/authorize` 交给 Connection 校验来源与凭据，只有拿到已认证 Peer 的请求才会分发到 resource；未认证请求由宿主返回 401/403/503。
- `engines.dsh` 为 `>=0.2.3`：DSH 0.2.2 及更早的 WebServer 不认识路由的 `auth` 字段，会直接忽略它，因此这些旧宿主会拒绝安装/激活 1.1.2 及更高版本。
- 网络请求只发往公开只读端点：npm registry、unpkg、jsdelivr，以及 `api.github.com` / `github.com`（含 `gh-proxy.com`、`ghfast.top` 镜像前缀）。

## 实现约束（改这个插件前先读）

- 浏览器半部拿到的 `ctx` 是受限代理：直接读一个没在 `inject` 里声明的服务会抛 `cannot get property "<name>" without inject`，整个 `apply` 随之失败，而页面只会显示 `loaded without registering`。可选服务一律走 `ctx.get('name')` 判空后再用。
- 包的 `dsh.client.inject` 只能列真实的 client 模块包名（如 `@deepseek-ai/dsh-client-locale`）。`slots`、`styles` 这类由内核/Builtin 提供的服务不是可加载模块，写进 `dsh.client.inject` 会让条目永远等不到依赖。
- 同理，`inject: ['slots','locale','styles']` 里写 `styles` 会让 `apply` 直接抛错、两个 Slot 都注册不上（实测侧栏条目会消失）。样式改走 `document.head` 里的固定 id `<style>` 元素。
- 渠道是前端状态：`useChangelog(channel)` 以 `[channel, attempt]` 为依赖重新取数，host 侧按渠道各自缓存，因此来回切换不会重复打网络。
