# 更新日志面板（dsh-changelog）

在左侧栏加一个图标，点开就是更新日志面板：默认显示**当前 dsh 客户端版本**的变更内容，也可以从下拉框里切换到任意已发布版本。

面板右上角可以切换**数据源**（更新日志来源），它与 DSH 自身的**更新渠道**是两件不同的事。两个日志数据源完全独立：

| 数据源 | 版本列表 | 变更正文 |
| --- | --- | --- |
| npm 仓库 | npm registry `@deepseek-ai/dsh` 的 `versions` / `time` / `dist-tags` | 包内 `docs/upgrade-guide/README.md`，一份文件覆盖全部历史版本 |
| GitHub Releases（默认） | `deepseek-ai/deepseek-harness` 的 Releases | 每个 release 的正文，按 `<h3 id="cn-…">` / `<h3 id="en-…">` 切成中英两半后按位置配对 |

当前版本与构建号取自安装包清单 `resources/app.asar/package.json`（`version`、`dshBuildCommit`）；`dshDesktopUpdateChannel` 仅在非桌面环境、拿不到桌面桥时作为当前渠道的回退值。真实更新渠道与更新提示见下一节。

抓取和解析都在 host 半部完成，每个日志数据源各自缓存 5 分钟；DSH 更新源也在同一 payload 中获取，并共用缓存与刷新；浏览器半部只读同源路由 `/dsh-changelog/data`（默认 GitHub Releases，可带 `?channel=npm` 与 `?refresh=<任意值>`），相对 `document.baseURI` 解析，桌面 `dsh-app://app/` 与带部署前缀的 Web 入口都能命中。

## DSH 更新状态与更新渠道

### 更新源与版本比较

- host 从打包资源根目录的 `app-update.yml` 读取 `url` 字段（官方桌面更新源的基础地址），并并行 GET `<url>/stable.yml`、`<url>/develop.yml`、`<url>/nightly.yml`，解析其中的 `version` 与 `releaseDate`。
- 结果写入 payload 的 `updates.feedBase` 与 `updates.channels[stable|develop|nightly]`，单渠道形状为 `{ version, publishedAt, sourceUrl, newer, upToDate }` 或 `null`。
- `compareVersions(left, right)` 按 SemVer 优先级比较，支持数字核心与预发布标识（数字标识按数值比较，并遵循“预发布 < 正式版”）。`newer` 表示运行版本低于该渠道最新版，`upToDate` 表示两者相等；本地版本更高时两者均为假。
- 找不到 `app-update.yml` 时三个渠道保持 `null` 且不产生警告；单个 feed 抓取/解析失败会追加到 `warnings`，面板对应显示「暂无法确认最新版本」，不影响日志内容。当前版本不是合法 SemVer 或缺失时无法比较，同样显示暂无法确认。
- 更新数据与日志一起缓存 5 分钟，刷新按钮绕过缓存；不启动定时器。

### 当前渠道的读取与订阅

- 桌面端通过 preload 暴露的 `globalThis.dshDesktop` 读取渠道：要求 `protocolVersion === 1` 且 `updates.channels` 具备 `get`、`set`、`subscribe` 方法。该接口与 DSH 通用设置的更新渠道相同，渠道值 `stable` / `develop` / `nightly` 分别显示为 正式版 / 开发版 / 每日构建。
- Hook 先 `subscribe` 再 `get`，并用递增 revision 忽略订阅建立后才返回的旧 `get` 快照，避免切换期间被过期状态覆盖。订阅回调收到其他窗口或 DSH 通用设置发起的变更后实时更新界面。
- 没有桌面桥（普通 Web 入口、远程浏览器）时回退到清单的 `dshDesktopUpdateChannel`（需为三种渠道之一，否则显示「不可用」），并在状态条标注「仅桌面客户端可修改」。
- 当前渠道决定展示哪一条 feed 的更新提示；渠道读取失败时不显示猜测的更新状态，而是显示读取错误说明。

### 桌面端切换渠道

- 有桌面桥时，状态条右侧显示「更新渠道」下拉框，选项始终包含 正式版 / 开发版；当 `unlocked === true` 或当前渠道为 `nightly` 时才增加 每日构建（与 DSH 通用设置的解锁规则一致；本插件不提供解锁入口）。
- 选择其它渠道会调用 `channels.set(next)`，随后处理返回结果：
  - `applied`：显示「更新渠道已切换为 X」成功提示，并按 `result.state` 及后续订阅状态刷新当前渠道与更新提示；
  - `unchanged`：不显示提示；
  - `failed`：按 `reason` 显示中文原因（`save` 保存失败、`format` 配置文件格式有误、`permission` 无写入权限、`apply` 设置保存异常、`uncertain` 设置保存异常等），控件回退到实际渠道；
  - Promise 拒绝/抛错：视为结果不确定，显示「设置保存异常」并回退。
- 切换期间（本地下拉请求或桌面 state 的 `changing === true`）禁用控件并标记 `aria-busy`。控件显示的临时选择在请求结束后以桌面返回的 state 为准，因此失败时下拉自动回到真实渠道。
- 操作提示会记录当时的渠道、解锁状态与错误签名；只要当前桌面 state 与签名不再匹配（例如在 DSH 通用设置或另一个窗口切换了渠道），旧提示就不再显示，避免误导；`changing === true` 期间同样不显示旧提示。
- 状态异常：读取失败显示「无法读取更新渠道状态，请重启应用。」；`state.error === 'format'` 显示「配置文件异常，更新已暂停」，其它 `state.error` 显示通用应用失败提示。
- 插件自身不直接读写 DSH 桌面配置文件，而是调用官方 Electron 桥（与通用设置同一 IPC），由桌面端保存配置并驱动 updater。


## npm 数据源：「版本 → 变更」的对应关系

`docs/upgrade-guide/README.md` 里的 `## v<T>` 一节写的是**从 vT 升级到下一个版本**要做的改动，vT 是升级前的版本，不是目标版本。所以面板把一节拆成两个角度：

- **升级到 vX 的变更** ← 版本序列里 vX 的前一个版本那一节（例如看当前 `0.2.2-rc.5`，读到的是 `## v0.2.2-rc.4`）
- **离开 vX 时需要注意的迁移项** ← `## vX` 那一节

补丁版本通常没有独立分节，面板会说明「这个版本没有单独的升级说明」，而不是假装空列表。

## GitHub 数据源：一个 release 的正文怎么读

官方 Releases 的正文是双语的：开头一行 `[中文](#cn-<tag>) | [English](#en-<tag>)` 语言切换，接着中英两段结构完全对应的分组与条目。面板按下面的规则还原：

- `<h3 id="cn-<tag>">新增功能</h3>` 与后续的普通 markdown `### 体验优化` 都当作分组标题；`- 条目 @作者` 是条目，紧跟在后面的非列表行会并入上一条；
- `#cn-` 锚点把内容切成中文区与英文区，中英两组按**出现位置**配对，于是每条变更同时带着中文摘要与英文原文；
- 中文优先显示，英文原文作为悬浮提示，同时参与搜索匹配；
- 末尾 `Full Changelog: …/compare/a...b` 抽取成「完整对比」链接；
- 中文组名与英文组名分别作为卡片标题和副标题。

取数顺序：`api.github.com` → 镜像前缀（`gh-proxy.com`、`ghfast.top`）→ `releases.atom`。atom 回退只包含最近 10 个版本，面板会在「附加信息」里说明。API 返回 403/429 时会先重试一次再换镜像。

## 界面

- 侧栏图标固定在面板图标区，order 30；`id` 与主面板的 `key` 相同（`dsh-changelog`），点图标即切换到该面板。
- 界面固定中文：标题「更新日志」+ 副标题；右上角是**数据源下拉**（日志来源，默认 GitHub Releases，可切到 npm 仓库）与刷新按钮。加载中与失败卡片上同样可以切换数据源。标题下方是 **DSH 更新状态条**：左侧显示「发现新版本 X」与「当前 Y · 渠道最新版 X」（有新版时整条高亮），或已是/高于最新版、检查中、暂无法确认等状态；右侧是当前更新渠道（桌面端为下拉框，非桌面为只读文本）。
- 切换数据源会清空已选版本与搜索词——两个数据源的版本列表不同，保留旧选择只会指向不存在的版本。
- 概览卡片：当前（或所选）版本号大号显示、`最新`/`预发布` 徽章，下面是元信息。npm 数据源为发布时间、构建、数据获取时间；GitHub 数据源为发布时间、标签、数据获取时间、数据来源（GitHub API / GitHub Atom）。当前更新渠道统一显示在顶部状态条，不再从清单重复展示。
- 工具行：版本下拉框（带发布时间）、变更搜索框、「回到当前版本」（仅在查看其它版本时出现）。
- npm 正文：两张卡片——**升级到 vX 的变更** 与 **离开 vX 时的迁移项**，各带条数徽章与一句说明；每条是品牌色圆点 + 中文摘要 + 「查看指南」外链。
- GitHub 正文：每个分组一张卡片（标题中文、副标题英文），每条是圆点 + 中文摘要 + 外链区块；概览卡片下方还有「在 GitHub 打开」「完整对比」「GitHub Releases」三个外链。
- 面板宽度铺满主栏（左右各 26px 内边距），窄屏（≤760px）工具行与顶栏改为竖排。
- 样式通过固定 id 的 `<style>` 元素注入（`dsh-changelog-style`），bundle 重载时覆盖同一元素，不会堆叠。

## 失败时

- registry 取不到：面板仍显示当前版本的指南内容，并提示「没有取到版本列表」。
- 指南取不到：面板仍显示版本列表与发布时间，并提示「没有取到升级说明」。
- GitHub 的 API 与 atom 都取不到：显示错误卡片和重试按钮，错误文本直接列出每个尝试过的 URL 与失败原因。
- DSH 更新源取不到或无法比较版本：更新日志照常显示，状态条显示「暂无法确认最新版本」，单个源的错误放在「警告」折叠块中，不影响其它渠道。

- GitHub 只能取到 atom：正常渲染，并在「附加信息」里说明只包含最近 10 个版本。

## 权限与副作用

- 只注册两个 Slot 和一条只读 GET/HEAD 路由 `/dsh-changelog/data`；不直接写文件、不起定时器。唯一会改变外部状态的路径是用户在桌面端主动切换更新渠道：插件调用官方 Electron 桌面桥的 `channels.set()`，由 DSH 桌面端自行保存设置并驱动 updater。
- 路由显式声明 `auth: 'required'`，接入 DSH 宿主的原生路由准入：WebServer 经 `webserver/authorize` 交给 Connection 校验来源与凭据，只有拿到已认证 Peer 的请求才会分发到 resource；未认证请求由宿主返回 401/403/503。
- `engines.dsh` 为 `>=0.2.3`：DSH 0.2.2 及更早的 WebServer 不认识路由的 `auth` 字段，会直接忽略它，因此这些旧宿主会拒绝安装/激活 1.1.2 及更高版本。
- `/dsh-changelog/data` 的网络请求只发往公开只读端点：npm registry、unpkg、jsdelivr，`api.github.com` / `github.com`（含 `gh-proxy.com`、`ghfast.top` 镜像前缀），以及安装包 `app-update.yml` 指向的官方 DSH 更新 feed（当前为 `download.deepseek.com/dsh-desk/feeds/...` 下的 `stable.yml` / `develop.yml` / `nightly.yml`）。

## 实现约束（改这个插件前先读）

- 浏览器半部拿到的 `ctx` 是受限代理：直接读一个没在 `inject` 里声明的服务会抛 `cannot get property "<name>" without inject`，整个 `apply` 随之失败，而页面只会显示 `loaded without registering`。可选服务一律走 `ctx.get('name')` 判空后再用。
- 包的 `dsh.client.inject` 只能列真实的 client 模块包名（如 `@deepseek-ai/dsh-client-locale`）。`slots`、`styles` 这类由内核/Builtin 提供的服务不是可加载模块，写进 `dsh.client.inject` 会让条目永远等不到依赖。
- 同理，`inject: ['slots','locale','styles']` 里写 `styles` 会让 `apply` 直接抛错、两个 Slot 都注册不上（实测侧栏条目会消失）。样式改走 `document.head` 里的固定 id `<style>` 元素。
- 日志数据源是前端状态：`useChangelog(channel)` 以 `[channel, attempt]` 为依赖重新取数，host 侧按数据源各自缓存，因此来回切换不会重复打网络。DSH 更新渠道不是 Host 设置服务，只能从 `globalThis.dshDesktop` 桌面桥读写；普通浏览器/非桌面主帧没有该桥，必须保留只读回退。
- 桌面渠道桥只在 `protocolVersion === 1` 时视为可用；订阅回调与 `get()` 是两条异步路径，必须保证先订阅、再读取并用 revision 防止旧 `get()` 覆盖较新的推送状态。
