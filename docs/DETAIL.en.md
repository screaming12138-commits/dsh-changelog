# Changelog panel (dsh-changelog)

A left-sidebar icon that opens a changelog panel: it shows what changed in the **running dsh client version** by default, and any published release can be picked from the dropdown.

The panel header switches between two **data sources** (where changelog notes come from), which is different from DSH's own **update channel**. The two log data sources are independent:

| Data source | Release list | Notes |
| --- | --- | --- |
| npm registry | `versions` / `time` / `dist-tags` of `@deepseek-ai/dsh` | `docs/upgrade-guide/README.md` inside the package: one file covering every past release |
| GitHub Releases (default) | the Releases of `deepseek-ai/deepseek-harness` | each release body, split into its Chinese and English halves at `<h3 id="cn-…">` / `<h3 id="en-…">` and paired by position |

The running version and build commit come from the installed manifest `resources/app.asar/package.json` (`version`, `dshBuildCommit`). `dshDesktopUpdateChannel` is only the fallback channel shown when no Desktop bridge is available. See the next section for the real update channel and update notice.

Fetching and parsing happen in the host half; each log data source is cached for five minutes. The DSH update feeds are fetched in the same payload and share that cache and refresh. The browser half only reads the same-origin route `/dsh-changelog/data` (GitHub Releases by default; optionally with `?channel=npm` and `?refresh=<any>`), resolved against `document.baseURI` so both the desktop `dsh-app://app/` page and a prefixed web deployment reach it.

## DSH update status and update channel

### Feeds and version comparison

- The host reads the `url` field from `app-update.yml` in the packaged resources (the base URL of the official desktop update feeds) and fetches `<url>/stable.yml`, `<url>/develop.yml` and `<url>/nightly.yml` in parallel, parsing each feed's `version` and `releaseDate`.
- The result is stored as `updates.feedBase` and `updates.channels[stable|develop|nightly]` in the payload; each channel is `{ version, publishedAt, sourceUrl, newer, upToDate }` or `null`.
- `compareVersions(left, right)` compares SemVer precedence, including numeric prerelease identifiers and the rule that a prerelease is lower than its release. `newer` means the running version is older than the channel's latest feed; `upToDate` means they are equal; both are false when the local version is ahead.
- A missing `app-update.yml` leaves all channels `null` without a warning. A failing feed fetch or parse adds an entry to `warnings`; the panel then shows “暂无法确认最新版本” for that channel without affecting the changelog. A missing or non-SemVer running version is also shown as unable to confirm.
- Update data shares the five-minute payload cache, and the refresh button bypasses it. No timers are started.

### Reading and subscribing to the active channel

- In Desktop the channel comes from the preload bridge `globalThis.dshDesktop`, accepted only when `protocolVersion === 1` and `updates.channels` exposes `get`, `set` and `subscribe`. This is the same API used by DSH General Settings. Channel ids `stable`, `develop` and `nightly` are shown as 正式版 (Stable), 开发版 (Development) and 每日构建 (Nightly).
- The hook subscribes before calling `get()` and uses a monotonically increasing revision to ignore a stale `get()` snapshot that resolves after a subscription push, so an update in flight cannot be overwritten by an old read. Other windows and DSH General Settings changes arrive through the subscription.
- Without the Desktop bridge (plain web entry or remote browser) the panel falls back to the manifest's `dshDesktopUpdateChannel` (only if it is one of the three ids; otherwise “不可用”) and labels the channel “仅桌面客户端可修改” (desktop client only).
- The active channel picks which feed drives the update notice. If the channel cannot be read, no guessed update status is shown; an error message is displayed instead.

### Switching channels in Desktop

- With the Desktop bridge the update bar shows an “更新渠道” select. It always offers 正式版 (Stable) and 开发版 (Development) and adds 每日构建 (Nightly) only when `unlocked === true` or the current channel is already `nightly` (the same unlock rule as General Settings; this plugin does not offer an unlock action).
- Picking another channel calls `channels.set(next)` and handles the result:
  - `applied`: shows “更新渠道已切换为 X” (update channel switched to X) and refreshes the channel and update notice from `result.state` and subsequent subscription states;
  - `unchanged`: shows no notice;
  - `failed`: shows a localized reason for `reason` (`save`, `format`, `permission`, `apply`, `uncertain`), and the select falls back to the actual channel;
  - a rejected promise or thrown error is treated as an uncertain save (“设置保存异常”) and also rolls back.
- While switching (a local request is pending or Desktop state has `changing === true`) the control is disabled and marked `aria-busy`. The optimistic selection is replaced by the state returned by Desktop when the request settles, so a failure restores the real channel in the select.
- Operation notices remember the channel, unlock flag and error signature at the time they were produced. They are hidden whenever the current Desktop state no longer matches that signature (for example after a switch in DSH General Settings or another window) and during `changing === true`, so stale notices do not mislead.
- Error display: a failed initial read shows “无法读取更新渠道状态，请重启应用。”; `state.error === 'format'` shows “配置文件异常，更新已暂停” and other `state.error` values show the generic apply-failure copy.
- The plugin never writes the DSH Desktop settings file directly: it calls the official Electron bridge (the same IPC as General Settings), and Desktop saves the setting and drives its updater.


## npm data source: how a release maps to a section

In `docs/upgrade-guide/README.md`, a `## v<T>` section lists what to change when upgrading **from** vT to the next release — vT is the release being left, not the target. The panel therefore reads one version two ways:

- **What changed in vX** ← the section for the release immediately before vX (viewing `0.2.2-rc.5` reads `## v0.2.2-rc.4`)
- **Migrating away from vX** ← the `## vX` section itself

Patch releases usually have no section of their own; the panel says so instead of pretending the list is empty.

## GitHub data source: how one release body is read

The upstream bodies are bilingual: a `[中文](#cn-<tag>) | [English](#en-<tag>)` switcher line, then two structurally identical halves. The panel restores them like this:

- `<h3 id="cn-<tag>">新增功能</h3>` plus any following plain `### 体验优化` heading both start a group; `- entry @author` lines are the rows, and a non-list line right after a row is merged into it;
- the `#cn-` anchor splits the body into a Chinese and an English zone, and the two group lists are paired **by position**, so every row carries both its Chinese summary and the English original;
- Chinese is shown, the English text stays as the hover title and also matches the search box;
- the trailing `Full Changelog: …/compare/a...b` becomes the "完整对比" link;
- the Chinese and English group titles become the card title and subtitle.

Fetch order: `api.github.com` → mirror prefixes (`gh-proxy.com`, `ghfast.top`) → `releases.atom`. The atom fallback only carries the 10 most recent releases and the panel says so under "附加信息". A 403/429 from the API is retried once before the next candidate.

## Interface

- The sidebar entry sits in the panel icon list at order 30; its `id` equals the main panel `key` (`dsh-changelog`), so clicking it dispatches to this panel.
- The interface is Chinese-only by design: title "更新日志", a subtitle, the **data source select** (GitHub Releases by default; npm 仓库 can be selected) and a Refresh button. The data source select stays usable while loading and after a failure. Below the header is the **DSH update bar**: it shows “发现新版本 X” with “当前 Y · 渠道最新版 X” (the bar is highlighted when an update is available), or the up-to-date, local-ahead, checking or unable-to-confirm state; on the right is the active update channel (a select in Desktop, read-only text elsewhere).
- Switching data sources clears the picked version and the search text: the two lists differ, so the old pick would point at a version that is not there.
- Overview card: the current (or selected) version in a large figure with a `最新`/`预发布` badge, then metadata. npm shows publish time, build and fetch time; GitHub shows publish time, tag, fetch time and source (GitHub API / GitHub Atom). The active update channel is shown once in the top update bar instead of being repeated from the manifest.
- Toolbar: version dropdown (each option with its publish time), a change search box, and "回到当前版本" (only while browsing another release).
- npm body: two cards — "升级到 vX 的变更" and "离开 vX 时的迁移项" — each with a count badge and a one-line explanation; every row is a brand-coloured dot, its Chinese summary and a "查看指南" link.
- GitHub body: one card per group (Chinese title, English subtitle), each row a dot, its Chinese summary and its link block; below the overview card sit "在 GitHub 打开", "完整对比" and "GitHub Releases".
- The panel fills the main column (26px side padding); below 760px the header and toolbar stack.
- Styles are injected as one `<style>` element with a fixed id (`dsh-changelog-style`), overwritten in place on bundle reload instead of stacking.

## When something fails

- No registry: the current release's guide still renders, with a note that the release list is missing.
- No guide: the release list and publish times still render, with a note that the notes are missing.
- Neither GitHub source answers: an error card with Retry, listing each attempted URL and why it failed.
- Only the atom feed answers: everything renders, and "附加信息" notes that only the 10 most recent releases are present.
- DSH update feeds unreachable or version not comparable: the changelog still renders, the update bar says it cannot confirm the latest version, and per-feed errors are listed in the warnings details; other channels are unaffected.

## Side effects

- Registers two slots and one read-only GET/HEAD route, `/dsh-changelog/data`; it does not write files or start timers. The only path that changes external state is an explicit channel switch in Desktop: the plugin calls the official Electron bridge `channels.set()`, and the DSH Desktop process saves the setting and drives its updater.
- The route declares `auth: 'required'` explicitly, opting into DSH's native host route admission: the WebServer delegates the request to Connection through `webserver/authorize` to check origin and credentials, and only requests holding an admitted Peer are dispatched to the resource; unauthenticated requests are refused by the host with 401/403/503.
- `engines.dsh` is `>=0.2.3`: WebServers older than DSH 0.2.3 do not know the route's `auth` field and ignore it, so those older hosts refuse to install or activate 1.1.2 and later.
- Network requests from `/dsh-changelog/data` go only to public read-only endpoints: the npm registry, unpkg, jsdelivr, `api.github.com` / `github.com` (including the `gh-proxy.com` and `ghfast.top` mirror prefixes), and the official DSH update feeds referenced by the packaged `app-update.yml` (currently `stable.yml` / `develop.yml` / `nightly.yml` under `download.deepseek.com/dsh-desk/feeds/...`).

## Implementation constraints (read before editing)

- The browser half receives a restricted `ctx` proxy: reading a service that is not declared in `inject` throws `cannot get property "<name>" without inject`, the whole `apply` fails, and the page only reports `loaded without registering`. Reach optional services through `ctx.get('name')` and tolerate `undefined`.
- A package's `dsh.client.inject` may list only real client module package names (such as `@deepseek-ai/dsh-client-locale`). Kernel/Builtin services like `slots` and `styles` are not loadable modules; naming them there leaves the entry waiting on a dependency that never arrives.
- Likewise, `inject: ['slots','locale','styles']` makes `apply` throw and neither slot registers (the sidebar entry disappears). Styles go through a fixed-id `<style>` element in `document.head`.
- Log data sources are front-end state: `useChangelog(channel)` refetches on `[channel, attempt]`, and the host caches per data source, so switching back and forth does not hit the network again. The DSH update channel is not a Host settings service; it can only be read and changed through the `globalThis.dshDesktop` Desktop bridge. Plain browsers and non-Desktop frames do not expose that bridge and must keep the read-only fallback.
- The Desktop channel bridge counts as available only when `protocolVersion === 1`. Subscription callbacks and `get()` are two asynchronous paths: subscribe first, then read, and use a revision so a stale `get()` cannot overwrite a newer pushed state.
