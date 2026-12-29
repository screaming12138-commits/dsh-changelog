/**
 * dsh-changelog — host half.
 *
 * Reads the running client's version from the packaged app manifest, then serves
 * release notes over a same-origin `webServer` route so the browser half can read
 * them without CORS or credentials.
 *
 * Two channels, picked with the `channel` query parameter (GitHub when omitted):
 *   npm     the published npm registry list plus the packaged upgrade guide
 *   github  the deepseek-harness GitHub releases, each note body split into its
 *           Chinese and English halves and grouped by its section headings
 *
 * Routes (GitHub Releases is the default channel):
 *   GET /dsh-changelog/data                            GitHub payload (cached)
 *   GET /dsh-changelog/data?channel=npm                npm payload (cached)
 *   GET /dsh-changelog/data?channel=github&refresh=1   bypass that channel's cache
 *
 * Nothing else in the app is touched, and the plugin installs no timers.
 */
import { closeSync, openSync, readFileSync, readSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

/** Cordis plugin identity, used by the loader's diagnostics. */
export const name = 'dsh-changelog'

/** Hard dependency: the browser half reads these routes over the same origin. */
export const inject = ['webServer']

/** Registry documents that list every published release with its publish time. */
const REGISTRY_URLS = [
  'https://registry.npmjs.org/@deepseek-ai%2Fdsh',
  'https://registry.npmmirror.com/@deepseek-ai/dsh',
]

/** Each published package carries one README that covers every past release. */
const GUIDE_URLS = [
  version => `https://unpkg.com/@deepseek-ai/dsh@${version}/docs/upgrade-guide/README.md`,
  version => `https://cdn.jsdelivr.net/npm/@deepseek-ai/dsh@${version}/docs/upgrade-guide/README.md`,
]

/** Public base used to turn a guide's relative links into browsable URLs. */
const GUIDE_BASE = version =>
  `https://unpkg.com/@deepseek-ai/dsh@${version}/docs/upgrade-guide/`

/** GitHub repository whose releases back the `github` channel. */
const GITHUB_REPO = 'deepseek-ai/deepseek-harness'

/** Human-facing releases page; the panel links to it and to single tags. */
const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`

/**
 * Release-list endpoints, direct first.
 *
 * The GitHub origin is unreachable from a blocked network, so the same read-only
 * call is also asked of public mirrors; the first answer wins and every miss is
 * reported as a warning, exactly like the npm candidates above.
 */
const GITHUB_API_URLS = [
  `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=100`,
  `https://gh-proxy.com/https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=100`,
  `https://ghfast.top/https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=100`,
]

/** Atom fallback: no API rate limit, but the notes arrive as rendered HTML. */
const GITHUB_ATOM_URLS = [
  `https://github.com/${GITHUB_REPO}/releases.atom`,
  `https://gh-proxy.com/https://github.com/${GITHUB_REPO}/releases.atom`,
  `https://ghfast.top/https://github.com/${GITHUB_REPO}/releases.atom`,
]

/** Channel ids the route accepts; anything else falls back to github. */
const CHANNELS = [
  { id: 'npm', label: 'npm 仓库', detail: 'npm registry + 包内升级指南' },
  { id: 'github', label: 'GitHub Releases', detail: 'deepseek-harness 仓库的发布说明' },
]

/** The GitHub API answers 403 without a user agent, so both channels send one. */
const GITHUB_HEADERS = {
  accept: 'application/vnd.github+json',
  'user-agent': 'dsh-changelog',
}

const ATOM_HEADERS = {
  accept: 'application/atom+xml, application/xml;q=0.9, text/plain;q=0.8, */*;q=0.5',
  'user-agent': 'dsh-changelog',
}

/** Desktop update channels exposed by the packaged desktop updater feed. */
const DESKTOP_UPDATE_CHANNELS = ['stable', 'develop', 'nightly']

const UPDATE_FEED_HEADERS = {
  accept: 'text/yaml, text/plain;q=0.9, */*;q=0.5',
  'user-agent': 'dsh-changelog',
}


/** Cache lifetime for the assembled payload. */
const CACHE_TTL_MS = 5 * 60 * 1000

/** Per-request network deadline. */
const FETCH_TIMEOUT_MS = 15_000

const require_ = createRequire(import.meta.url)

/**
 * Fetch a URL as text, trying each candidate in order.
 * @param candidates - absolute URLs (or a version, for the guide factories).
 * @returns the first successful body plus the URL that answered.
 */
async function fetchFirstText(candidates, options = {}) {
  const failures = []
  const headers =
    options.headers === undefined
      ? { accept: 'text/plain, application/json;q=0.9, */*;q=0.5' }
      : options.headers
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : FETCH_TIMEOUT_MS
  /* Mirrors answer 403 when they throttle, so one polite retry is worth the wait. */
  const retryable = status => status === 403 || status === 408 || status === 429 || status >= 500
  for (const url of candidates) {
    let lastFailure = ''
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(timeoutMs),
          headers,
        })
        if (response.ok) return { text: await response.text(), url }
        lastFailure = `${url} -> HTTP ${response.status}`
        if (!retryable(response.status)) break
      } catch (error) {
        lastFailure = `${url} -> ${error instanceof Error ? error.message : String(error)}`
        break
      }
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    if (lastFailure !== '') failures.push(lastFailure)
  }
  throw new Error(failures.join('; '))
}

/**
 * Read one JSON entry out of an asar archive.
 *
 * The archive is a header pickle followed by the concatenated member bytes;
 * Electron patches fs to hide that on the main thread, but the plugin may load
 * in a worker, so the layout is decoded here instead. Returns null when the
 * member is absent or the archive is unreadable.
 */
function readAsarJson(asarPath, entry) {
  let fd
  try {
    fd = openSync(asarPath, 'r')
    const head = Buffer.alloc(16)
    readSync(fd, head, 0, 16, 0)
    const headerPickleSize = head.readUInt32LE(4)
    if (!Number.isFinite(headerPickleSize) || headerPickleSize <= 0 || headerPickleSize > 64 * 1024 * 1024) {
      return null
    }
    const pickle = Buffer.alloc(headerPickleSize)
    readSync(fd, pickle, 0, headerPickleSize, 8)
    const jsonSize = pickle.readUInt32LE(4)
    if (!Number.isFinite(jsonSize) || jsonSize <= 0 || jsonSize > headerPickleSize) return null
    const index = JSON.parse(pickle.subarray(8, 8 + jsonSize).toString('utf8'))

    let node = index
    for (const part of entry.split('/').filter(Boolean)) {
      node = node?.files?.[part]
      if (node === undefined || node === null) return null
    }
    if (node.files !== undefined) return null
    const size = Number(node.size)
    const offset = Number(node.offset)
    if (!Number.isFinite(size) || !Number.isFinite(offset) || size <= 0) return null
    const body = Buffer.alloc(size)
    readSync(fd, body, 0, size, offset + 8 + headerPickleSize)
    return JSON.parse(body.toString('utf8'))
  } catch {
    return null
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd)
      } catch {
        /* Closing is best effort; a leaked handle here cannot outlive the call. */
      }
    }
  }
}

/**
 * The version of the client that is running this plugin.
 *
 * Preferred source is the packaged desktop manifest, which carries the version,
 * the update channel and the build commit together. A plain `app.getVersion()`
 * and finally the registry's `latest` tag cover the rest.
 */
/**
 * Read one member of a package archive.
 *
 * Electron patches `fs` so `<archive>.asar/<inner>` is a readable path, and that
 * path is tried first: inside the desktop host the patched `open`/`read` rejects
 * the raw archive coordinates the fallback reader needs. Under plain Node the
 * first attempt throws and the reader below parses the archive header itself.
 */
function readManifest(asarPath, entry) {
  try {
    const parsed = JSON.parse(readFileSync(path.join(asarPath, entry), 'utf8'))
    if (parsed !== null && typeof parsed === 'object') return parsed
  } catch {
    /* Not a patched filesystem, or the member is absent. */
  }
  return readAsarJson(asarPath, entry)
}

/** Candidate `resources` directories, nearest first. */
function resourcesRoots() {
  const roots = []
  const push = value => {
    if (typeof value === 'string' && value !== '' && !roots.includes(value)) roots.push(value)
  }
  push(process.resourcesPath)
  push(process.env.DSH_RESOURCES_PATH)
  push(process.env.DSH_DESKTOP_RESOURCES)

  const execPath = typeof process.execPath === 'string' ? process.execPath : ''
  let directory = execPath === '' ? '' : path.dirname(execPath)
  for (let depth = 0; depth < 6; depth += 1) {
    if (directory === '' || directory === path.dirname(directory)) break
    push(path.join(directory, 'resources'))
    directory = path.dirname(directory)
  }
  return roots
}

/**
 * The running client's version, channel and build commit.
 *
 * Preferred source is the packaged desktop manifest, which carries the version,
 * the update channel and the build commit together. A plain `app.getVersion()`
 * and finally the registry's `latest` tag cover the rest.
 */
function readCurrent() {
  const warnings = []
  const asarPaths = []
  for (const root of resourcesRoots()) {
    for (const candidate of [path.join(root, 'app.asar'), path.join(root, 'app')]) {
      if (!asarPaths.includes(candidate)) asarPaths.push(candidate)
    }
  }

  const failures = []
  for (const asarPath of asarPaths) {
    const manifest = readManifest(asarPath, 'package.json')
    if (manifest !== null && typeof manifest.version === 'string' && manifest.version !== '') {
      return {
        version: manifest.version,
        channel: typeof manifest.dshDesktopUpdateChannel === 'string' ? manifest.dshDesktopUpdateChannel : null,
        commit: typeof manifest.dshBuildCommit === 'string' ? manifest.dshBuildCommit : null,
        source: 'manifest',
        asarPath,
        warnings,
      }
    }
    failures.push(`${asarPath}: no version`)
  }

  try {
    const electron = require_('electron')
    const version = electron?.app?.getVersion?.()
    if (typeof version === 'string' && version !== '') {
      return { version, channel: null, commit: null, source: 'electron', warnings }
    }
    failures.push('electron: no version')
  } catch (error) {
    failures.push(`electron: ${error instanceof Error ? error.message : String(error)}`)
  }

  warnings.push(`current: ${failures.join(' | ')}`)
  return { version: null, channel: null, commit: null, source: 'unknown', warnings }
}

/** Parse a SemVer version into its numeric core and prerelease identifiers; null when malformed. */
function parseSemver(value) {
  if (typeof value !== 'string') return null
  const match =
    /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(
      value.trim(),
    )
  if (match === null) return null
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] === undefined ? [] : match[4].split('.'),
  }
}

/**
 * Compare two SemVer strings by precedence (build metadata is ignored).
 * @returns -1 when left is older, 0 when equal, 1 when left is newer, or null when either side is not SemVer.
 */
function compareVersions(left, right) {
  const a = parseSemver(left)
  const b = parseSemver(right)
  if (a === null || b === null) return null
  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) return a.core[index] < b.core[index] ? -1 : 1
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0
  if (a.prerelease.length === 0) return 1
  if (b.prerelease.length === 0) return -1
  const length = Math.max(a.prerelease.length, b.prerelease.length)
  for (let index = 0; index < length; index += 1) {
    const x = a.prerelease[index]
    const y = b.prerelease[index]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    const xNumeric = /^\d+$/.test(x)
    const yNumeric = /^\d+$/.test(y)
    if (xNumeric && yNumeric) {
      const nx = Number(x)
      const ny = Number(y)
      if (nx !== ny) return nx < ny ? -1 : 1
      continue
    }
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1
    return x < y ? -1 : 1
  }
  return 0
}

/** Extract the feed base URL from the packaged desktop `app-update.yml`; null when absent or not HTTP(S). */
function parseUpdateFeedBase(text) {
  if (typeof text !== 'string') return null
  const match = /^url:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/m.exec(text)
  if (match === null) return null
  const url = match[1].trim()
  if (!/^https?:\/\//i.test(url)) return null
  return url.endsWith('/') ? url : url + '/'
}

/** Candidate desktop resources directories that may carry `app-update.yml`. */
function readUpdateFeedBase() {
  for (const root of resourcesRoots()) {
    try {
      const base = parseUpdateFeedBase(readFileSync(path.join(root, 'app-update.yml'), 'utf8'))
      if (base !== null) return base
    } catch {
      /* Try the next candidate resources directory. */
    }
  }
  return null
}

/** Read the version and publish time from one electron-updater channel feed. */
function parseUpdateFeed(text) {
  if (typeof text !== 'string') return null
  const version = /^version:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/m.exec(text)
  if (version === null) return null
  const date = /^releaseDate:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/m.exec(text)
  return { version: version[1], publishedAt: date === null ? null : date[1] }
}

/**
 * Read the packaged Desktop updater feeds for every update channel and compare each
 * latest version with the running DSH version. The actual channel is a Desktop
 * setting known to the renderer, so all three are reported and the browser half picks one.
 */
async function collectDesktopUpdates(current, payload, warnings) {
  const base = readUpdateFeedBase()
  const version = typeof current?.version === 'string' && current.version !== '' ? current.version : null
  const channels = {}
  for (const id of DESKTOP_UPDATE_CHANNELS) channels[id] = null
  if (base !== null) {
    await Promise.all(
      DESKTOP_UPDATE_CHANNELS.map(async id => {
        const url = new URL(`${id}.yml`, base).toString()
        try {
          const raw = await fetchFirstText([url], { headers: UPDATE_FEED_HEADERS, timeoutMs: 10_000 })
          const feed = parseUpdateFeed(raw.text)
          if (feed === null) throw new Error('the feed has no version')
          const order = version === null ? null : compareVersions(version, feed.version)
          channels[id] = {
            version: feed.version,
            publishedAt: feed.publishedAt,
            sourceUrl: raw.url,
            newer: order === -1,
            upToDate: order === 0,
          }
        } catch (error) {
          channels[id] = null
          warnings.push(`desktop update feed ${id}: ${error instanceof Error ? error.message : String(error)}`)
        }
      }),
    )
  }
  payload.updates = { feedBase: base, channels }
  return payload
}


/** Split one markdown table row into trimmed cells, honouring `\|` escapes. */
function splitRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells = []
  let buffer = ''
  for (let index = 0; index < trimmed.length; index += 1) {
    const char = trimmed[index]
    if (char === '\\' && trimmed[index + 1] === '|') {
      buffer += '|'
      index += 1
      continue
    }
    if (char === '|') {
      cells.push(buffer.trim())
      buffer = ''
      continue
    }
    buffer += char
  }
  cells.push(buffer.trim())
  return cells
}

/** Turn `[label](href)` into its href; unlinked text yields an empty string. */
function hrefOf(cell) {
  const match = /\[[^\]]*\]\(([^)]+)\)/.exec(cell)
  return match === null ? '' : match[1].trim()
}

/**
 * Parse the upgrade-guide README.
 *
 * The file is generated when the package is packed. Each `## v<X>` section
 * lists what to change when leaving release vX for the next one — vX is the
 * release being left, not the target. The table columns are
 * `Item | Summary | 摘要 | English | 中文`.
 */
function parseGuide(markdown) {
  const sections = []
  let current = null
  for (const raw of markdown.split(/\r?\n/)) {
    const heading = /^##\s+v([0-9][0-9A-Za-z.+-]*)\s*$/.exec(raw.trim())
    if (heading !== null) {
      current = { version: heading[1], rows: [] }
      sections.push(current)
      continue
    }
    if (current === null) continue
    const line = raw.trim()
    if (!line.startsWith('|')) continue
    const cells = splitRow(line)
    if (cells.length < 5) continue
    if (cells[0] === 'Item' || /^-+$/.test(cells[0])) continue
    current.rows.push({
      item: cells[0],
      summaryEn: cells[1],
      summaryZh: cells[2],
      guideEn: hrefOf(cells[3]),
      guideZh: hrefOf(cells[4]),
    })
  }
  return sections.filter(section => section.rows.length > 0)
}

/** Collapse one line of markdown into plain text: links keep their label, entities decode. */
function plainText(value) {
  return String(value ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, (whole, label, href) => (label.trim() === '' ? href : label))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Split one release body into its Chinese and English halves.
 *
 * Every body opens with a `[中文](#cn-<tag>) | [English](#en-<tag>)` switcher, then
 * a `<h3 id="cn-…">` heading, then `-` bullets — later sections may use a plain
 * `### heading` instead. Groups are paired by position, so each bullet ends up
 * carrying both languages and the panel can render Chinese with an English hint.
 */
function parseReleaseBody(markdown) {
  const zh = []
  const en = []
  let lang = 'zh'
  let group = null
  let last = null
  let compareUrl = ''

  const target = () => (lang === 'en' ? en : zh)
  const open = title => {
    group = { title, rows: [] }
    target().push(group)
    last = null
  }

  for (const raw of String(markdown ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '') {
      last = null
      continue
    }
    if (/^\[中文\]\(#cn-[^)]*\)\s*\|\s*\[English\]\(#en-[^)]*\)$/i.test(line)) continue
    if (/^\[English\]\(#en-[^)]*\)\s*\|\s*\[中文\]\(#cn-[^)]*\)$/i.test(line)) continue
    /* The atom fallback keeps the switcher as raw anchors. */
    if (/href="[^"]*#cn-[^"]*"/i.test(line) && /href="[^"]*#en-[^"]*"/i.test(line)) continue

    if (/^(?:full changelog|完整变更日志|完整变更)\s*[:：]/i.test(line)) {
      /* Rendered bodies wrap the URL in an anchor, the atom conversion keeps a
         markdown link, and a plain body spells the URL out directly. */
      const anchor = /href\s*=\s*"([^"]+)"/i.exec(line)
      const markdown = /\]\((https?:\/\/[^)\s]+)\)/i.exec(line)
      const raw = markdown !== null
        ? markdown[1]
        : anchor !== null
          ? anchor[1]
          : line.replace(/^(?:full changelog|完整变更日志|完整变更)\s*[:：]?\s*/i, '')
      const cleaned = plainText(raw).replace(/[)\]>,.;]+$/g, '')
      if (/^https?:\/\//i.test(cleaned)) compareUrl = cleaned
      continue
    }

    const htmlHead = /^<h([1-6])([^>]*)>([\s\S]*?)<\/h\1>\s*$/i.exec(line)
    if (htmlHead !== null) {
      const marker = /id\s*=\s*"[^"]*?(cn|en)[-_]/i.exec(htmlHead[2] ?? '')
      if (marker !== null) lang = marker[1].toLowerCase() === 'en' ? 'en' : 'zh'
      const title = plainText(htmlHead[3])
      if (title !== '') open(title)
      continue
    }

    const mdHead = /^(#{1,6})\s+(.*\S)\s*$/.exec(line)
    if (mdHead !== null) {
      const title = plainText(mdHead[2])
      if (title !== '') open(title)
      continue
    }

    const bullet = /^[-*+]\s+(.*)$/.exec(line)
    if (bullet !== null) {
      if (group === null) open('')
      const body = plainText(bullet[1])
      if (body === '') continue
      last = { text: body }
      group.rows.push(last)
      continue
    }

    if (line.startsWith('|')) continue

    if (last !== null) {
      const added = plainText(line)
      if (added !== '') last.text = (last.text + ' ' + added).trim()
      continue
    }

    if (group === null) open('')
    const body = plainText(line)
    if (body === '') continue
    last = { text: body }
    group.rows.push(last)
  }

  const groups = []
  const width = Math.max(zh.length, en.length)
  for (let index = 0; index < width; index += 1) {
    const zhGroup = zh[index] === undefined ? { title: '', rows: [] } : zh[index]
    const enGroup = en[index] === undefined ? { title: '', rows: [] } : en[index]
    const count = Math.max(zhGroup.rows.length, enGroup.rows.length)
    const rows = []
    for (let at = 0; at < count; at += 1) {
      const text = zhGroup.rows[at] === undefined ? '' : zhGroup.rows[at].text
      const textEn = enGroup.rows[at] === undefined ? '' : enGroup.rows[at].text
      if (text === '' && textEn === '') continue
      rows.push({ text: text === '' ? textEn : text, textEn })
    }
    if (rows.length === 0) continue
    groups.push({
      title: zhGroup.title === '' ? enGroup.title : zhGroup.title,
      titleEn: enGroup.title,
      rows,
    })
  }

  return { groups, compareUrl }
}

/** Newest first, then by version; shared by both GitHub readers. */
function sortReleases(releases) {
  releases.sort((left, right) => {
    const a = left.publishedAt === null ? 0 : Date.parse(left.publishedAt)
    const b = right.publishedAt === null ? 0 : Date.parse(right.publishedAt)
    if (a !== b) return b - a
    return String(right.version).localeCompare(String(left.version), 'en', { numeric: true })
  })
  return releases
}

/** Drop the repo's `dsh-` tag prefix so the panel shows `v0.2.3-alpha.1`. */
function releaseVersionOf(release) {
  const name = typeof release?.name === 'string' ? release.name.trim() : ''
  const tag = typeof release?.tag_name === 'string' ? release.tag_name.trim() : ''
  const raw = name !== '' ? name : tag
  return raw.replace(/^dsh-/i, '').trim()
}

/** Turn the API's release array into a newest-first list carrying parsed notes. */
function readGithubReleases(list) {
  const releases = []
  for (const item of Array.isArray(list) ? list : []) {
    if (item === null || typeof item !== 'object' || item.draft === true) continue
    const version = releaseVersionOf(item)
    if (version === '') continue
    const notes = parseReleaseBody(item.body)
    const tag = typeof item.tag_name === 'string' && item.tag_name !== '' ? item.tag_name : version
    releases.push({
      version,
      tag,
      name: typeof item.name === 'string' ? item.name : '',
      publishedAt:
        typeof item.published_at === 'string'
          ? item.published_at
          : typeof item.created_at === 'string'
            ? item.created_at
            : null,
      prerelease: item.prerelease === true,
      htmlUrl:
        typeof item.html_url === 'string' && item.html_url !== ''
          ? item.html_url
          : `${GITHUB_RELEASES_PAGE}/tag/${tag}`,
      compareUrl: notes.compareUrl,
      groups: notes.groups,
    })
  }
  return sortReleases(releases)
}

/** Decode the handful of XML entities an atom payload uses. */
function decodeXml(value) {
  return String(value ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * Rewrite rendered atom HTML into the line shapes parseReleaseBody understands.
 * Headings keep their tag so the language id survives; list items become bullets.
 */
function htmlToBody(html) {
  return decodeXml(html)
    .replace(
      /<h([1-6])([^>]*)>([\s\S]*?)<\/h\1>/gi,
      (whole, level, attrs, inner) => `\n<h${level}${attrs}>${inner}</h${level}>\n`,
    )
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (whole, href, label) => {
      const text = label.replace(/<[^>]+>/g, '').trim()
      return `[${text === '' ? href : text}](${href})`
    })
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(?:ul|ol|p|div|pre|blockquote)>/gi, '\n')
    .replace(/<(?:ul|ol|p|div|pre|blockquote)[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, ' ')
}

/** Parse the releases atom feed: the fallback when the API is unavailable. */
function readAtomReleases(xml) {
  const releases = []
  const pattern = /<entry>([\s\S]*?)<\/entry>/g
  let match
  while ((match = pattern.exec(String(xml ?? ''))) !== null) {
    const entry = match[1]
    const title = decodeXml(/<title[^>]*>([\s\S]*?)<\/title>/.exec(entry)?.[1] ?? '').trim()
    const updated = (/<updated>([\s\S]*?)<\/updated>/.exec(entry)?.[1] ?? '').trim()
    const href =
      /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/i.exec(entry)?.[1] ??
      /<link[^>]*href="([^"]+)"/i.exec(entry)?.[1] ??
      ''
    const content = /<content[^>]*>([\s\S]*?)<\/content>/.exec(entry)?.[1] ?? ''
    const notes = parseReleaseBody(htmlToBody(content))
    const version = releaseVersionOf({ name: title, tag_name: title })
    if (version === '') continue
    releases.push({
      version,
      tag: title,
      name: title,
      publishedAt: updated === '' ? null : updated,
      prerelease: /-(?:alpha|beta|rc|pre|next)/i.test(version),
      htmlUrl: decodeXml(href) === '' ? `${GITHUB_RELEASES_PAGE}/tag/${title}` : decodeXml(href),
      compareUrl: notes.compareUrl,
      groups: notes.groups,
    })
  }
  return sortReleases(releases)
}

/** Normalise the registry document into a newest-first release list. */
function readReleases(registry) {
  const times = registry?.time ?? {}
  const versions = Object.keys(registry?.versions ?? {})
  const releases = []
  for (const version of versions) {
    const publishedAt = typeof times[version] === 'string' ? times[version] : null
    releases.push({ version, publishedAt })
  }
  releases.sort((left, right) => {
    const a = left.publishedAt === null ? 0 : Date.parse(left.publishedAt)
    const b = right.publishedAt === null ? 0 : Date.parse(right.publishedAt)
    if (a !== b) return b - a
    return right.version.localeCompare(left.version, 'en', { numeric: true })
  })
  return releases
}

/** Assemble the whole payload; each source degrades into a warning, not a failure. */
/**
 * npm channel: the published registry list plus the packaged upgrade guide.
 * Every source degrades into a warning, never a failure of the whole payload.
 */
async function collectNpm(current, payload, warnings) {
  let releases = []
  let distTags = {}
  let registryUrl = null
  try {
    const registryRaw = await fetchFirstText(REGISTRY_URLS)
    registryUrl = registryRaw.url
    const registry = JSON.parse(registryRaw.text)
    releases = readReleases(registry)
    distTags = registry?.['dist-tags'] ?? {}
  } catch (error) {
    warnings.push(`registry: ${error instanceof Error ? error.message : String(error)}`)
  }

  const guideVersion =
    current.version ?? (typeof distTags.latest === 'string' ? distTags.latest : null)

  let guide = null
  if (guideVersion !== null) {
    try {
      const guideRaw = await fetchFirstText(GUIDE_URLS.map(make => make(guideVersion)))
      guide = {
        version: guideVersion,
        sourceUrl: guideRaw.url,
        sections: parseGuide(guideRaw.text),
      }
    } catch (error) {
      warnings.push(`guide: ${error instanceof Error ? error.message : String(error)}`)
    }
  } else {
    warnings.push('guide: no version to read a guide from')
  }

  payload.registry = { sourceUrl: registryUrl, distTags, releases }
  payload.guide = guide === null ? null : { ...guide, linkBase: GUIDE_BASE(guide.version) }
  payload.ok = releases.length > 0 || guide !== null
  return payload
}

/**
 * github channel: every release note straight from the repository, each body
 * already split into Chinese and English groups by parseReleaseBody above.
 */
async function collectGithub(payload, warnings) {
  const github = {
    repo: GITHUB_REPO,
    releasesPage: GITHUB_RELEASES_PAGE,
    sourceUrl: null,
    via: null,
    releases: [],
  }

  try {
    const raw = await fetchFirstText(GITHUB_API_URLS, { headers: GITHUB_HEADERS })
    github.releases = readGithubReleases(JSON.parse(raw.text))
    github.sourceUrl = raw.url
    github.via = 'api'
    if (github.releases.length === 0) {
      warnings.push('github: the API answered with no published release')
    }
  } catch (error) {
    warnings.push(`github: ${error instanceof Error ? error.message : String(error)}`)
    try {
      const raw = await fetchFirstText(GITHUB_ATOM_URLS, { headers: ATOM_HEADERS })
      github.releases = readAtomReleases(raw.text)
      github.sourceUrl = raw.url
      github.via = 'atom'
      warnings.push('github: API unavailable, read the releases atom feed instead (10 most recent releases)')
    } catch (atomError) {
      warnings.push(
        `github atom: ${atomError instanceof Error ? atomError.message : String(atomError)}`,
      )
    }
  }

  payload.github = github
  payload.ok = github.releases.length > 0
  if (!payload.ok) {
    warnings.push(`github: no release notes could be read from ${GITHUB_RELEASES_PAGE}`)
  }
  return payload
}

/** Assemble the whole payload for one channel. */
async function collect({ force, channel }) {
  const warnings = []
  const current = readCurrent()
  if (Array.isArray(current.warnings)) warnings.push(...current.warnings)

  const id = channel === 'npm' ? 'npm' : 'github'

  const payload = {
    ok: false,
    channel: id,
    channels: CHANNELS,
    generatedAt: new Date().toISOString(),
    forced: force,
    current: {
      version: current.version,
      channel: current.channel,
      commit: current.commit,
      source: current.source,
    },
    registry: { sourceUrl: null, distTags: {}, releases: [] },
    guide: null,
    github: null,
    warnings,
    updates: { feedBase: null, channels: {} },
  }

  const notes =
    id === 'github' ? collectGithub(payload, warnings) : collectNpm(current, payload, warnings)
  await Promise.all([notes, collectDesktopUpdates(current, payload, warnings)])
  return payload
}

/** Web-standard JSON response used by both routes. */
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

/** Exported for verification harnesses; the plugin itself only uses `apply`. */
export {
  collect,
  collectDesktopUpdates,
  compareVersions,
  parseGuide,
  parseReleaseBody,
  parseUpdateFeed,
  parseUpdateFeedBase,
  readAtomReleases,
  readCurrent,
  readGithubReleases,
  readReleases,
}

/**
 * Host plugin entry: register the read-only data route and own its lifetime
 * through `ctx.effect` so the route disappears with the plugin.
 */
export function apply(ctx) {
  /** One cache entry per channel, so refreshing GitHub never evicts npm. */
  const cache = new Map()
  const inflight = new Map()

  const readPayload = async (channel, force) => {
    const now = Date.now()
    const cached = cache.get(channel)
    if (!force && cached !== undefined && now - cached.at < CACHE_TTL_MS) return cached.payload
    const pending = inflight.get(channel)
    if (pending !== undefined) return pending
    const request = collect({ force, channel })
      .then(payload => {
        cache.set(channel, { at: Date.now(), payload })
        return payload
      })
      .finally(() => {
        inflight.delete(channel)
      })
    inflight.set(channel, request)
    return request
  }

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'exact',
      path: '/dsh-changelog/data',
      // Host route admission: DSH WebServer resolves `auth` and admits the request
      // through `webserver/authorize` (Connection checks origin and credentials).
      // Only an authenticated Peer reaches this resource. `engines.dsh` (>=0.2.3)
      // keeps this version off older hosts whose WebServer ignores `auth`.
      auth: 'required',
      resource: async request => {
        const url = new URL(request.url, 'http://dsh.internal')
        const channel = url.searchParams.get('channel') === 'npm' ? 'npm' : 'github'
        const force = url.searchParams.has('refresh')
        try {
          return json(await readPayload(channel, force))
        } catch (error) {
          return json(
            {
              ok: false,
              channel,
              channels: CHANNELS,
              generatedAt: new Date().toISOString(),
              error: error instanceof Error ? error.message : String(error),
              warnings: [],
            },
            502,
          )
        }
      },
    }),
  )
}
