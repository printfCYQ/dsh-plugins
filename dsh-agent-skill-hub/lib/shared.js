/**
 * Shared scanning core for dsh-agent-skill-hub: the agent root table, the
 * workspace root resolution, the flat-frontmatter parser and the read-only
 * root scanner. Used by the agent tools, the panel Remote service and the
 * skill catalog provider, so all of them see the same roots and the same
 * parsing rules.
 * @module lib/shared
 */

import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { realpathSync } from 'node:fs'
import { lstat, readFile, readdir, readlink, stat } from 'node:fs/promises'

/** Well-known per-agent global skill roots (SkillHub-style superset). */
export const AGENT_ROOTS = [
  { id: 'universal', label: 'Universal (~/.agents/skills)', dirs: ['~/.agents/skills'] },
  { id: 'dsh', label: 'DeepSeek Harness (~/.dsh/skills)', dirs: ['~/.dsh/skills'] },
  { id: 'claude', label: 'Claude Code', dirs: ['~/.claude/skills'] },
  { id: 'codex', label: 'OpenAI Codex', dirs: ['~/.codex/skills'] },
  { id: 'cursor', label: 'Cursor', dirs: ['~/.cursor/skills', '~/.cursor/skills-cursor'] },
  { id: 'antigravity', label: 'Antigravity', dirs: ['~/.gemini/antigravity/skills'] },
  { id: 'gemini', label: 'Gemini CLI', dirs: ['~/.gemini/skills'] },
  { id: 'windsurf', label: 'Windsurf', dirs: ['~/.codeium/windsurf/skills'] },
  { id: 'copilot', label: 'GitHub Copilot', dirs: ['~/.copilot/skills'] },
  { id: 'cline', label: 'Cline', dirs: ['~/.cline/skills'] },
  { id: 'roo', label: 'Roo Code', dirs: ['~/.roo/skills'] },
  { id: 'continue', label: 'Continue', dirs: ['~/.continue/skills'] },
  { id: 'opencode', label: 'OpenCode', dirs: ['~/.config/opencode/skills', '~/.opencode/skills'] },
  { id: 'trae', label: 'Trae', dirs: ['~/.trae/skills'] },
  { id: 'kiro', label: 'Kiro', dirs: ['~/.kiro/skills'] },
  { id: 'qoder', label: 'Qoder', dirs: ['~/.qoder/skills'] },
  { id: 'droid', label: 'Factory Droid', dirs: ['~/.factory/skills'] },
  { id: 'amp', label: 'Amp', dirs: ['~/.amp/skills'] },
  { id: 'openclaw', label: 'OpenClaw', dirs: ['~/.openclaw/skills'] },
  { id: 'magent', label: 'MAgent', dirs: ['~/.magent/skills'] },
]

/**
 * Project-relative workspace skill segments. Each is resolved under the
 * calling session's working directory (optionally walking up to the project
 * root) and scanned like any global root, with `workspace-<id>` agent ids.
 */
export const WORKSPACE_SEGMENTS = [
  { id: 'agents', segment: '.agents/skills', label: 'Workspace .agents/skills' },
  { id: 'dsh', segment: '.dsh/skills', label: 'Workspace .dsh/skills' },
]

/** Skill name grammar enforced by the DSH skill registry. */
export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u

/**
 * Read one config field that may be a live volatile reference (`.get()`, the
 * schemastery `.volatile()` shape) or a plain value, falling back when unset.
 * Every per-call config read goes through this, so a settings write takes
 * effect immediately without a plugin restart.
 */
export function readField(field, fallback) {
  if (field !== null && typeof field === 'object' && typeof field.get === 'function') {
    const value = field.get()
    return value === undefined ? fallback : value
  }
  return field === undefined ? fallback : field
}

/** Clamp `text` to `maxChars` characters with an ellipsis marker. */
export function clamp(text, maxChars) {
  return text.length > maxChars ? text.slice(0, Math.max(1, maxChars - 1)) + '…' : text
}

/** Expand a leading `~` or `~/` to the user home. */
export function expandTilde(path) {
  if (path === '~') return homedir()
  if (path.startsWith('~/')) return join(homedir(), path.slice(2))
  if (/^%userprofile%([\\/].*)?$/i.test(path)) return join(homedir(), path.slice('%USERPROFILE%'.length))
  return path
}

/** Whether one config/side path comparison folds case (Windows filesystems do). */
function foldsCase(platform) {
  return platform === 'win32'
}

/** Whether a scanned row came from a workspace root (agent id prefix). */
export function isWorkspaceRow(row) {
  return typeof row?.agent === 'string' && row.agent.startsWith('workspace-')
}

/** `stat`-based existence probe (`.git` may be a file in git worktrees). */
async function pathExists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

/**
 * Find the project root for one workspace segment, walking up from `cwd`.
 * Stop at the nearest directory containing `.git` (checked first) or the
 * segment itself; the home directory is never a project root (its `.dsh/skills`
 * and `.agents/skills` are the global agent roots, so treating home as a
 * project root would duplicate them as "workspace" groups); without any hit
 * the walk falls back to `cwd` (so the joined segment path is still formed and
 * scans as an absent root).
 */
export async function findProjectRoot(cwd, segment, home = homedir()) {
  const start = resolve(cwd)
  let current = resolve(start)
  for (;;) {
    if (current !== home) {
      if (await pathExists(join(current, '.git'))) return current
      if (await pathExists(join(current, segment))) return current
    }
    if (current === home || dirname(current) === current) return start
    current = dirname(current)
  }
}

/** Derive a safe agent id suffix for a custom workspace segment. */
export function workspaceSegmentId(segment) {
  const id = segment.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase()
  return id === '' ? 'dir' : id
}

/**
 * Resolve the workspace skill roots for one working directory.
 * @param cwd - the session's working directory; anything else yields [].
 * @param config - plugin config (workspaceScan / workspaceRoot / workspaceDirs).
 * @returns root descriptors shaped like `buildRoots` rows, deduplicated.
 */
export async function resolveWorkspaceRoots(cwd, config = {}) {
  if (readField(config.workspaceScan, true) === false) return []
  if (typeof cwd !== 'string' || cwd.trim() === '') return []
  const walkUp = (readField(config.workspaceRoot, 'walk-up') ?? 'walk-up') !== 'cwd'
  const configuredSegments = readField(config.workspaceDirs, [])
  const segments = Array.isArray(configuredSegments) && configuredSegments.length > 0
    ? configuredSegments
    : WORKSPACE_SEGMENTS.map(entry => entry.segment)
  const roots = []
  const seen = new Set()
  for (const segment of segments) {
    const seg = typeof segment === 'string' ? segment.trim().replace(/^\.\//, '') : ''
    if (seg === '' || seg.startsWith('/') || seg.includes('..')) continue
    let projectRoot
    try {
      projectRoot = walkUp ? await findProjectRoot(cwd, seg) : resolve(cwd)
    } catch {
      continue
    }
    const path = join(projectRoot, seg)
    if (seen.has(path)) continue
    seen.add(path)
    const known = WORKSPACE_SEGMENTS.find(entry => entry.segment === seg)
    const id = known !== undefined ? known.id : workspaceSegmentId(seg)
    roots.push({
      agent: `workspace-${id}`,
      agentLabel: known !== undefined ? known.label : `Workspace ${seg}`,
      path,
    })
  }
  return roots
}

/**
 * Split a leading YAML frontmatter block off `raw`.
 * @returns the header lines without the `---` fences, or undefined when absent.
 */
export function splitFrontmatter(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('---')) return undefined
  const lines = raw.split(/\r?\n/)
  if (lines[0] !== '---') return undefined
  for (let index = 1; index < lines.length; index += 1) {
    const trimmed = lines[index].trim()
    if (trimmed === '---' || trimmed === '...') return { header: lines.slice(1, index) }
  }
  return undefined
}

/** Strip one layer of matching quotes. */
function unquote(value) {
  const trimmed = value.trim()
  if (trimmed.length >= 2
    && ((trimmed.startsWith('"') && trimmed.endsWith('"'))
      || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/**
 * Parse the flat subset of YAML that SKILL.md frontmatter uses: scalar `key: value`
 * pairs plus `>`/`|` block scalars. Nested maps and sequences are skipped; a value's
 * inner colons survive. Returns strings only.
 */
export function parseSimpleYaml(header) {
  const data = {}
  let blockKey = null
  let blockMode = null
  let blockLines = []
  const finishBlock = () => {
    if (blockKey === null) return
    let minIndent = Number.POSITIVE_INFINITY
    for (const line of blockLines) {
      if (line.trim() === '') continue
      minIndent = Math.min(minIndent, line.length - line.trimStart().length)
    }
    if (!Number.isFinite(minIndent)) minIndent = 0
    const stripped = blockLines.map(line => (line.length >= minIndent ? line.slice(minIndent) : line.trimStart()))
    const joined = blockMode.startsWith('>')
      ? stripped.map(line => line.trim()).filter(line => line !== '').join(' ')
      : stripped.join('\n')
    data[blockKey] = joined.replace(/\s+$/, '')
    blockKey = null
    blockMode = null
    blockLines = []
  }
  for (const line of header) {
    if (blockKey !== null) {
      if (line.trim() === '' || /^\s/.test(line)) {
        blockLines.push(line)
        continue
      }
      finishBlock()
    }
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    if (/^\s/.test(line)) continue
    const match = /^([A-Za-z0-9_-]+)\s*:(.*)$/.exec(line.trim())
    if (match === null) continue
    const key = match[1]
    const value = match[2].trim()
    if (value === '>' || value === '>-' || value === '|' || value === '|-' || value === '>+' || value === '|+') {
      blockKey = key
      blockMode = value
    } else {
      data[key] = unquote(value)
    }
  }
  finishBlock()
  return data
}

/**
 * Parse a SKILL.md strictly, for catalog registration. The registry rejects
 * candidates with an invalid `name` or an empty `description`, so anything
 * that would fail validation is filtered out here instead.
 * @returns {undefined|{name, description, whenToUse?, invocation}} parsed fields.
 */
export function parseSkillMeta(raw) {
  const frontmatter = parseSimpleYaml(splitFrontmatter(raw)?.header ?? [])
  const name = typeof frontmatter.name === 'string' ? frontmatter.name : ''
  const description = typeof frontmatter.description === 'string' ? frontmatter.description : ''
  if (!SKILL_NAME_PATTERN.test(name) || description === '') return undefined
  const whenToUseRaw = frontmatter['when-to-use'] ?? frontmatter.whenToUse
  const whenToUse = typeof whenToUseRaw === 'string' && whenToUseRaw !== ''
    ? whenToUseRaw
    : undefined
  const disableModel = frontmatter['disable-model-invocation']
  const userInvocableRaw = frontmatter['user-invocable']
  return {
    name,
    description,
    ...(whenToUse !== undefined ? { whenToUse } : {}),
    invocation: {
      modelInvocable: !(disableModel === true || disableModel === 'true'),
      userInvocable: !(userInvocableRaw === false || userInvocableRaw === 'false'),
    },
  }
}

/** One scanned skill row, shaped for the tool output schema. */
function skillRow(name, agent, agentLabel, path, kind, status, description, target, license) {
  // The DSH skill registry only accepts this name shape; anything else stays
  // visible in the panel but can never be quoted, /-invoked, or catalogued.
  const row = { name, agent, agentLabel, path, kind, status, description, nameValid: SKILL_NAME_PATTERN.test(name) }
  if (target !== undefined) row.target = target
  if (license !== undefined) row.license = license
  return row
}

/**
 * Scan one root entry into a skill row.
 * @returns the row, or undefined when the entry is not a skill (or unreadable).
 */
async function scanEntry(agent, agentLabel, rootPath, entry, maxDescChars) {
  const entryPath = join(rootPath, entry.name)
  let linkInfo
  try {
    linkInfo = await lstat(entryPath)
  } catch {
    return undefined
  }
  let status = 'entity'
  let target
  if (linkInfo.isSymbolicLink()) {
    let raw
    try {
      raw = await readlink(entryPath)
    } catch {
      return undefined
    }
    const resolved = isAbsolute(raw) ? raw : join(rootPath, raw)
    target = resolved
    try {
      await stat(resolved)
      status = 'symlink'
    } catch {
      status = 'broken'
    }
  }
  if (status === 'broken') {
    return skillRow(entry.name, agent, agentLabel, entryPath, 'unknown', status, '', target)
  }
  const shapeInfo = status === 'symlink' ? await stat(entryPath) : linkInfo
  let kind
  let skillFile
  if (shapeInfo.isDirectory()) {
    kind = 'directory'
    skillFile = join(entryPath, 'SKILL.md')
  } else if (shapeInfo.isFile() && entry.name.toLowerCase().endsWith('.md')) {
    kind = 'flat'
    skillFile = entryPath
  } else {
    return undefined
  }
  let raw
  try {
    raw = await readFile(skillFile, 'utf8')
  } catch {
    return undefined
  }
  const frontmatter = parseSimpleYaml(splitFrontmatter(raw)?.header ?? [])
  const fallbackName = kind === 'flat' ? entry.name.replace(/\.md$/i, '') : entry.name
  const name = typeof frontmatter.name === 'string' && frontmatter.name !== '' ? frontmatter.name : fallbackName
  const description = clamp(typeof frontmatter.description === 'string' ? frontmatter.description : '', maxDescChars)
  const license = typeof frontmatter.license === 'string' && frontmatter.license !== '' ? frontmatter.license : undefined
  return skillRow(name, agent, agentLabel, entryPath, kind, status, description, target, license)
}

/** Scan one root directory; a missing root is reported as absent, not an error. */
async function scanRoot(agent, agentLabel, rootPath, maxDescChars) {
  const result = { exists: false, skills: [] }
  let entries
  try {
    entries = await readdir(rootPath, { withFileTypes: true })
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code !== 'ENOENT') result.error = String(error.message ?? error)
    return result
  }
  result.exists = true
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const row = await scanEntry(agent, agentLabel, rootPath, entry, maxDescChars)
    if (row !== undefined) result.skills.push(row)
  }
  return result
}

/**
 * Resolve one skill row for an exact entry path, without scanning every root.
 * Used by `read_skill` and the panel's read: the path came from a listing, so
 * validating it against the known roots and scanning the single entry gives
 * the same row as a full scan at a fraction of the cost.
 * @param roots - root descriptors as returned by `resolveScanRoots`/`buildRoots`.
 * @param skillPath - absolute entry path reported by a listing.
 * @param maxDescChars - description clamp, same as the scanner.
 * @returns the row, or undefined when the path is outside every root, hidden,
 *   missing, or not a skill.
 */
export async function readSkillAt(roots, skillPath, maxDescChars, platform = process.platform) {
  const target = resolve(String(skillPath))
  const fold = (value) => foldsCase(platform) ? value.toLowerCase() : value
  for (const root of roots) {
    const rootPath = resolve(root.path)
    const inside = fold(target) === fold(rootPath) || fold(target).startsWith(fold(rootPath) + sep)
    if (!inside) continue
    const entryName = basename(target)
    if (entryName === '' || entryName.startsWith('.')) return undefined // hidden entries never scan
    return await scanEntry(root.agent, root.agentLabel, rootPath, { name: entryName }, maxDescChars)
  }
  return undefined
}

/**
 * Per-directory switches from config `dirs`: one entry per directory — an
 * absolute or `~`-prefixed `path`, an enable switch, and an optional display
 * label. An entry whose path resolves to a built-in agent root toggles that
 * root and wins over `disabledAgents`; any other path adds a custom root.
 */
export function dirSwitches(config, platform = process.platform) {
  const switches = new Map()
  for (const entry of readField(config.dirs, []) ?? []) {
    if (entry === null || typeof entry !== 'object') continue
    if (typeof entry.path !== 'string' || entry.path.trim() === '') continue
    switches.set(rootSwitchKey(entry.path, platform), entry.enabled !== false)
  }
  return switches
}

/** Absolute normalized match key for one configured directory path. */
export function rootSwitchKey(path, platform = process.platform) {
  const key = resolve(expandTilde(String(path).trim()))
  return foldsCase(platform) ? key.toLowerCase() : key
}

/** Display labels for custom dirs entries, keyed like `rootSwitchKey`. */
function customDirLabels(config, platform = process.platform) {
  const labels = new Map()
  for (const entry of readField(config.dirs, []) ?? []) {
    if (entry === null || typeof entry !== 'object') continue
    if (typeof entry.path !== 'string' || entry.path.trim() === '') continue
    if (typeof entry.label === 'string' && entry.label.trim() !== '') {
      labels.set(rootSwitchKey(entry.path, platform), entry.label.trim())
    }
  }
  return labels
}

/**
 * Build the deduplicated root list from the built-in table plus the `dirs`
 * entries. A directory is scanned when its switch says so: an entry toggles
 * its directory (built-in or custom) directly, and a built-in without an
 * entry follows its agent's `disabledAgents` state.
 */
export function buildRoots(config, platform = process.platform) {
  const disabled = new Set((readField(config.disabledAgents, []) ?? []).map(id => String(id).toLowerCase()))
  const switches = dirSwitches(config, platform)
  const labels = customDirLabels(config, platform)
  const roots = []
  const seen = new Set()
  const builtinKeys = new Set()
  for (const agent of AGENT_ROOTS) {
    for (const dir of agent.dirs) {
      const path = expandTilde(dir)
      const key = rootSwitchKey(path, platform)
      builtinKeys.add(key)
      const enabled = switches.has(key) ? switches.get(key) === true : !disabled.has(agent.id.toLowerCase())
      if (!enabled) continue
      if (seen.has(key)) continue
      seen.add(key)
      roots.push({ agent: agent.id, agentLabel: agent.label, path })
    }
  }
  let customIndex = 0
  for (const entry of readField(config.dirs, []) ?? []) {
    if (entry === null || typeof entry !== 'object') continue
    if (typeof entry.path !== 'string' || entry.path.trim() === '') continue
    if (entry.enabled === false) continue
    const path = expandTilde(entry.path.trim())
    const key = rootSwitchKey(path, platform)
    if (builtinKeys.has(key)) continue // the entry only toggles the built-in
    if (seen.has(key)) continue
    seen.add(key)
    customIndex += 1
    roots.push({ agent: 'custom', agentLabel: labels.get(key) ?? `Custom ${customIndex}`, path })
  }
  return roots
}

/** Scan every root; skill rows sort by agent, then name. */
export async function scanAll(roots, maxDescChars) {
  const skills = []
  const rootStats = []
  for (const root of roots) {
    const scanned = await scanRoot(root.agent, root.agentLabel, root.path, maxDescChars)
    rootStats.push({ agent: root.agent, agentLabel: root.agentLabel, path: root.path, exists: scanned.exists, count: scanned.skills.length })
    skills.push(...scanned.skills)
  }
  skills.sort((left, right) => left.agent.localeCompare(right.agent) || left.name.localeCompare(right.name))
  return { skills, rootStats }
}

/**
 * Resolve every root to scan for one tool call / panel load: the global
 * agent roots plus, when a working directory is known, the workspace roots.
 * The merged list is deduplicated by real path (first root wins, so a
 * workspace root that resolves to an already-listed global directory is
 * dropped).
 * @returns {Promise<{roots, cwd}>} combined root descriptors.
 */
export async function resolveScanRoots(config, cwd) {
  const roots = buildRoots(config)
  const workspaceRoots = await resolveWorkspaceRoots(cwd, config)
  const merged = dedupeRoots([...roots, ...workspaceRoots])
  const kept = new Set(merged)
  const workspaceRootCount = workspaceRoots.filter(root => kept.has(root)).length
  return { roots: merged, workspaceRootCount }
}

/** Canonical identity of one root path: tilde-expanded, absolute, realpath. */
export function rootPathKey(path) {
  const abs = resolve(expandTilde(String(path)))
  try {
    return realpathSync(abs)
  } catch {
    return abs
  }
}

/** Drop later roots whose canonical path equals an earlier one. */
export function dedupeRoots(roots) {
  const seen = new Set()
  const out = []
  for (const root of roots) {
    const key = rootPathKey(root.path)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(root)
  }
  return out
}

/**
 * Effective per-directory state for the settings UI: every distinct built-in
 * root with its switch state — `enabled` is the switch when a `dirs` entry
 * covers the path, otherwise the agent's `disabledAgents` default; `switched`
 * says whether an entry exists for it.
 */
export function builtinRootState(config, platform = process.platform) {
  const disabled = new Set((readField(config.disabledAgents, []) ?? []).map(id => String(id).toLowerCase()))
  const switches = dirSwitches(config, platform)
  const rows = []
  const seen = new Set()
  for (const agent of AGENT_ROOTS) {
    for (const dir of agent.dirs) {
      const path = expandTilde(dir)
      const key = rootSwitchKey(path, platform)
      if (seen.has(key)) continue
      seen.add(key)
      const switched = switches.has(key)
      rows.push({
        id: agent.id,
        label: agent.label,
        path,
        enabled: switched ? switches.get(key) === true : !disabled.has(agent.id.toLowerCase()),
        switched,
      })
    }
  }
  return rows
}
