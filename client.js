/**
 * dsh-changelog — browser half.
 *
 * Contributes two slots that share one id:
 *   sidebar.panellist  the left-column entry
 *   main               the panel that entry dispatches to
 *
 * Two channels, picked from the panel header:
 *   npm     the upgrade guide shipped inside the package, read through
 *           "what changed in vX" / "what to migrate away from vX" sections
 *   github  the deepseek-harness GitHub releases, each rendered as its own
 *           grouped note list (Chinese text, English kept as a hover title)
 *
 * Content is Chinese. The npm guide ships an official zh column for every row and
 * a GitHub body carries a zh half followed by an en half, so both channels render
 * Chinese first and keep English as the fallback and hover hint.
 *
 * The panel reads /dsh-changelog/data?channel=<id>, served by the host half on the
 * same origin (resolved against document.baseURI, so the desktop dsh-app://app/ page
 * and a prefixed web deployment both reach it). One fetch per channel per
 * activation: the host caches for minutes and switching versions is pure rendering.
 */
;(function () {
  'use strict'

  /* The client context is a restricted proxy, so the bundle must register itself
     from one statement and declare nothing else at script scope. */
  const loader = window.__ModuleLoader__
  if (loader === null || typeof loader !== 'object' || typeof loader.load !== 'function') {
    throw new Error('[dsh-changelog] window.__ModuleLoader__.load is unavailable (' + typeof loader + ')')
  }

  loader.load({
    id: 'dsh-changelog',
    factory(require) {
      const React = require('react')
      const h = React.createElement

      /** Sidebar entry id and main-panel key: the two must be identical. */
      const PANEL_KEY = 'dsh-changelog'
      /** Locale namespace for the registered dictionaries. */
      const NS = 'dsh-changelog'
      /** Rooted fallback for a document without a usable base. */
      const DATA_URL = '/dsh-changelog/data'
      /** One stylesheet element per document, reused across bundle reloads. */
      const STYLE_ID = 'dsh-changelog-style'

      /** Interface strings; the panel is Chinese-only by design request. */
      const T = {
        title: '更新日志',
        subtitle: 'DeepSeek Harness 客户端发布记录',
        current: '当前版本',
        viewing: '查看版本',
        published: '发布时间',
        updateChannel: '更新渠道',
        source: '数据源',
        sourceTitle: '日志数据源',
        channelNpm: 'npm 仓库',
        channelGithub: 'GitHub Releases',
        sourceVia: '数据来源',
        build: '构建',
        fetched: '数据获取于',
        latest: '最新',
        next: '预发布',
        unknown: '未知版本',
        versionLabel: '版本',
        search: '搜索变更',
        searchHint: '按关键词过滤本页变更',
        backToCurrent: '回到当前版本',
        refresh: '刷新',
        loading: '正在获取更新日志…',
        retry: '重试',
        entering: '升级到 {v} 的变更',
        enteringNote: '从 {from} 升级到 {to} 时需要做的改动。',
        leaving: '离开 {v} 时的迁移项',
        leavingNote: '以后再从 {to} 升级走时需要注意的改动。',
        count: '{n} 项',
        guide: '查看指南',
        tag: '标签',
        openOnGithub: '在 GitHub 打开',
        compare: '完整对比',
        emptyEntering: '这个版本没有单独的升级说明。',
        emptyLeaving: '这个版本没有被单独记录的迁移项。',
        emptySearch: '没有匹配「{q}」的变更。',
        emptyNotes: '这个版本没有记录更新内容。',
        noNotes: '没有取到 GitHub 的更新日志，可切换到 npm 渠道或点刷新重试。',
        noReleases: '没有取到版本列表，仅显示当前版本的说明。',
        noGuide: '没有取到升级说明，仅显示版本列表。',
        warnings: '附加信息',
        releases: '个版本',
        ofTotal: '共 {n} 个版本',
        dshUpdate: 'DSH 更新',
        channelStable: '正式版',
        channelDevelop: '开发版',
        channelNightly: '每日构建',
        channelMissing: '不可用',
        channelLoading: '正在读取更新渠道…',
        channelWebOnly: '仅桌面客户端可修改',
        channelSwitching: '正在切换…',
        channelSwitched: '更新渠道已切换为{v}',
        channelSaveFailed: '保存失败',
        channelUncertain: '设置保存异常',
        channelFormat: '保存失败，配置文件格式有误',
        channelPermission: '保存失败，没有写入权限',
        channelApplyError: '设置保存异常',
        channelConfigError: '配置文件异常，更新已暂停',
        channelReadError: '无法读取更新渠道状态，请重启应用。',
        channelApplyFailed: '未能应用更新配置，请到桌面更新入口查看原因。',
        updateChecking: '正在检查新版本…',
        updateNew: '发现新版本 {v}',
        updateDetail: '当前 {current} · {channel}最新版 {latest}',
        updateUpToDate: '当前 {current} 已是{channel}最新版',
        updateAhead: '当前 {current} 高于{channel}最新版 {latest}',
        updateUnknown: '暂无法确认{channel}渠道的最新版本',
        updateUnknownChannel: '暂无法确认最新版本',
        steps: '变更',
      }

      /** Fill `{name}` slots; unknown names stay literal so a typo is visible. */
      const fmt = (tpl, vars) =>
        String(tpl).replace(/\{(\w+)\}/g, (whole, name) =>
          Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
        )

      /**
       * Resolve the data route against the document base, keeping any deployment
       * prefix and the selected channel. github is the default, so it is left implicit.
       */
      const dataUrl = (channel, reloadKey) => {
        const params = []
        if (channel !== 'github') params.push('channel=' + encodeURIComponent(channel))
        if (reloadKey) params.push('refresh=' + encodeURIComponent(reloadKey))
        const query = params.length === 0 ? '' : '?' + params.join('&')
        try {
          return new URL('dsh-changelog/data' + query, document.baseURI).toString()
        } catch {
          return DATA_URL + query
        }
      }

      /** Local, unambiguous timestamp; falls back to the raw string when unparsable. */
      const stamp = iso => {
        if (typeof iso !== 'string' || iso === '') return ''
        const at = new Date(iso)
        if (Number.isNaN(at.getTime())) return iso
        try {
          return new Intl.DateTimeFormat('zh-CN', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }).format(at)
        } catch {
          return at.toISOString()
        }
      }

      /** Short build identity for the metadata row. */
      const shortCommit = commit =>
        typeof commit === 'string' && commit.length > 10 ? commit.slice(0, 10) : commit || ''

      const CSS = `
.dc-root{height:100%;width:100%;max-width:100%;min-width:0;box-sizing:border-box;overflow-y:auto;overflow-x:hidden;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-family:inherit}
.dc-shell{width:100%;max-width:none;margin:0;box-sizing:border-box;
  padding:24px 26px 48px}
.dc-root::-webkit-scrollbar{width:10px;height:10px}
.dc-root::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border-radius:8px;border:3px solid var(--dsw-alias-bg-base)}
.dc-root::-webkit-scrollbar-thumb:hover{background:var(--dsw-alias-label-secondary)}
.dc-root::-webkit-scrollbar-track{background:transparent}

.dc-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:18px}
.dc-head-text{min-width:0}
.dc-title{margin:0;font-size:23px;line-height:1.3;font-weight:650;letter-spacing:.2px}
.dc-sub{margin:6px 0 0;font-size:12.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}

.dc-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 13px;border-radius:9px;
  border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);
  color:var(--dsw-alias-label-primary);font-size:12.5px;font-family:inherit;cursor:pointer;
  transition:background .15s,border-color .15s,color .15s;white-space:nowrap}
.dc-btn:hover{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}
.dc-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dc-btn:disabled{opacity:.5;cursor:default}
.dc-btn-quiet{border-color:transparent;background:transparent;color:var(--dsw-alias-label-secondary)}
.dc-btn-quiet:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}

.dc-hero{position:relative;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;
  background:var(--dsw-alias-bg-layer-1);padding:18px 20px 16px;margin-bottom:14px;overflow:hidden}
.dc-hero::after{content:'';position:absolute;inset:0 0 auto;height:2px;
  background:linear-gradient(90deg,var(--dsw-alias-brand-primary),transparent 62%);opacity:.85}
.dc-hero-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.dc-hero-label{font-size:12px;letter-spacing:.4px;color:var(--dsw-alias-label-secondary)}
.dc-hero-version{font-size:26px;line-height:1.15;font-weight:660;font-variant-numeric:tabular-nums;
  letter-spacing:.3px;color:var(--dsw-alias-label-primary)}
.dc-tag{display:inline-flex;align-items:center;height:19px;padding:0 8px;border-radius:999px;
  font-size:10.5px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;
  border:1px solid transparent;flex:none}
.dc-tag-latest{color:var(--dsw-alias-state-success-primary);
  background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);
  border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 34%,transparent)}
.dc-tag-next{color:var(--dsw-alias-state-warn-primary);
  background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);
  border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 34%,transparent)}

.dc-updatebar{display:flex;align-items:center;justify-content:space-between;gap:10px 18px;flex-wrap:wrap;
  border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);
  padding:10px 14px;margin-bottom:14px}
.dc-updatebar-hasnew{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 42%,var(--dsw-alias-border-l1));
  background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-1))}
.dc-updatebar-main{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;min-width:0}
.dc-updatebar-label{flex:none;font-size:11px;letter-spacing:.3px;color:var(--dsw-alias-label-secondary)}
.dc-updatebar-new{font-size:13px;font-weight:650;color:var(--dsw-alias-brand-primary);font-variant-numeric:tabular-nums}
.dc-updatebar-note{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.dc-updatebar-ok{font-size:12px;line-height:1.5;color:var(--dsw-alias-state-success-primary)}
.dc-updatebar-error{font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary)}
.dc-updatebar-channel{flex:none}
.dc-updatebar-channel-static{display:flex;align-items:center;gap:6px;font-size:12px;flex-wrap:wrap}
.dc-updatebar-channel-value{color:var(--dsw-alias-label-primary);font-weight:600}


.dc-meta{display:flex;flex-wrap:wrap;gap:6px 26px;margin:14px 0 0}
.dc-meta-item{display:flex;flex-direction:column;gap:3px;min-width:0}
.dc-meta-key{font-size:11px;color:var(--dsw-alias-label-secondary);letter-spacing:.3px}
.dc-meta-val{font-size:12.5px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dc-meta-val-plain{font-family:inherit}

.dc-tools{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;margin-bottom:18px}
.dc-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.dc-field-grow{flex:1 1 220px}
.dc-field-key{font-size:11px;letter-spacing:.3px;color:var(--dsw-alias-label-secondary);padding-left:2px}
.dc-input,.dc-select{height:33px;box-sizing:border-box;border-radius:9px;padding:0 11px;
  border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);
  color:var(--dsw-alias-label-primary);font-size:12.5px;font-family:inherit;
  transition:border-color .15s,box-shadow .15s;min-width:0}
.dc-select{padding-right:8px;cursor:pointer;max-width:340px}
.dc-input::placeholder{color:var(--dsw-alias-label-secondary)}
.dc-input:hover,.dc-select:hover{border-color:var(--dsw-alias-border-l2)}
.dc-input:focus,.dc-select:focus{outline:none;border-color:var(--dsw-alias-brand-primary);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}

.dc-section{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);
  margin-bottom:14px;overflow:hidden}
.dc-section-head{display:flex;align-items:center;gap:10px;padding:15px 20px 12px;
  border-bottom:1px solid var(--dsw-alias-border-l1)}
.dc-section-title{margin:0;font-size:14.5px;font-weight:640}
.dc-count{margin-left:auto;flex:none;font-size:11px;padding:2px 9px;border-radius:999px;
  color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);
  border:1px solid var(--dsw-alias-border-l1);font-variant-numeric:tabular-nums}
.dc-note{margin:0;padding:11px 20px 13px;font-size:12.5px;line-height:1.65;
  color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base);
  border-bottom:1px solid var(--dsw-alias-border-l1)}
.dc-list{list-style:none;margin:0;padding:0}
.dc-item{display:flex;gap:12px;padding:14px 20px;border-top:1px solid var(--dsw-alias-border-l1)}
.dc-item:first-child{border-top:none}
.dc-item:hover{background:var(--dsw-alias-bg-layer-2)}
.dc-dot{flex:none;width:6px;height:6px;margin-top:8px;border-radius:50%;
  background:var(--dsw-alias-brand-primary);opacity:.75}
.dc-item-body{min-width:0;flex:1}
.dc-item-text{margin:0;font-size:13px;line-height:1.72;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dc-item-foot{margin-top:7px;display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.dc-link{display:inline-flex;align-items:center;gap:4px;font-size:12px;color:var(--dsw-alias-brand-primary);
  text-decoration:none;border-radius:6px;padding:1px 2px}
.dc-link:hover{text-decoration:underline}
.dc-link:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.dc-link svg{flex:none;opacity:.85}

.dc-empty{padding:26px 20px;text-align:center;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.dc-soft{padding:12px 20px;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.6}

.dc-skel{padding:20px}
.dc-skel-row{height:13px;border-radius:7px;margin-bottom:11px;
  background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2) 25%,var(--dsw-alias-border-l1) 37%,var(--dsw-alias-bg-layer-2) 63%);
  background-size:400% 100%;animation:dc-shimmer 1.5s ease-in-out infinite}
.dc-skel-row:last-child{margin-bottom:0;width:62%}
@keyframes dc-shimmer{0%{background-position:100% 50%}100%{background-position:0 50%}}

.dc-fail{border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 42%,var(--dsw-alias-border-l1));
  border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:18px 20px}
.dc-fail-title{margin:0 0 8px;font-size:13.5px;font-weight:640;color:var(--dsw-alias-state-error-primary)}
.dc-fail-text{margin:0 0 13px;font-size:12px;line-height:1.65;color:var(--dsw-alias-label-secondary);
  white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dc-warn{margin-top:14px;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.dc-warn summary{cursor:pointer;user-select:none}
.dc-warn ul{margin:7px 0 0;padding-left:18px;line-height:1.7}
.dc-warn li{overflow-wrap:anywhere}

.dc-head-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.dc-field-inline{flex-direction:row;align-items:center;gap:6px}
.dc-field-inline .dc-field-key{padding-left:0;white-space:nowrap}
.dc-field-inline .dc-select{max-width:190px;min-width:132px}
.dc-hero-links{display:flex;flex-wrap:wrap;align-items:center;gap:8px 20px;margin-top:14px}

@media (max-width:760px){
  .dc-shell{padding:20px 16px 44px}
  .dc-tools{gap:8px}
  .dc-select{max-width:none;width:100%}
  .dc-field{flex:1 1 100%}
  .dc-head{flex-wrap:wrap}
  .dc-head-actions{width:100%;justify-content:flex-start;gap:10px}
  .dc-field-inline{flex:1 1 100%}
  .dc-field-inline .dc-select{max-width:none;width:100%}
}
@media (prefers-reduced-motion:reduce){
  .dc-skel-row{animation:none}
}
`

      /** Sidebar entry: a document with a change list. */
      function ChangelogIcon(props) {
        const size = typeof props.size === 'number' && props.size > 0 ? props.size : 20
        const active = props.active === true
        const stroke = active ? 'var(--dsw-alias-brand-primary)' : 'currentColor'
        return h(
          'svg',
          {
            width: size,
            height: size,
            viewBox: '0 0 24 24',
            fill: 'none',
            stroke,
            strokeWidth: active ? 1.9 : 1.7,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            'aria-hidden': 'true',
            style: { display: 'block', opacity: active ? 1 : 0.86 },
          },
          h('path', { d: 'M6.4 3.2h7.4l4.4 4.4v11.2a2 2 0 0 1-2 2H6.4a2 2 0 0 1-2-2V5.2a2 2 0 0 1 2-2Z' }),
          h('path', { d: 'M13.6 3.4v4.3h4.3' }),
          h('path', { d: 'M8.1 12.4h6.5' }),
          h('path', { d: 'M8.1 15.7h4.6' }),
        )
      }

      /** Fetch the host payload for one channel, with an explicit retry handle. */
      function useChangelog(channel) {
        const [state, setState] = React.useState({ phase: 'loading', data: null, error: '' })
        const [attempt, setAttempt] = React.useState(0)

        React.useEffect(() => {
          let live = true
          const key = attempt === 0 ? '' : String(attempt)
          /* A channel switch must not keep the other channel's payload on screen. */
          setState({ phase: 'loading', data: null, error: '' })
          fetch(dataUrl(channel, key), { headers: { accept: 'application/json' } })
            .then(response => {
              if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + response.statusText)
              return response.json()
            })
            .then(data => {
              if (!live) return
              setState({ phase: 'ready', data, error: '' })
            })
            .catch(error => {
              if (!live) return
              setState({ phase: 'failed', data: null, error: String((error && error.message) || error) })
            })
          return () => {
            live = false
          }
        }, [channel, attempt])

        return { state, retry: () => setAttempt(n => n + 1) }
      }

      /** Project one payload onto the selected version and both comparison sides. */
      function derive(data, pick) {
        const releases = (data && data.registry && data.registry.releases) || []
        const sections = (data && data.guide && data.guide.sections) || []
        const currentVersion = (data && data.current && data.current.version) || ''
        const byVersion = new Map(sections.map(section => [section.version, section]))
        const selected = typeof pick === 'string' && pick !== '' ? pick : currentVersion
        const index = releases.findIndex(release => release.version === selected)
        const release = index >= 0 ? releases[index] : null
        const older = index >= 0 && index + 1 < releases.length ? releases[index + 1] : null
        /* A `## v<old>` section lists what changes when moving out of `<old>`:
           that is the "entering <selected>" list when `<old>` is the previous release. */
        const entering = older === null ? undefined : byVersion.get(older.version)
        const leaving = byVersion.get(selected)
        const linkBase = (data && data.guide && data.guide.linkBase) || ''
        return { releases, selected, release, older, entering, leaving, linkBase, currentVersion }
      }

      /** Absolute guide URL for one row, Chinese edition first. */
      const guideHref = (linkBase, row) => {
        if (typeof linkBase !== 'string' || linkBase === '') return ''
        const zh = typeof row.guideZh === 'string' && row.guideZh !== '' ? row.guideZh : ''
        const en = typeof row.guideEn === 'string' && row.guideEn !== '' ? row.guideEn : ''
        const rel = zh || en
        if (rel === '') return ''
        try {
          return new URL(rel, linkBase).toString()
        } catch {
          return ''
        }
      }

      /** Chinese text first; the English title stays as a hover hint. */
      const rowText = row =>
        (typeof row.summaryZh === 'string' && row.summaryZh.trim() !== '' ? row.summaryZh : '') ||
        (typeof row.summaryEn === 'string' && row.summaryEn.trim() !== '' ? row.summaryEn : '') ||
        (typeof row.item === 'string' ? row.item : '')

      const rowKey = (row, index) =>
        String(row.item || row.summaryEn || '') + '#' + String(index)

      function ExternalLink(props) {
        return h(
          'a',
          {
            className: 'dc-link',
            href: props.href,
            target: '_blank',
            rel: 'noreferrer noopener',
            title: props.title || props.href,
          },
          props.label,
          h(
            'svg',
            { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
              strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
            h('path', { d: 'M14 4h6v6' }),
            h('path', { d: 'M20 4 10.5 13.5' }),
            h('path', { d: 'M19 14.5V19a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V6.5A1.5 1.5 0 0 1 5.5 5H10' }),
          ),
        )
      }

      function ChangeList(props) {
        const rows = props.rows
        const linkBase = props.linkBase
        if (rows.length === 0) {
          return h('div', { className: 'dc-empty' }, props.emptyText)
        }
        return h(
          'ul',
          { className: 'dc-list' },
          rows.map((row, index) => {
            const href = guideHref(linkBase, row)
            const title = typeof row.item === 'string' ? row.item : ''
            return h(
              'li',
              { className: 'dc-item', key: rowKey(row, index) },
              h('span', { className: 'dc-dot', 'aria-hidden': 'true' }),
              h(
                'div',
                { className: 'dc-item-body' },
                h('p', { className: 'dc-item-text', title }, rowText(row)),
                href === ''
                  ? null
                  : h(
                      'div',
                      { className: 'dc-item-foot' },
                      h(ExternalLink, { href, label: T.guide, title }),
                    ),
              ),
            )
          }),
        )
      }

      function Section(props) {
        const rows = props.rows || []
        if (rows.length === 0) return null
        return h(
          'section',
          { className: 'dc-section' },
          h(
            'div',
            { className: 'dc-section-head' },
            h('h2', { className: 'dc-section-title' }, props.title),
            h('span', { className: 'dc-count' }, fmt(T.count, { n: rows.length })),
          ),
          props.note === '' ? null : h('p', { className: 'dc-note' }, props.note),
          h(ChangeList, { rows, linkBase: props.linkBase, emptyText: props.emptyText }),
        )
      }

      function Skeleton() {
        return h(
          'div',
          { className: 'dc-section' },
          h(
            'div',
            { className: 'dc-skel', 'aria-busy': 'true' },
            h('div', { className: 'dc-skel-row' }),
            h('div', { className: 'dc-skel-row' }),
            h('div', { className: 'dc-skel-row' }),
          ),
        )
      }

      function Failure(props) {
        return h(
          'div',
          { className: 'dc-fail' },
          h('p', { className: 'dc-fail-title' }, props.title),
          h('p', { className: 'dc-fail-text' }, props.error),
          h('button', { type: 'button', className: 'dc-btn', onClick: props.onRetry }, T.retry),
        )
      }

      /** Filter rows by a literal, case-insensitive substring of either language. */
      const filterRows = (rows, query) => {
        const needle = query.trim().toLowerCase()
        if (needle === '') return rows
        const pick = Array.isArray(rows) ? rows : []
        return pick.filter(row => {
          const hay = [row.summaryZh, row.summaryEn, row.item]
            .filter(value => typeof value === 'string')
            .join('\n')
            .toLowerCase()
          return hay.indexOf(needle) >= 0
        })
      }

      /** Compare versions ignoring a leading "v" and letter case. */
      const bareVersion = value =>
        String(value === undefined || value === null ? '' : value).trim().replace(/^v/i, '').toLowerCase()

      const sameVersion = (left, right) => {
        const mine = bareVersion(left)
        return mine !== '' && mine === bareVersion(right)
      }

      /** Desktop update channels and their Chinese labels. */
      const UPDATE_CHANNEL_IDS = ['stable', 'develop', 'nightly']
      const channelLabelOf = id =>
        id === 'stable' ? T.channelStable : id === 'develop' ? T.channelDevelop : id === 'nightly' ? T.channelNightly : ''

      /** Human text for one failed or rejected channel change reason. */
      const channelFailureText = reason =>
        reason === 'format'
          ? T.channelFormat
          : reason === 'permission'
            ? T.channelPermission
            : reason === 'apply'
              ? T.channelApplyError
              : reason === 'uncertain'
                ? T.channelUncertain
                : T.channelSaveFailed

      /** Desktop preload bridge for the General Settings update channel; absent outside Desktop main frames. */
      const desktopChannelBridge = () => {
        try {
          const carrier = globalThis.dshDesktop
          const updates = carrier && carrier.protocolVersion === 1 ? carrier.updates : undefined
          const channels = updates ? updates.channels : undefined
          if (
            channels &&
            typeof channels.get === 'function' &&
            typeof channels.set === 'function' &&
            typeof channels.subscribe === 'function'
          ) {
            return channels
          }
        } catch (_error) {
          /* A restricted frame may deny the carrier property. */
        }
        return null
      }

      /** Observe the shell-owned update channel; the actual setting lives in Electron, not Host settings. */
      function useDesktopChannel() {
        const bridge = React.useMemo(desktopChannelBridge, [])
        const [snapshot, setSnapshot] = React.useState({
          phase: bridge === null ? 'unavailable' : 'loading',
          state: null,
          failed: false,
        })
        React.useEffect(() => {
          if (bridge === null) return undefined
          let live = true
          let revision = 0
          let unsubscribe = () => {}
          const receive = state => {
            if (!live) return
            revision += 1
            setSnapshot({ phase: 'ready', state, failed: false })
          }
          try {
            const stop = bridge.subscribe(receive)
            if (typeof stop === 'function') unsubscribe = stop
          } catch (_error) {
            setSnapshot({ phase: 'error', state: null, failed: true })
            return undefined
          }
          Promise.resolve()
            .then(() => bridge.get())
            .then(state => {
              if (!live || revision > 0) return
              setSnapshot({ phase: 'ready', state, failed: false })
            })
            .catch(() => {
              if (live && revision === 0) setSnapshot({ phase: 'error', state: null, failed: true })
            })
          return () => {
            live = false
            try {
              unsubscribe()
            } catch (_error) {
              /* Already detached. */
            }
          }
        }, [bridge])
        return { bridge, snapshot }
      }


      /**
       * Grouped GitHub notes reduced to ChangeList rows: Chinese first, the English
       * original keeps the hover title and joins the search haystack.
       */
      const filterGroups = (groups, query) => {
        const needle = query.trim().toLowerCase()
        const list = Array.isArray(groups) ? groups : []
        const kept = []
        for (const group of list) {
          const rows = (Array.isArray(group.rows) ? group.rows : []).map(row => {
            const en = typeof row.textEn === 'string' ? row.textEn : ''
            const zh = typeof row.text === 'string' ? row.text : ''
            return { item: en, summaryZh: zh, summaryEn: en, guideZh: '', guideEn: '' }
          })
          const hit =
            needle === ''
              ? rows
              : rows.filter(row => (row.summaryZh + '\n' + row.summaryEn).toLowerCase().indexOf(needle) >= 0)
          if (hit.length > 0) {
            kept.push({
              title: typeof group.title === 'string' ? group.title : '',
              titleEn: typeof group.titleEn === 'string' ? group.titleEn : '',
              rows: hit,
            })
          }
        }
        return kept
      }

      /** Host warnings are advisory; both channels can emit them. */
      const warningsBlock = warnings => {
        const list = Array.isArray(warnings) ? warnings : []
        if (list.length === 0) return null
        return h(
          'details',
          { className: 'dc-warn' },
          h('summary', null, T.warnings + '（' + list.length + '）'),
          h('ul', null, list.map((warning, index) => h('li', { key: String(index) }, String(warning)))),
        )
      }

      /** GitHub channel: one release's notes, grouped by their section headings. */
      function GithubView(props) {
        const data = props.data || {}
        const github = data.github || {}
        const releases = Array.isArray(github.releases) ? github.releases : []
        const currentVersion = typeof props.currentVersion === 'string' ? props.currentVersion : ''
        const query = props.query

        const matched = releases.find(rel => sameVersion(rel.version, currentVersion))
        const fallback = matched === undefined
          ? releases.length > 0
            ? releases[0].version
            : ''
          : matched.version
        const selected = props.pick !== '' ? props.pick : fallback
        const release = releases.find(rel => rel.version === selected) || null
        const isCurrent = matched !== undefined && sameVersion(selected, currentVersion)

        const tags = []
        if (release !== null) {
          if (release.prerelease) tags.push([T.next, 'dc-tag-next'])
          if (releases.length > 0 && releases[0].version === selected) tags.push([T.latest, 'dc-tag-latest'])
        }

        const meta = []
        if (release !== null && release.publishedAt) meta.push([T.published, stamp(release.publishedAt)])
        if (release !== null && typeof release.tag === 'string' && release.tag !== '') {
          meta.push([T.tag, release.tag])
        }
        if (data.generatedAt) meta.push([T.fetched, stamp(data.generatedAt)])
        if (github.via) meta.push([T.sourceVia, github.via === 'atom' ? 'GitHub Atom' : 'GitHub API'])

        const links = []
        if (release !== null && release.htmlUrl) {
          links.push(h(ExternalLink, { key: 'tag', href: release.htmlUrl, label: T.openOnGithub }))
        }
        if (release !== null && release.compareUrl) {
          links.push(h(ExternalLink, { key: 'compare', href: release.compareUrl, label: T.compare }))
        }
        if (github.releasesPage) {
          links.push(h(ExternalLink, { key: 'page', href: github.releasesPage, label: T.channelGithub }))
        }

        const versionOptions =
          releases.length > 0
            ? releases.map(rel =>
                h(
                  'option',
                  { key: rel.version, value: rel.version },
                  rel.version +
                    (rel.publishedAt ? ' · ' + stamp(rel.publishedAt) : '') +
                    (rel.prerelease ? ' · ' + T.next : ''),
                ),
              )
            : selected === ''
              ? []
              : [h('option', { key: selected, value: selected }, selected)]

        const groups = filterGroups(release === null ? [] : release.groups, query)
        const trimmed = query.trim()
        const emptyText =
          releases.length === 0 ? T.noNotes : trimmed === '' ? T.emptyNotes : fmt(T.emptySearch, { q: trimmed })

        return h(
          'div',
          { className: 'dc-root' },
          h(
            'div',
            { className: 'dc-shell' },
            props.header,

            h(
              'div',
              { className: 'dc-hero' },
              h(
                'div',
                { className: 'dc-hero-top' },
                h('span', { className: 'dc-hero-label' }, isCurrent ? T.current : T.viewing),
                h('span', { className: 'dc-hero-version' }, selected === '' ? T.unknown : selected),
                tags.map(([text, cls]) => h('span', { key: text, className: 'dc-tag ' + cls }, text)),
              ),
              meta.length === 0
                ? null
                : h(
                    'div',
                    { className: 'dc-meta' },
                    meta.map(([key, value]) =>
                      h(
                        'div',
                        { className: 'dc-meta-item', key },
                        h('span', { className: 'dc-meta-key' }, key),
                        h('span', { className: 'dc-meta-val', title: value }, value),
                      ),
                    ),
                  ),
              links.length === 0 ? null : h('div', { className: 'dc-hero-links' }, links),
            ),

            h(
              'div',
              { className: 'dc-tools' },
              h(
                'label',
                { className: 'dc-field' },
                h('span', { className: 'dc-field-key' }, T.versionLabel),
                h(
                  'select',
                  {
                    className: 'dc-select',
                    value: selected,
                    disabled: releases.length === 0,
                    onChange: event => props.setPick(event.target.value),
                  },
                  versionOptions,
                ),
              ),
              h(
                'label',
                { className: 'dc-field dc-field-grow' },
                h('span', { className: 'dc-field-key' }, T.search),
                h('input', {
                  className: 'dc-input',
                  type: 'search',
                  value: query,
                  placeholder: T.searchHint,
                  onChange: event => props.setQuery(event.target.value),
                }),
              ),
              isCurrent || props.pick === ''
                ? null
                : h(
                    'button',
                    {
                      type: 'button',
                      className: 'dc-btn dc-btn-quiet',
                      onClick: () => props.setPick(''),
                      title: T.backToCurrent,
                    },
                    T.backToCurrent,
                  ),
            ),

            releases.length === 0 ? h('p', { className: 'dc-soft' }, T.noReleases) : null,

            groups.length === 0
              ? h('p', { className: 'dc-soft' }, emptyText)
              : groups.map((group, index) =>
                  h(Section, {
                    key: (group.title || 'group') + '#' + String(index),
                    title: group.title === '' ? T.steps : group.title,
                    note: group.titleEn,
                    rows: group.rows,
                    linkBase: '',
                    emptyText,
                  }),
                ),

            warningsBlock(data.warnings),
          ),
        )
      }

      function ChangelogPanel() {
        const [channel, setChannel] = React.useState('github')
        const { state, retry } = useChangelog(channel)
        const [pick, setPick] = React.useState('')
        const [query, setQuery] = React.useState('')
        const { bridge: channelBridge, snapshot: channelSnapshot } = useDesktopChannel()
        const [pendingChannel, setPendingChannel] = React.useState(null)
        const [channelNotice, setChannelNotice] = React.useState(null)

        /* The two channels carry different version lists, so a switch drops the pick. */
        const switchChannel = next => {
          if (next === channel) return
          setChannel(next)
          setPick('')
          setQuery('')
        }

        const refreshButton = h(
          'button',
          { type: 'button', className: 'dc-btn', onClick: retry, title: T.refresh },
          h(
            'svg',
            { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
              strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
            h('path', { d: 'M20.5 12a8.5 8.5 0 1 1-2.6-6.1' }),
            h('path', { d: 'M20.5 4.5V10H15' }),
          ),
          T.refresh,
        )

        /* The channel switch stays reachable while loading and after a failure. */
        const head = extra =>
          h(
            'div',
            { className: 'dc-head' },
            h(
              'div',
              { className: 'dc-head-text' },
              h('h1', { className: 'dc-title' }, T.title),
              h('p', { className: 'dc-sub' }, T.subtitle),
            ),
            h(
              'div',
              { className: 'dc-head-actions' },
              h(
                'label',
                { className: 'dc-field dc-field-inline', title: T.sourceTitle },
                h('span', { className: 'dc-field-key' }, T.source),
                h(
                  'select',
                  {
                    className: 'dc-select',
                    value: channel,
                    onChange: event => switchChannel(event.target.value),
                  },
                  h('option', { value: 'npm' }, T.channelNpm),
                  h('option', { value: 'github' }, T.channelGithub),
                ),
              ),
              extra,
            ),
          )

        const readyData = state.phase === 'ready' ? state.data || {} : null
        const installed = readyData && readyData.current ? readyData.current : {}
        const bridgeState = channelSnapshot.state
        const manifestChannel =
          typeof installed.channel === 'string' && UPDATE_CHANNEL_IDS.indexOf(installed.channel) >= 0
            ? installed.channel
            : null
        const currentChannel =
          channelBridge !== null
            ? bridgeState && UPDATE_CHANNEL_IDS.indexOf(bridgeState.channel) >= 0
              ? bridgeState.channel
              : null
            : manifestChannel
        const currentChannelLabel = currentChannel === null ? '' : channelLabelOf(currentChannel)
        const channelBusy =
          pendingChannel !== null ||
          (bridgeState !== undefined && bridgeState !== null && bridgeState.changing === true)
        const updateInfo =
          readyData && currentChannel !== null && readyData.updates && readyData.updates.channels
            ? readyData.updates.channels[currentChannel]
            : null

        const noticeMatchOf = state =>
          state
            ? {
                channel: state.channel,
                unlocked: state.unlocked === true,
                error: state.error === undefined ? null : state.error,
              }
            : null

        const changeUpdateChannel = next => {
          if (channelBridge === null || channelBusy || UPDATE_CHANNEL_IDS.indexOf(next) < 0) return
          if (
            bridgeState !== undefined &&
            bridgeState !== null &&
            bridgeState.channel === next &&
            bridgeState.error === undefined &&
            bridgeState.changing !== true
          ) {
            return
          }
          setPendingChannel(next)
          setChannelNotice(null)
          Promise.resolve()
            .then(() => channelBridge.set(next))
            .then(
              result => {
                setPendingChannel(null)
                const kind = result && result.kind
                if (kind === 'applied') {
                  setChannelNotice({
                    tone: 'ok',
                    text: fmt(T.channelSwitched, { v: channelLabelOf(next) }),
                    match: noticeMatchOf(result && result.state) || noticeMatchOf(bridgeState),
                  })
                } else if (kind !== 'unchanged') {
                  const reason = result && result.kind === 'failed' ? result.reason : 'save'
                  setChannelNotice({
                    tone: 'error',
                    text: channelFailureText(reason),
                    match: noticeMatchOf(result && result.state) || noticeMatchOf(bridgeState),
                  })
                }
              },
              () => {
                setPendingChannel(null)
                setChannelNotice({
                  tone: 'error',
                  text: T.channelUncertain,
                  match: noticeMatchOf(bridgeState),
                })
              },
            )
        }

        let updateSummary = null
        if (state.phase !== 'ready' || readyData === null) {
          updateSummary = h('span', { className: 'dc-updatebar-note' }, T.updateChecking)
        } else if (
          typeof installed.version !== 'string' ||
          installed.version === '' ||
          currentChannel === null ||
          updateInfo === undefined ||
          updateInfo === null ||
          typeof updateInfo.version !== 'string'
        ) {
          updateSummary = h(
            'span',
            { className: 'dc-updatebar-note' },
            currentChannelLabel === ''
              ? channelSnapshot.phase === 'loading'
                ? T.channelLoading
                : T.updateUnknownChannel
              : fmt(T.updateUnknown, { channel: currentChannelLabel }),
          )
        } else if (updateInfo.newer === true) {
          updateSummary = h(
            React.Fragment,
            null,
            h('span', { className: 'dc-updatebar-new', role: 'status' }, fmt(T.updateNew, { v: updateInfo.version })),
            h(
              'span',
              { className: 'dc-updatebar-note' },
              fmt(T.updateDetail, {
                current: installed.version,
                channel: currentChannelLabel,
                latest: updateInfo.version,
              }),
            ),
          )
        } else if (updateInfo.upToDate === true) {
          updateSummary = h(
            'span',
            { className: 'dc-updatebar-note' },
            fmt(T.updateUpToDate, { current: installed.version, channel: currentChannelLabel }),
          )
        } else {
          updateSummary = h(
            'span',
            { className: 'dc-updatebar-note' },
            fmt(T.updateAhead, {
              current: installed.version,
              channel: currentChannelLabel,
              latest: updateInfo.version,
            }),
          )
        }

        const noticeMatches =
          channelNotice !== null &&
          channelNotice.match !== null &&
          channelNotice.match !== undefined &&
          bridgeState !== undefined &&
          bridgeState !== null &&
          bridgeState.changing !== true &&
          channelNotice.match.channel === bridgeState.channel &&
          channelNotice.match.unlocked === (bridgeState.unlocked === true) &&
          channelNotice.match.error === (bridgeState.error === undefined ? null : bridgeState.error)
        const channelFeedback = noticeMatches
          ? h(
              'span',
              {
                className: channelNotice.tone === 'error' ? 'dc-updatebar-error' : 'dc-updatebar-ok',
                role: 'status',
              },
              channelNotice.text,
            )
          : channelSnapshot.failed
            ? h('span', { className: 'dc-updatebar-error', role: 'alert' }, T.channelReadError)
            : bridgeState !== undefined && bridgeState !== null && bridgeState.error !== undefined
              ? h(
                  'span',
                  { className: 'dc-updatebar-error', role: 'alert' },
                  bridgeState.error === 'format' ? T.channelConfigError : T.channelApplyFailed,
                )
              : null

        let channelControl = null
        if (channelBridge === null) {
          channelControl = h(
            'div',
            { className: 'dc-updatebar-channel-static' },
            h('span', { className: 'dc-field-key' }, T.updateChannel),
            h(
              'span',
              { className: 'dc-updatebar-channel-value' },
              currentChannelLabel === '' ? T.channelMissing : currentChannelLabel,
            ),
            h('span', { className: 'dc-updatebar-note' }, '（' + T.channelWebOnly + '）'),
          )
        } else {
          const choices = [
            { id: 'stable', label: T.channelStable },
            { id: 'develop', label: T.channelDevelop },
          ]
          if (bridgeState && (bridgeState.unlocked === true || bridgeState.channel === 'nightly')) {
            choices.push({ id: 'nightly', label: T.channelNightly })
          }
          const shown =
            pendingChannel !== null ? pendingChannel : bridgeState && bridgeState.channel ? bridgeState.channel : ''
          const known = choices.some(choice => choice.id === shown)
          const placeholder =
            shown === ''
              ? channelSnapshot.phase === 'loading'
                ? T.channelLoading
                : T.channelMissing
              : T.channelMissing
          channelControl = h(
            'label',
            { className: 'dc-field dc-field-inline dc-updatebar-channel' },
            h('span', { className: 'dc-field-key' }, T.updateChannel),
            h(
              'select',
              {
                className: 'dc-select',
                value: shown,
                disabled: channelBusy || bridgeState === undefined || bridgeState === null,
                'aria-label': T.updateChannel,
                'aria-busy': channelBusy,
                onChange: event => changeUpdateChannel(event.target.value),
              },
              known
                ? null
                : h(
                    'option',
                    { value: shown, disabled: true },
                    pendingChannel !== null ? T.channelSwitching : placeholder,
                  ),
              choices.map(choice => h('option', { key: choice.id, value: choice.id }, choice.label)),
            ),
          )
        }

        const hasNewVersion =
          readyData !== null && updateInfo !== undefined && updateInfo !== null && updateInfo.newer === true
        const updateBar = h(
          'div',
          {
            className: 'dc-updatebar' + (hasNewVersion ? ' dc-updatebar-hasnew' : ''),
            role: 'group',
            'aria-label': T.dshUpdate,
          },
          h(
            'div',
            { className: 'dc-updatebar-main' },
            h('span', { className: 'dc-updatebar-label' }, T.dshUpdate),
            updateSummary,
            channelFeedback,
          ),
          channelControl,
        )
        const pageHeader = extra => h(React.Fragment, null, head(extra), updateBar)


        if (state.phase === 'failed') {
          return h(
            'div',
            { className: 'dc-root' },
            h(
              'div',
              { className: 'dc-shell' },
              pageHeader(refreshButton),
              h(Failure, { title: T.title, error: state.error, onRetry: retry }),
            ),
          )
        }

        if (state.phase !== 'ready') {
          return h(
            'div',
            { className: 'dc-root' },
            h(
              'div',
              { className: 'dc-shell' },
              pageHeader(refreshButton),
              h('span', { style: { display: 'none' } }, T.loading),
              h(Skeleton),
            ),
          )
        }

        const data = state.data || {}
        const current = data.current || {}

        if (data.channel === 'github') {
          return h(GithubView, {
            data,
            currentVersion: typeof current.version === 'string' ? current.version : '',
            pick,
            setPick,
            query,
            setQuery,
            header: pageHeader(refreshButton),
          })
        }

        const view = derive(data, pick)
        const distTags = (data.registry && data.registry.distTags) || {}
        const activeVersion = view.selected === '' ? current.version : view.selected
        const release = view.release
        const isCurrent = activeVersion === view.currentVersion
        const enteringRows = filterRows((view.entering && view.entering.rows) || [], query)
        const leavingRows = filterRows((view.leaving && view.leaving.rows) || [], query)
        const warnings = Array.isArray(data.warnings) ? data.warnings : []
        const hasAny = enteringRows.length > 0 || leavingRows.length > 0

        const tags = []
        if (activeVersion !== '' && distTags.latest === activeVersion) tags.push(T.latest)
        if (activeVersion !== '' && distTags.next === activeVersion && distTags.next !== distTags.latest) {
          tags.push(T.next)
        }

        const meta = []
        if (release !== null && release.publishedAt) {
          meta.push([T.published, stamp(release.publishedAt), false])
        }
        if (current.commit) meta.push([T.build, shortCommit(current.commit), false])
        if (data.generatedAt) meta.push([T.fetched, stamp(data.generatedAt), false])

        const versionOptions =
          view.releases.length > 0
            ? view.releases.map(rel => {
                const suffix = rel.publishedAt ? ' · ' + stamp(rel.publishedAt) : ''
                return h('option', { key: rel.version, value: rel.version }, rel.version + suffix)
              })
            : activeVersion === ''
              ? []
              : [h('option', { key: activeVersion, value: activeVersion }, activeVersion)]

        return h(
          'div',
          { className: 'dc-root' },
          h(
            'div',
            { className: 'dc-shell' },
            pageHeader(refreshButton),

            h(
              'div',
              { className: 'dc-hero' },
              h(
                'div',
                { className: 'dc-hero-top' },
                h('span', { className: 'dc-hero-label' }, isCurrent ? T.current : T.viewing),
                h('span', { className: 'dc-hero-version' }, activeVersion === '' ? T.unknown : activeVersion),
                tags.map(tag =>
                  h(
                    'span',
                    { key: tag, className: 'dc-tag ' + (tag === T.latest ? 'dc-tag-latest' : 'dc-tag-next') },
                    tag,
                  ),
                ),
              ),
              meta.length === 0
                ? null
                : h(
                    'div',
                    { className: 'dc-meta' },
                    meta.map(([key, value, plain]) =>
                      h(
                        'div',
                        { className: 'dc-meta-item', key },
                        h('span', { className: 'dc-meta-key' }, key),
                        h(
                          'span',
                          { className: 'dc-meta-val' + (plain ? ' dc-meta-val-plain' : ''), title: value },
                          value,
                        ),
                      ),
                    ),
                  ),
            ),

            h(
              'div',
              { className: 'dc-tools' },
              h(
                'label',
                { className: 'dc-field' },
                h('span', { className: 'dc-field-key' }, T.versionLabel),
                h(
                  'select',
                  { className: 'dc-select', value: activeVersion, onChange: event => setPick(event.target.value) },
                  versionOptions,
                ),
              ),
              h(
                'label',
                { className: 'dc-field dc-field-grow' },
                h('span', { className: 'dc-field-key' }, T.search),
                h('input', {
                  className: 'dc-input',
                  type: 'search',
                  value: query,
                  placeholder: T.searchHint,
                  onChange: event => setQuery(event.target.value),
                }),
              ),
              isCurrent
                ? null
                : h(
                    'button',
                    {
                      type: 'button',
                      className: 'dc-btn dc-btn-quiet',
                      onClick: () => setPick(''),
                      title: T.backToCurrent,
                    },
                    T.backToCurrent,
                  ),
            ),

            view.releases.length === 0 ? h('p', { className: 'dc-soft' }, T.noReleases) : null,

            h(Section, {
              title: fmt(T.entering, { v: activeVersion }),
              note:
                view.older === null
                  ? ''
                  : fmt(T.enteringNote, { from: view.older.version, to: activeVersion }),
              rows: enteringRows,
              linkBase: view.linkBase,
              emptyText: query.trim() === '' ? T.emptyEntering : fmt(T.emptySearch, { q: query.trim() }),
            }),

            h(Section, {
              title: fmt(T.leaving, { v: activeVersion }),
              note: fmt(T.leavingNote, { to: activeVersion }),
              rows: leavingRows,
              linkBase: view.linkBase,
              emptyText: query.trim() === '' ? T.emptyLeaving : fmt(T.emptySearch, { q: query.trim() }),
            }),

            query.trim() !== '' && !hasAny
              ? h('p', { className: 'dc-soft' }, fmt(T.emptySearch, { q: query.trim() }))
              : null,

            (data.guide && data.guide.sections && data.guide.sections.length === 0) || data.guide === undefined
              ? h('p', { className: 'dc-soft' }, T.noGuide)
              : null,

            warningsBlock(warnings),
          ),
        )
      }

      return {
        inject: ['slots', 'locale'],
        apply(ctx) {
          const disposers = []
          try {
            /* Stylesheet injection goes through the document itself: the client
               context is a restricted proxy, and a style element keyed by a fixed
               id survives bundle reloads without stacking duplicates. */
            ctx.effect(() => {
              if (typeof document === 'undefined' || document.head === null) return () => {}
              let element = document.getElementById(STYLE_ID)
              if (element === null) {
                element = document.createElement('style')
                element.id = STYLE_ID
                document.head.appendChild(element)
              }
              element.textContent = CSS
              return () => {
                element.remove()
              }
            })
            try {
              ctx.locale.register(NS, {
                zh: { meta: { title: T.title, description: T.subtitle } },
                en: { meta: { title: 'Changelog', description: 'DeepSeek Harness client release notes' } },
              })
            } catch (error) {
              console.error('[dsh-changelog] locale register failed', error)
            }
            disposers.push(
              ctx.slots.inject('sidebar.panellist', () =>
                ctx.slots.register(
                  {
                    name: 'sidebar.panellist',
                    id: PANEL_KEY,
                    order: 30,
                    label: () => T.title,
                    registrant: 'dsh-changelog',
                  },
                  ChangelogIcon,
                ),
              ),
            )
            disposers.push(
              ctx.slots.inject('main', () =>
                ctx.slots.register(
                  {
                    name: 'main',
                    key: PANEL_KEY,
                    registrant: 'dsh-changelog',
                  },
                  ChangelogPanel,
                ),
              ),
            )
          } catch (error) {
            for (const dispose of disposers.reverse()) dispose()
            throw error
          }
          ctx.effect(() => () => {
            for (const dispose of disposers.reverse()) dispose()
            disposers.length = 0
          })
        },
      }
    },
  })
})()
