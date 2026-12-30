/**
 * Host control plane for the Skill Hub panel: one Remote service over the
 * same scanner the agent tools use. The wire namespace is the Cordis service
 * key (`skillHub`), so the client calls `skillHub/list` and `skillHub/read`.
 *
 * The Gateway maps RPC args onto the methods' positional parameters by
 * parameter name, so the client must always send every declared key:
 * `list({ cwd })` and `read({ globalSkillPath, cwd })` — `cwd` may be null,
 * in which case only the global roots are scanned.
 *
 * The scanning/parsing logic lives in lib/shared.js; this module adds:
 * - the panel-facing `list()` result, which also reports the agent ids whose
 *   skill directories are registered into the DSH session skill catalog
 *   (derived from the same `catalogRoots` the catalog provider uses) and the
 *   resolved workspace summary,
 * - per-skill `inCatalog` and `winsCatalog` truth from the live DSH skill
 *   registry (what the slash menu can invoke, and which same-name copy is the
 *   effective one), not just this plugin's own registration,
 * - the full (unclamped) `read()` used by the panel's detail drawer, resolved
 *   directly against the roots without a full scan.
 */

import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { readField, readSkillAt, resolveScanRoots, scanAll } from './shared.js'
import { catalogRoots, CATALOG_PROVIDER_NAME } from './skill-catalog.js'

/** Wire namespace and Cordis service key (they must match). */
export const SKILL_HUB_NAMESPACE = 'skillHub'

/** Derive catalog agent ids from the resolved catalog roots. */
function catalogAgentIds(config) {
  return [...new Set(catalogRoots(config).map(root => {
    if (root.source === 'custom') return 'custom'
    return root.source.startsWith('user-') ? root.source.slice('user-'.length) : root.source
  }))]
}

export class SkillHubRemote extends TypertRemoteService {
  /**
   * Deployment config captured at activation. A plain field on purpose: the
   * Gateway invokes methods on a Cordis Service VIEW (a Proxy), and private
   * fields are brand-checked against the real instance, so `this.#x` throws
   * `Cannot read private member` through the view while plain fields forward.
   */
  scanConfig

  /** Registry captured at apply time, where `inject` guarantees visibility. */
  registry

  constructor(ctx, config, registry) {
    super(ctx, SKILL_HUB_NAMESPACE)
    this.scanConfig = config
    this.registry = registry ?? null
  }

  /** Scan the global roots plus the workspace roots of `cwd`. */
  async scan(cwd) {
    const { roots, workspaceRootCount } = await resolveScanRoots(this.scanConfig, cwd)
    const scanned = await scanAll(roots, readField(this.scanConfig.maxDescChars, 400))
    const winners = await this.sessionCatalogWinners(cwd)
    const skills = scanned.skills.map(skill => {
      const row = { ...skill, inCatalog: winners !== null ? winners.has(skill.name) : undefined }
      if (winners !== null) row.winsCatalog = this.rowMatchesWinner(skill, winners.get(skill.name))
      return row
    })
    return {
      ...scanned,
      skills,
      catalogAgents: catalogAgentIds(this.scanConfig),
      workspace: { cwd: typeof cwd === 'string' && cwd !== '' ? cwd : null, rootCount: workspaceRootCount },
    }
  }

  /**
   * The registry's winning summary per skill name for `cwd` — the truth
   * behind "can I /-invoke this name" and "which same-name copy is in
   * effect". Null when the registry is unavailable (the client then hides
   * the badges instead of guessing).
   * @param cwd - working directory the panel was opened for; workspace-
   *   sensitive catalog skills resolve for it.
   * @returns a name → winning summary map, or null when the registry is
   *   missing or failed.
   */
  async sessionCatalogWinners(cwd) {
    try {
      const registry = this.resolveCatalogRegistry()
      if (typeof registry?.list !== 'function') return null
      const options = typeof cwd === 'string' && cwd !== '' ? { cwd } : {}
      const summaries = await registry.list(options)
      if (!Array.isArray(summaries)) return null
      const winners = new Map()
      for (const summary of summaries) if (typeof summary?.name === 'string') winners.set(summary.name, summary)
      return winners
    } catch {
      return null
    }
  }

  /**
   * Whether `skill` is the copy the registry actually serves for its name.
   * `registry.list()` returns one winning summary per name, so the winner is
   * matched back to the scanned row by its file path (directory rows point at
   * `<dir>/SKILL.md`) and, when the summary carries no path, by source label.
   */
  rowMatchesWinner(skill, winner) {
    if (winner === undefined || winner === null) return false
    if (winner.provider !== CATALOG_PROVIDER_NAME) return false
    if (typeof winner.path === 'string' && winner.path !== '') {
      return winner.path === (skill.kind === 'flat' ? skill.path : join(skill.path, 'SKILL.md'))
    }
    const source = skill.agent === 'custom' ? 'custom'
      : typeof skill.agent === 'string' && skill.agent.startsWith('workspace-')
        ? `project-${skill.agent.slice('workspace-'.length)}`
        : `user-${skill.agent}`
    return winner.source === source
  }

  /**
   * The DSH skill registry from the most visible vantage point. The
   * apply-time capture wins: `this.ctx` inside an RPC invocation may be the
   * gateway's accessing context (a cordis trace view), which does not see
   * `skills`.
   * @returns the registry service, or undefined.
   */
  resolveCatalogRegistry() {
    if (typeof this.registry?.list === 'function') return this.registry
    return this.ctx?.skills
  }

  /** List every root's skills plus the catalog registration summary. */
  list(cwd) {
    return this.scan(cwd)
  }

  /** Full (unclamped) body of one skill, resolved directly against the roots. */
  async read(globalSkillPath, cwd) {
    const missing = { ok: false, error: 'skill not found; refresh the list' }
    if (typeof globalSkillPath !== 'string' || globalSkillPath === '') return missing
    const { roots } = await resolveScanRoots(this.scanConfig, cwd)
    const row = await readSkillAt(roots, globalSkillPath, readField(this.scanConfig.maxDescChars, 400))
    if (row === undefined) return missing
    if (row.status === 'broken') return { ok: false, error: `broken symlink${row.target !== undefined ? ` -> ${row.target}` : ''}` }
    const file = row.kind === 'flat' ? row.path : join(row.path, 'SKILL.md')
    try {
      const raw = await readFile(file, 'utf8')
      return { ok: true, skill: row, content: raw }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }
}

/** Mark the Remote methods (the shipped bundle avoids decorator syntax). */
function markRemote(prototype, method, endpoint) {
  const initializers = []
  const context = {
    kind: 'method',
    name: method,
    static: false,
    private: false,
    addInitializer(initializer) {
      initializers.push(initializer)
    },
    access: {
      has: target => method in target,
      get: target => target[method],
    },
  }
  Remote(endpoint)(prototype[method], context)
  const receiver = Object.create(prototype)
  for (const initialize of initializers) initialize.call(receiver)
}

markRemote(SkillHubRemote.prototype, 'list', 'list')
markRemote(SkillHubRemote.prototype, 'read', 'read')

/**
 * Install the Remote service; a host without the gateway stays loadable.
 * @param registry - the skills registry captured at apply time, where `inject`
 *   guarantees visibility; optional, falls back to `ctx.skills`.
 */
export function installSkillHubRemote(ctx, config, registry) {
  try {
    new SkillHubRemote(ctx, config, registry)
  } catch (error) {
    try {
      ctx.logger?.warn?.(`skill-hub: remote service unavailable: ${String(error)}`)
    } catch {}
  }
}
