# dsh-changelog

DeepSeek Harness 插件：在左侧栏加一个「更新日志」入口，打开后显示 dsh 客户端版本的变更内容，并可从下拉框切换查看任意历史版本。

面板右上角可切换**更新渠道**，两个渠道完全独立：

| 渠道 | 版本列表 | 变更正文 |
| --- | --- | --- |
| npm 仓库 | npm registry 的 `@deepseek-ai/dsh` | 包内 `docs/upgrade-guide/README.md`（一份文件覆盖全部历史版本） |
| GitHub Releases（默认） | `deepseek-ai/deepseek-harness` 的 Releases | 每个 release 的正文，按中文 / English 两半解析后配对呈现 |

- 当前版本、更新渠道、构建号取自安装包清单；
- GitHub 渠道优先 `api.github.com`，被限流或不可达时依次走镜像前缀，最后回退到 `releases.atom`（只含最近 10 个版本）。

数据抓取在 host 半部完成，每个渠道各自缓存 5 分钟；浏览器半部只读同源路由 `/dsh-changelog/data`（默认 GitHub Releases，可带 `?channel=npm`、`?refresh=<值>`，相对 `document.baseURI` 解析，因此桌面 `dsh-app://app/` 与带部署前缀的 Web 入口都能命中）。

详细说明见 [docs/DETAIL.zh.md](docs/DETAIL.zh.md) / [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 结构

| 文件 | 作用 |
| --- | --- |
| `index.js` | host 半部：注册 `/dsh-changelog/data`，抓取并解析 npm 与 GitHub 两个渠道 |
| `client.js` | 浏览器半部：注册 `sidebar.panellist`（图标）与 `main`（面板），含渠道切换 |
| `cordis.patch.yml` | bundle patch 层，插入本包的 host 插件行 |
| `locale/{zh,en}.json` | 插件显示元数据（标题、描述、详情页） |
| `icon.svg` | 插件图标 |
