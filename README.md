# dsh-changelog

DeepSeek Harness 插件：在左侧栏加一个「更新日志」入口，打开后显示 dsh 客户端版本的变更内容，并可从下拉框切换查看任意历史版本。

## 安装

需要带**插件**页、版本 **>=0.2.3** 的 DSH，并且本机能访问 npm registry。1.1.2 起路由接入宿主准入并声明了 `engines.dsh`，更旧的 DSH 会被拒绝安装/激活（仍可继续使用 1.1.0）。

### 从 npm 安装（推荐）

在 DSH 的**插件**页点击**添加插件**，输入包名：

```text
dsh-changelog
```

点击**安装**，完成后点**立即启用**，左侧栏出现「更新日志」图标即安装成功（界面没刷新时重启一次 DSH）。

命令行安装（把 `<profile>` 换成目标 profile 名）：

```sh
dsh plugin --profile <profile> add dsh-changelog
dsh --profile <profile>
```

卸载：`dsh plugin --profile <profile> remove dsh-changelog`。

### 从 GitHub 安装（备用）

不经过 npm 也可以直接装 GitHub 仓库：

```sh
dsh plugin --profile <profile> add github:screaming12138-commits/dsh-changelog
```

在插件页的**添加插件**里填 `github:screaming12138-commits/dsh-changelog` 效果相同。Git 安装没有自动版本更新，升级时需要重新安装。


面板右上角可切换**更新渠道**，两个渠道完全独立：

| 渠道 | 版本列表 | 变更正文 |
| --- | --- | --- |
| npm 仓库 | npm registry 的 `@deepseek-ai/dsh` | 包内 `docs/upgrade-guide/README.md`（一份文件覆盖全部历史版本） |
| GitHub Releases（默认） | `deepseek-ai/deepseek-harness` 的 Releases | 每个 release 的正文，按中文 / English 两半解析后配对呈现 |

- 当前版本、更新渠道、构建号取自安装包清单；
- GitHub 渠道优先 `api.github.com`，被限流或不可达时依次走镜像前缀，最后回退到 `releases.atom`（只含最近 10 个版本）。

数据抓取在 host 半部完成，每个渠道各自缓存 5 分钟；浏览器半部只读同源路由 `/dsh-changelog/data`（默认 GitHub Releases，可带 `?channel=npm`、`?refresh=<值>`，相对 `document.baseURI` 解析，因此桌面 `dsh-app://app/` 与带部署前缀的 Web 入口都能命中）。

详细说明见 [docs/DETAIL.zh.md](docs/DETAIL.zh.md) / [docs/DETAIL.en.md](docs/DETAIL.en.md)。

## 更新日志

完整记录见 [CHANGELOG.md](CHANGELOG.md)，各版本的发布说明见 [GitHub Releases](https://github.com/screaming12138-commits/dsh-changelog/releases)。

### 1.1.2

- **路由接入 DSH 宿主准入**：`/dsh-changelog/data` 显式声明 `auth: 'required'`，由 DSH WebServer 通过 `webserver/authorize` 交 Connection 校验来源与凭据，只有已认证的 Peer 才能取到数据。
- **要求 DSH `>=0.2.3`**：`package.json` 新增 `engines.dsh: ">=0.2.3"`，移除过时的旧兼容表。会忽略路由 `auth` 的旧版宿主（≤0.2.2）不再允许安装本版本。
- 面板界面、数据来源与缓存行为与 1.1.0 相同。

## 结构

| 文件 | 作用 |
| --- | --- |
| `index.js` | host 半部：注册 `/dsh-changelog/data`，抓取并解析 npm 与 GitHub 两个渠道 |
| `client.js` | 浏览器半部：注册 `sidebar.panellist`（图标）与 `main`（面板），含渠道切换 |
| `cordis.patch.yml` | bundle patch 层，插入本包的 host 插件行 |
| `locale/{zh,en}.json` | 插件显示元数据（标题、描述、详情页） |
| `icon.svg` | 插件图标 |
| `CHANGELOG.md` | 版本更新日志 |
