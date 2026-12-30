/**
 * Skill catalog provider for dsh-agent-skill-hub.
 *
 * Registers the configured agents' global skill directories — and, when
 * `catalogWorkspace` is enabled, the current workspace's project-level skill
 * directories — into the DSH session skill registry (`ctx.skills`), so their
 * skills become first-class: `/name` renders as a chip in the composer, the
 * slash menu lists them and the `skill` tool can load their bodies.
 *
 * The provider contract mirrors the shipped filesystem provider's candidate
 * shape: `name` + `list(options)` +
 * `get(candidate, options)`, scanning with plain `node:fs` so no filesystem
 * service dependency is needed at the root layer. The registry passes the
 * calling session's working directory as `options.cwd`, which drives the
 * dynamic workspace roots (resolved per lookup).
 * Candidates that would fail the registry's validation (invalid name, empty
 * description) are filtered out during the scan rather than emitted.
 * @module lib/skill-catalog
 */

import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { dirSwitches, expandTilde, parseSkillMeta, readField, AGENT_ROOTS, resolveWorkspaceRoots, dedupeRoots, rootSwitchKey } from './shared.js'

/** Registry-facing provider name; must equal every candidate's `provider`. */
export const CATALOG_PROVIDER_NAME = 'skill-hub'

/**
 * Resolve the configured static catalog roots to concrete directories.
 * Directories switched off through config `dirs` never register, so a
 * disabled directory disappears from the catalog together with the scan.
 * @param config - plugin config (catalogAgents / catalogDirs / catalogRank).
 * @returns root descriptors with registry source labels and ranks.
 */
export function catalogRoots(config) {
  const rank = readField(config.catalogRank, 360)
  const wanted = new Set((readField(config.catalogAgents, []) ?? []).map(id => String(id).toLowerCase()))
  const switches = dirSwitches(config)
  const roots = []
  const seen = new Set()
  for (const agent of AGENT_ROOTS) {
    if (!wanted.has(agent.id.toLowerCase())) continue
    for (const dir of agent.dirs) {
      const path = expandTilde(dir)
      if (switches.get(rootSwitchKey(path)) === false) continue
      if (seen.has(path)) continue
      seen.add(path)
      roots.push({ path, source: `user-${agent.id}`, rank })
    }
  }
  for (const dir of readField(config.catalogDirs, []) ?? []) {
    const path = expandTilde(String(dir))
    if (switches.get(rootSwitchKey(path)) === false) continue
    if (path === '' || seen.has(path)) continue
    seen.add(path)
    roots.push({ path, source: 'custom', rank })
  }
  return roots
}

/**
 * Resolve the workspace catalog roots for one lookup's working directory.
 * @param config - plugin config (catalogWorkspace / workspaceRoot /
 *   workspaceDirs / catalogRank).
 * @returns root descriptors with `project-<id>` source labels, or [] when
 *   the workspace registration is disabled or `cwd` is unknown.
 */
export function workspaceCatalogRoots(config, cwd) {
  if (readField(config.catalogWorkspace, false) !== true) return []
  const rank = readField(config.catalogRank, 360)
  return resolveWorkspaceRoots(cwd, config).then(roots => roots.map(root => ({
    path: root.path,
    source: root.agent.replace(/^workspace-/, 'project-'),
    rank,
  })))
}

/**
 * Parse one skill entry for the catalog.
 * @param root - root descriptor providing source/rank for the candidate.
 * @param locator - file locator (SKILL.md path + containing directory).
 * @param withContent - when true the raw SKILL.md body rides on `content`
 *   (the registry's `get()` contract); `list()` candidates omit it.
 * @returns a registry candidate, or undefined when the file is unreadable or
 *   fails strict validation.
 */
async function loadCatalogSkill(root, locator, withContent) {
  let raw
  try {
    raw = await readFile(locator.path, 'utf8')
  } catch {
    return undefined
  }
  const meta = parseSkillMeta(raw)
  if (meta === undefined) return undefined
  const candidate = {
    name: meta.name,
    description: meta.description,
    ...meta.whenToUse !== undefined ? { whenToUse: meta.whenToUse } : {},
    invocation: meta.invocation,
    source: root.source,
    provider: CATALOG_PROVIDER_NAME,
    rank: root.rank,
    locator,
    resourceBase: { kind: 'directory', path: locator.directory },
    path: locator.path,
  }
  if (withContent) candidate.content = raw
  return candidate
}

/**
 * Scan one catalog root. A root holds either a skill bundle
 * (`<name>/SKILL.md`) or a flat `<name>.md`, directly inside the root — the
 * same shapes the shipped filesystem provider accepts. Symlinks are followed
 * (a broken link is skipped); a missing root is a silent no-op.
 * @returns candidates sorted by name.
 */
async function scanCatalogRoot(root) {
  const candidates = []
  let entries
  try {
    entries = await readdir(root.path, { withFileTypes: true })
  } catch {
    return candidates
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const entryPath = join(root.path, entry.name)
    let shape
    try {
      shape = await stat(entryPath)
    } catch {
      continue
    }
    let locator = null
    if (shape.isDirectory()) {
      locator = { path: join(entryPath, 'SKILL.md'), directory: entryPath }
    } else if (shape.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      locator = { path: entryPath, directory: root.path }
    }
    if (locator === null) continue
    const candidate = await loadCatalogSkill(root, locator, false)
    if (candidate !== undefined) candidates.push(candidate)
  }
  candidates.sort((left, right) => left.name.localeCompare(right.name))
  return candidates
}

/** Provider instance registered into `ctx.skills`. */
export class SkillHubCatalogProvider {
  name = CATALOG_PROVIDER_NAME

  /**
   * @param roots - resolved static root descriptors from `catalogRoots`.
   * @param config - full plugin config, kept for the dynamic workspace roots.
   */
  constructor(roots, config = {}) {
    this.roots = roots
    this.config = config
  }

  /**
   * List every configured root's skills — static global roots plus, when
   * `catalogWorkspace` is on and `options.cwd` carries a working directory,
   * the workspace roots resolved for that directory (per lookup, so the
   * catalog follows the session's workspace without a restart).
   * @param options - lookup options carrying cancellation and `cwd`.
   * @returns candidates (array), or an incomplete observation when a root failed.
   */
  async list(options = {}) {
    options.signal?.throwIfAborted?.()
    // Constructor roots stay (direct instantiation), and the config-driven
    // roots are recomputed per lookup so settings writes apply live.
    const roots = [...this.roots, ...catalogRoots(this.config)]
    if (readField(this.config.catalogWorkspace, false) === true && typeof options?.cwd === 'string') {
      options.signal?.throwIfAborted?.()
      roots.push(...await workspaceCatalogRoots(this.config, options.cwd))
    }
    const candidates = []
    let complete = true
    for (const root of dedupeRoots(roots)) {
      options.signal?.throwIfAborted?.()
      try {
        candidates.push(...await scanCatalogRoot(root))
      } catch (error) {
        complete = false
        try {
          this.lastError = `root ${root.path} skipped: ${String(error?.message ?? error)}`
        } catch {}
      }
    }
    candidates.sort((left, right) => left.name.localeCompare(right.name) || left.source.localeCompare(right.source))
    return complete ? candidates : { candidates, complete: false }
  }

  /**
   * Re-read one skill body so edits are visible without a restart.
   * Registry `get()` contract: the skill with its full `content` attached.
   * @param candidate - a candidate this provider returned.
   * @param options - lookup options carrying cancellation.
   * @returns the current skill, or undefined when it no longer loads.
   */
  async get(candidate, options = {}) {
    options.signal?.throwIfAborted?.()
    const root = { source: candidate.source, rank: candidate.rank }
    return await loadCatalogSkill(root, candidate.locator, true)
  }
}

/**
 * Register the catalog provider. Best effort: a host without the skill
 * registry (or with the name already taken) only logs a warning; the agent
 * tools and the panel keep working.
 * @param ctx - host context.
 * @param config - plugin config.
 * @returns the number of registered static roots (0 when disabled or failed).
 */
export function installSkillCatalog(ctx, config) {
  const roots = catalogRoots(config)
  // Register unconditionally (an empty provider lists nothing): a later
  // settings write can add roots, and they apply without a restart.
  const warn = message => {
    try {
      ctx.logger?.warn?.(`skill-hub: ${message}`)
    } catch {}
  }
  let register
  try {
    register = ctx.skills?.registerProvider
  } catch {
    warn('skill registry unavailable; catalog disabled')
    return 0
  }
  if (typeof register !== 'function') {
    warn('skill registry unavailable; catalog disabled')
    return 0
  }
  try {
    ctx.skills.registerProvider(control => {
      // No constructor roots: the provider recomputes from config per lookup,
      // so settings writes (adds, toggles, removals) apply live.
      const provider = new SkillHubCatalogProvider([], config)
      control.signal.addEventListener('abort', () => {
        try {
          ctx.logger?.info?.('skill-hub: catalog provider released')
        } catch {}
      }, { once: true })
      return provider
    })
    return roots.length
  } catch (error) {
    warn(`catalog registration failed: ${String(error?.message ?? error)}`)
    return 0
  }
}
