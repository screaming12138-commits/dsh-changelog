# 更新日志

本文件记录 `dsh-changelog` 各版本面向用户的变更。版本号遵循语义化版本（SemVer）。

## 1.2.0 — 2026-12-29

### 新增

- **DSH 新版本提示**：面板顶部新增 DSH 更新状态条。Host 从安装包 `app-update.yml` 指向的官方桌面更新源并行读取 `stable.yml`、`develop.yml`、`nightly.yml`，按 SemVer（含预发布版本）比较运行版本与当前渠道最新版本。有更新时高亮显示「发现新版本 X」及「当前 Y · 渠道最新版 X」；已是最新或本地版本领先时显示对应状态。单个更新源不可用只记警告，不影响更新日志。
- **显示真实更新渠道**：桌面端通过 DSH 通用设置同源的 preload 桥 `globalThis.dshDesktop.updates.channels` 读取并订阅当前更新渠道（正式版 / 开发版 / 每日构建）；非桌面入口回退到安装包清单的渠道并只读显示，同时标注「仅桌面客户端可修改」。
- **桌面端直接切换更新渠道**：有桌面桥时更新状态条提供下拉框，可直接切换正式版 / 开发版（在通用设置解锁后还提供每日构建），调用官方 `channels.set()`。切换中禁用控件；启动时先订阅再读取，防止过期响应覆盖；保存失败、Promise 拒绝、配置文件异常、保存不确定均显示中文原因并回退选择；其他窗口或 DSH 通用设置中的变更会实时同步，旧提示不会残留。
- **命名澄清**：原 npm 仓库 / GitHub Releases「更新渠道」更名为「数据源」；概览卡片不再显示安装包清单里的渠道字段，避免与真实更新渠道重复或冲突。

### 兼容性与升级

- 要求 DSH `>=0.2.3` 不变，无新增依赖，也不需要配置。桌面客户端升级到 1.2.0 即可看到更新状态条和渠道下拉；普通 Web 入口可看到新版本提示与只读渠道，但不能修改渠道。
- 更新状态从官方桌面更新 feed 只读获取，与 npm / GitHub 日志数据源共同使用现有 5 分钟缓存和刷新按钮。

### English

- **DSH update status.** A status bar at the top of the panel reads the official desktop update feeds (`stable.yml`, `develop.yml`, `nightly.yml`) from the feed base in the packaged `app-update.yml`. It compares the running version against the latest version of the active channel using SemVer precedence, including prereleases. When an update exists it highlights “发现新版本 X” (new version available) with the current and latest version details; up-to-date and local-ahead states are shown as well. A failing feed only adds a warning and never hides the changelog.
- **Real update channel.** In Desktop the panel reads and subscribes to the preload bridge used by DSH General Settings, `globalThis.dshDesktop.updates.channels`, showing the actual channel (Stable, Development, or Nightly when unlocked). Without that bridge (plain Web entry or remote browser) the manifest channel is shown read-only with a “desktop client only” note.
- **Switch channels in the panel.** Desktop windows get a channel select in the update bar that switches between Stable and Development (plus Nightly once unlocked), calling the same official `channels.set()` API as General Settings. The control is disabled while a change is in flight; failures, rejections, configuration errors, and uncertain saves show localized reasons and roll back the selection. Changes made from another window or Settings sync in real time, and stale notices are hidden.
- **Terminology.** The former npm / GitHub Releases “update channel” selector was renamed to “data source” (数据源); the overview no longer repeats the packaged manifest channel as if it were the active setting.
- **Upgrade.** No new dependencies, configuration, or DSH version requirement. The plugin itself still does not write configuration files; channel changes go through the official Desktop bridge.


## 1.1.2 — 2026-12-25

### 安全与兼容性

- **HTTP 路由显式接入 DSH 宿主路由准入。** 面板取数路由 `/dsh-changelog/data` 现在声明 `auth: 'required'`：请求由 DSH WebServer 经 `webserver/authorize` 交给 Connection 校验来源与凭据，只有持有已认证 Peer 的请求才会分发到 resource。未认证的本机请求（包括浏览器里其它网页可能发起的跨站请求）会被宿主拒绝。
- **要求 DSH `>=0.2.3`。** `package.json` 新增 `engines.dsh: ">=0.2.3"`，并移除不再适用的旧 `dsh.compatibility.dshReleases` 声明。DSH 0.2.2 及更早版本的 WebServer 不支持路由 `auth` 字段、会忽略该策略；这些版本上的安装或激活会被 DSH 的兼容性检查拒绝。旧版用户请先升级 DSH，或继续使用 1.1.0。
- **文档同步。** README 与插件详情文档补充了路由准入、版本要求和本版本的更新内容；新增本更新日志。

### 升级说明

- 在 DSH `>=0.2.3` 上升级到 `dsh-changelog@1.1.2` 即可，无需修改任何配置。
- 面板界面、数据来源（npm 仓库 / GitHub Releases 两个独立渠道）、缓存与降级行为均与 1.1.0 相同。
- 旧版 DSH（<0.2.3）无法安装 1.1.2，会继续停留在 1.1.0。

### English

- **Explicit DSH host route admission.** The data route `/dsh-changelog/data` now declares `auth: 'required'`: DSH WebServer resolves the policy and admits requests through `webserver/authorize`, where Connection checks origin and credentials. Only requests carrying an admitted Peer reach the resource; unauthenticated local requests (including cross-site requests from other pages in the browser) are refused by the host.
- **DSH `>=0.2.3` is required.** `package.json` adds `engines.dsh: ">=0.2.3"` and drops the obsolete `dsh.compatibility.dshReleases` map. DSH 0.2.2 and earlier ignore a WebRoute's `auth` field, so DSH's compatibility check now refuses to install or activate this version there. Users on those versions should upgrade DSH or stay on 1.1.0.
- **Docs.** README and the detail documents now describe route admission and the version requirement; this changelog was added.
- **Upgrade.** Install `dsh-changelog@1.1.2` on DSH `>=0.2.3`; no configuration changes are needed. The UI, data sources, caching and fallbacks are the same as 1.1.0.

## 1.1.0 — 2026-12-22

### 新增

- 首次发布：在左侧栏新增「更新日志」图标，点开即显示当前 DSH 客户端版本的变更内容，并可从下拉框切换查看任意历史版本。
- 面板右上角可切换两个独立更新渠道：**npm 仓库**（`@deepseek-ai/dsh` 的版本列表与包内升级指南）与 **GitHub Releases（默认）**（`deepseek-ai/deepseek-harness` 的发布说明，中英按位置配对展示）。
- GitHub 渠道优先走 `api.github.com`，被限流或不可达时依次尝试镜像前缀，最后回退到 `releases.atom`；支持变更搜索、完整对比链接与刷新。
- 数据抓取在 host 半部完成，每个渠道各自缓存 5 分钟；浏览器半部只读同源路由 `/dsh-changelog/data`。
