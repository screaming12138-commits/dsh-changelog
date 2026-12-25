# Changelog panel (dsh-changelog)

A left-sidebar icon that opens a changelog panel: it shows what changed in the **running dsh client version** by default, and any published release can be picked from the dropdown.

The panel header switches between two **update channels**, each with its own data source:

| Channel | Release list | Notes |
| --- | --- | --- |
| npm registry | `versions` / `time` / `dist-tags` of `@deepseek-ai/dsh` | `docs/upgrade-guide/README.md` inside the package: one file covering every past release |
| GitHub Releases (default) | the Releases of `deepseek-ai/deepseek-harness` | each release body, split into its Chinese and English halves at `<h3 id="cn-…">` / `<h3 id="en-…">` and paired by position |

Both channels share the build identity: current version, channel and commit come from the installed manifest `resources/app.asar/package.json` (`version`, `dshDesktopUpdateChannel`, `dshBuildCommit`).

Fetching and parsing happen in the host half; each channel is cached for five minutes. The browser half only reads the same-origin route `/dsh-changelog/data` (GitHub Releases by default; optionally with `?channel=npm` and `?refresh=<any>`), resolved against `document.baseURI` so both the desktop `dsh-app://app/` page and a prefixed web deployment reach it.

## npm channel: how a release maps to a section

In `docs/upgrade-guide/README.md`, a `## v<T>` section lists what to change when upgrading **from** vT to the next release — vT is the release being left, not the target. The panel therefore reads one version two ways:

- **What changed in vX** ← the section for the release immediately before vX (viewing `0.2.2-rc.5` reads `## v0.2.2-rc.4`)
- **Migrating away from vX** ← the `## vX` section itself

Patch releases usually have no section of their own; the panel says so instead of pretending the list is empty.

## GitHub channel: how one release body is read

The upstream bodies are bilingual: a `[中文](#cn-<tag>) | [English](#en-<tag>)` switcher line, then two structurally identical halves. The panel restores them like this:

- `<h3 id="cn-<tag>">新增功能</h3>` plus any following plain `### 体验优化` heading both start a group; `- entry @author` lines are the rows, and a non-list line right after a row is merged into it;
- the `#cn-` anchor splits the body into a Chinese and an English zone, and the two group lists are paired **by position**, so every row carries both its Chinese summary and the English original;
- Chinese is shown, the English text stays as the hover title and also matches the search box;
- the trailing `Full Changelog: …/compare/a...b` becomes the "完整对比" link;
- the Chinese and English group titles become the card title and subtitle.

Fetch order: `api.github.com` → mirror prefixes (`gh-proxy.com`, `ghfast.top`) → `releases.atom`. The atom fallback only carries the 10 most recent releases and the panel says so under "附加信息". A 403/429 from the API is retried once before the next candidate.

## Interface

- The sidebar entry sits in the panel icon list at order 30; its `id` equals the main panel `key` (`dsh-changelog`), so clicking it dispatches to this panel.
- The interface is Chinese-only by design: title "更新日志", a subtitle, then the **channel select** (GitHub Releases by default; npm 仓库 can be selected) and a Refresh button. The channel select stays usable while loading and after a failure.
- Switching channels clears the picked version and the search text: the two lists differ, so the old pick would point at a version that is not there.
- Overview card: the current (or selected) version in a large figure with a `最新`/`预发布` badge, then metadata. npm shows publish time, update channel, build and fetch time; GitHub shows publish time, tag, fetch time and source (GitHub API / GitHub Atom).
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

## Side effects

- Registers two slots and one read-only GET/HEAD route, `/dsh-changelog/data`; it writes no files, changes no configuration and starts no timers.
- The route declares `auth: 'required'` explicitly, opting into DSH's native host route admission: the WebServer delegates the request to Connection through `webserver/authorize` to check origin and credentials, and only requests holding an admitted Peer are dispatched to the resource; unauthenticated requests are refused by the host with 401/403/503.
- `engines.dsh` is `>=0.2.3`: WebServers older than DSH 0.2.3 do not know the route's `auth` field and ignore it, so those older hosts refuse to install or activate 1.1.2 and later.
- Network traffic goes only to public read-only endpoints: the npm registry, unpkg, jsdelivr, and `api.github.com` / `github.com` (including the `gh-proxy.com` and `ghfast.top` mirror prefixes).

## Implementation constraints (read before editing)

- The browser half receives a restricted `ctx` proxy: reading a service that is not declared in `inject` throws `cannot get property "<name>" without inject`, the whole `apply` fails, and the page only reports `loaded without registering`. Reach optional services through `ctx.get('name')` and tolerate `undefined`.
- A package's `dsh.client.inject` may list only real client module package names (such as `@deepseek-ai/dsh-client-locale`). Kernel/Builtin services like `slots` and `styles` are not loadable modules; naming them there leaves the entry waiting on a dependency that never arrives.
- Likewise, `inject: ['slots','locale','styles']` makes `apply` throw and neither slot registers (the sidebar entry disappears). Styles go through a fixed-id `<style>` element in `document.head`.
- The channel is front-end state: `useChangelog(channel)` refetches on `[channel, attempt]`, and the host caches per channel, so switching back and forth does not hit the network again.
