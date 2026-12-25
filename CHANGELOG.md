# 更新日志

本文件记录 `dsh-changelog` 各版本面向用户的变更。版本号遵循语义化版本（SemVer）。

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
