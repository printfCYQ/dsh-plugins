/**
 * dsh-agent-skill-hub — read-only aggregation of the coding agents' global skill
 * directories plus the current workspace's project-level skill directories.
 *
 * Registers two model-facing tools on `ctx.tools`:
 * - `list_skills` — scans the well-known per-agent global roots (SkillHub-style
 *   superset) and, when the calling session has a working directory, the
 *   project-level skill directories under it (`<project>/.agents/skills`,
 *   `<project>/.dsh/skills`, walking up to the
 *   nearest `.git`), reporting every skill's name, description, source agent,
 *   path, directory/flat shape and entity/symlink/broken status, with optional
 *   agent and keyword filters.
 * - `read_skill` — loads one skill's SKILL.md content, bounded by `maxReadChars`.
 *
 * Additionally mounts a skill catalog provider (lib/skill-catalog.js) that
 * registers the configured agents' global skill directories — and optionally
 * the workspace directories (`catalogWorkspace`) — into the DSH session skill
 * registry, making their skills first-class: `/name` renders as a chip in the
 * composer, the slash menu lists them and the `skill` tool can load their bodies.
 *
 * Scanning happens per call; nothing is written and nothing is watched. Every
 * root is read-only.
 * @module dsh-agent-skill-hub
 */

import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import z from '@deepseek-ai/schemastery'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { installSkillHubRemote } from './lib/remote.js'
import { installSkillCatalog } from './lib/skill-catalog.js'
import { builtinRootState, readField, readSkillAt, resolveScanRoots, scanAll } from './lib/shared.js'

export const name = 'skill-hub'

/** Settings namespace: this bundle's patch mounts the entry with this id. */
const SETTINGS_NS = 'dsh-agent-skill-hub'

/**
 * `tools` powers the agent tools; `skills` is the registry the catalog
 * provider joins; `workingDirectory` supplies the session's cwd for the
 * workspace scan (a shipped core service, so safe to require).
 */
export const inject = ['tools', 'skills', 'workingDirectory']

/** Plugin configuration; every field has a default, so `config: {}` validates. */
export const Config = z.object({
  /** Per-directory switches: one entry per directory — a `~`-allowed `path`,
    * an enable switch, and an optional display label. An entry whose path
    * matches a built-in agent root toggles that root (winning over
    * `disabledAgents`); any other path adds a custom root. */
  dirs: z.array(z.object({
    path: z.string().default(''),
    enabled: z.boolean().default(true),
    label: z.string().default(''),
  })).default([]).volatile(),
  /** Agent ids to skip, e.g. ['magent', 'qoder']. Entries in `dirs` win. */
  disabledAgents: z.array(z.string()).default([]).volatile(),
  /** Longest listed description in characters. */
  maxDescChars: z.number().step(1).min(80).max(4000).default(400).volatile(),
  /** Longest returned SKILL.md content in characters. */
  maxReadChars: z.number().step(1).min(2000).max(400000).default(60000).volatile(),
  /** Scan the session's workspace for project-level skill directories. */
  workspaceScan: z.boolean().default(true).volatile(),
  /** How to place workspace roots: walk up to the nearest `.git`, or use the cwd as-is. */
  workspaceRoot: z.union(['cwd', 'walk-up']).default('walk-up').volatile(),
  /** Project-relative skill directory segments scanned under the workspace root. */
  workspaceDirs: z.array(z.string()).default(['.agents/skills', '.dsh/skills']).volatile(),
  /** Agent ids whose global skill dirs enter the DSH session skill catalog
    * (blue chips, slash menu, `skill` tool). Empty list disables the global part. */
  catalogAgents: z.array(z.string()).default(['claude']).volatile(),
  /** Also register the workspace skill directories into the session catalog
    * (they follow each session's cwd). Off by default: the shipped filesystem
    * provider already registers `<project>/.dsh/skills` and
    * `<project>/.agents/skills`. */
  catalogWorkspace: z.boolean().default(false).volatile(),
  /** Extra absolute directories (`~` allowed) registered into the catalog. */
  catalogDirs: z.array(z.string()).default([]).volatile(),
  /** Catalog rank; lower wins name collisions. The shipped filesystem
    * provider's custom roots rank 300. */
  catalogRank: z.number().step(1).min(1).max(1000).default(360).volatile(),
})

/** Resolve the calling session's working directory from the exec context. */
async function resolveToolCwd(workingDirectory, exec) {
  try {
    const session = exec?.agent?.session
    if (session === undefined || workingDirectory === undefined) return undefined
    const cwd = await workingDirectory.get(session)
    return typeof cwd === 'string' && cwd !== '' ? cwd : undefined
  } catch {
    return undefined
  }
}

/** Register the read-only tools, the panel Remote service and the catalog provider. */
export async function apply(ctx, config) {
  // The panel's control plane (best effort: a host without the gateway still
  // loads the agent tools below).
  // The registry is injected (see `inject`), so it resolves here at apply
  // time. Capture the live reference for the Remote service: through the RPC
  // gateway the service view's `this.ctx` resolves against the *accessing*
  // context, which cannot see `skills` — the panel's "已入目录" badges died
  // exactly there. An apply-time capture rides the same visibility the rest
  // of this plugin already relies on.
  const skillsRegistry = ctx.skills
  installSkillHubRemote(ctx, config, skillsRegistry)

  // Make the configured agents' (and optionally workspace) skills first-class
  // in the session catalog (best effort: registration failures only disable it).
  const catalogRootCount = installSkillCatalog(ctx, config)
  if (catalogRootCount > 0) {
    try {
      ctx.logger?.info?.(`skill-hub: ${catalogRootCount} catalog root(s) registered into the skill registry`)
    } catch {}
  }

  const workingDirectory = ctx.workingDirectory

  ctx.tools.register(defineTool({
    name: 'list_skills',
    host: 'independent',
    description:
      'List the skills of the coding agents installed on this machine AND the current workspace: the global '
      + 'per-agent skill roots (universal ~/.agents/skills, Claude Code, Codex, Cursor, Gemini, '
      + 'Windsurf, Copilot and more) plus the project-level skill directories under the calling session\'s working '
      + 'directory (<project>/.agents/skills, <project>/.dsh/skills, walking up to the '
      + 'nearest .git; reported as workspace-* agents). Returns each skill\'s name, description, source agent, path, '
      + 'directory/flat shape, entity/symlink/broken status and a nameValid flag (the registry name rule). '
      + 'Read-only; pass agent to filter one agent '
      + '(\'workspace\' matches every workspace source), query for a case-insensitive keyword over name, '
      + 'description and agent label, or both. Follow up with read_skill for the full SKILL.md.',
    parameters: {
      agent: { type: 'string', description: 'Only this agent id, e.g. claude, codex, cursor, universal, custom, workspace-agents — or \'workspace\' for all workspace sources.' },
      query: { type: 'string', description: 'Case-insensitive substring filter over name, description and agent label.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          total: { type: 'integer', required: true },
          cwd: { type: 'string' },
          skills: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: { type: 'string', required: true },
                agent: { type: 'string', required: true },
                agentLabel: { type: 'string', required: true },
                path: { type: 'string', required: true },
                kind: { type: 'string', required: true, enum: ['directory', 'flat', 'unknown'] },
                status: { type: 'string', required: true, enum: ['entity', 'symlink', 'broken'] },
                target: { type: 'string' },
                description: { type: 'string', required: true },
                license: { type: 'string' },
                nameValid: { type: 'boolean', required: true },
              },
            },
          },
          roots: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                agent: { type: 'string', required: true },
                agentLabel: { type: 'string', required: true },
                path: { type: 'string', required: true },
                exists: { type: 'boolean', required: true },
                count: { type: 'integer', required: true },
              },
            },
          },
        },
      },
      render(_args, value) {
        const isWorkspace = row => typeof row.agent === 'string' && row.agent.startsWith('workspace-')
        const ordered = [...value.skills].sort((left, right) => (isWorkspace(right) - isWorkspace(left))
          || left.agent.localeCompare(right.agent)
          || left.name.localeCompare(right.name))
        const byAgent = new Map()
        for (const skill of ordered) {
          const bucket = byAgent.get(skill.agentLabel)
          if (bucket === undefined) byAgent.set(skill.agentLabel, [])
          bucket.push(skill)
        }
        const statusMark = { entity: '', symlink: ' [symlink]', broken: ' [BROKEN LINK]' }
        const head = value.cwd !== undefined
          ? `Skills: ${value.total} across ${byAgent.size} sources (workspace root: ${value.cwd}).`
          : `Skills: ${value.total} across ${byAgent.size} sources.`
        const lines = [head]
        for (const [label, bucket] of byAgent) {
          lines.push('', `${label} (${bucket.length})`)
          for (const skill of bucket) {
            const target = skill.status === 'broken' && skill.target !== undefined ? ` -> ${skill.target}` : ''
            const license = skill.license !== undefined ? ` | license: ${skill.license}` : ''
            lines.push(`- ${skill.name} (${skill.kind})${statusMark[skill.status] ?? ''}${target}${license}: ${skill.description || '(no description)'} — ${skill.path}`)
          }
        }
        const present = value.roots.filter(root => root.exists)
        const absent = value.roots.filter(root => !root.exists)
        lines.push('', `Roots: ${present.length} present (${present.map(root => root.agent).join(', ') || 'none'}), ${absent.length} absent.`)
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    async execute(args, exec) {
      const cwd = await resolveToolCwd(workingDirectory, exec)
      const { roots } = await resolveScanRoots(config, cwd)
      const { skills, rootStats } = await scanAll(roots, readField(config.maxDescChars, 400))
      let rows = skills
      if (typeof args.agent === 'string' && args.agent !== '') {
        const wanted = args.agent.toLowerCase()
        rows = wanted === 'workspace'
          ? rows.filter(skill => typeof skill.agent === 'string' && skill.agent.startsWith('workspace-'))
          : rows.filter(skill => skill.agent.toLowerCase() === wanted)
      }
      if (typeof args.query === 'string' && args.query !== '') {
        const needle = args.query.toLowerCase()
        rows = rows.filter(skill => skill.name.toLowerCase().includes(needle)
          || skill.description.toLowerCase().includes(needle)
          || skill.agentLabel.toLowerCase().includes(needle))
      }
      const result = { total: rows.length, skills: rows, roots: rootStats }
      if (cwd !== undefined) result.cwd = cwd
      return result
    },
    presentCall: args => ({ card: 'generic', title: 'List skills', kind: 'other', rawInput: args }),
  }))

  ctx.tools.register(defineTool({
    name: 'read_skill',
    host: 'independent',
    description:
      'Read one skill (global or workspace): returns its full SKILL.md content (bounded) plus source agent, path '
      + 'and symlink status. Pass path from list_skills (unambiguous), or name with an optional agent when the name '
      + 'is unique. Read-only.',
    parameters: {
      path: { type: 'string', description: 'Absolute skill path from list_skills; preferred.' },
      name: { type: 'string', description: 'Skill name when path is not given; combine with agent to disambiguate.' },
      agent: { type: 'string', description: 'Agent id filter used together with name, e.g. claude or workspace-agents.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          content: { type: 'string', required: true },
          totalChars: { type: 'integer', required: true },
          truncated: { type: 'boolean', required: true },
          skill: {
            type: 'object',
            required: true,
            additionalProperties: false,
            properties: {
              name: { type: 'string', required: true },
              agent: { type: 'string', required: true },
              agentLabel: { type: 'string', required: true },
              path: { type: 'string', required: true },
              kind: { type: 'string', required: true, enum: ['directory', 'flat', 'unknown'] },
              status: { type: 'string', required: true, enum: ['entity', 'symlink', 'broken'] },
              target: { type: 'string' },
              description: { type: 'string', required: true },
              license: { type: 'string' },
            },
          },
        },
      },
      render(_args, value) {
        const head = `${value.skill.name} (${value.skill.agentLabel}) — ${value.skill.path}`
          + (value.truncated ? `\n[truncated: showing ${value.content.length} of ${value.totalChars} chars; raise maxReadChars in the plugin config]` : '')
        return [{ type: 'text', text: `${head}\n\n${value.content}` }]
      },
    },
    async execute(args, exec) {
      const cwd = await resolveToolCwd(workingDirectory, exec)
      const { roots } = await resolveScanRoots(config, cwd)
      const maxDescChars = readField(config.maxDescChars, 400)
      let row
      if (typeof args.path === 'string' && args.path !== '') {
        // Direct read: the path came from a listing, so validating it against
        // the scanned roots and reading the single entry avoids a full scan.
        row = await readSkillAt(roots, args.path, maxDescChars)
      } else if (typeof args.name === 'string' && args.name !== '') {
        // Name lookup needs the frontmatter, so it falls back to a full scan.
        const { skills } = await scanAll(roots, maxDescChars)
        const wanted = args.name.toLowerCase()
        const matches = skills.filter(skill => skill.name.toLowerCase() === wanted)
        if (typeof args.agent === 'string' && args.agent !== '') {
          const agent = args.agent.toLowerCase()
          row = matches.find(skill => skill.agent.toLowerCase() === agent)
        } else if (matches.length > 1) {
          const agents = [...new Set(matches.map(match => match.agent))].join(', ')
          throw new ToolArgsError([`skill "${args.name}" exists in several sources (${agents}); pass agent or path`])
        } else {
          row = matches[0]
        }
      } else {
        throw new ToolArgsError(['pass path (preferred) or name'])
      }
      if (row === undefined) {
        throw new ToolArgsError(['no skill matches; call list_skills first'])
      }
      if (row.status === 'broken') {
        throw new ToolArgsError([`skill at ${row.path} is a broken symlink${row.target !== undefined ? ` -> ${row.target}` : ''}`])
      }
      const file = row.kind === 'flat' ? row.path : join(row.path, 'SKILL.md')
      const raw = await readFile(file, 'utf8')
      const totalChars = raw.length
      const maxReadChars = readField(config.maxReadChars, 60000)
      const truncated = totalChars > maxReadChars
      const content = truncated ? raw.slice(0, maxReadChars) : raw
      const skill = {
        name: row.name, agent: row.agent, agentLabel: row.agentLabel, path: row.path,
        kind: row.kind, status: row.status, description: row.description,
      }
      if (row.target !== undefined) skill.target = row.target
      if (row.license !== undefined) skill.license = row.license
      return { content, totalChars, truncated, skill }
    },
    presentCall: args => ({ card: 'generic', title: 'Read skill', kind: 'other', rawInput: args }),
  }))

  // Settings page transport: an own authenticated HTTP route over the
  // settings service (same shape as dsh-secret-firewall). The client
  // deliberately does not declare the remote injects — a failed inject
  // would deactivate the whole client module, taking the section with it.
  ctx.inject(['settings', 'webServer'], (sctx) => {
    const viewOf = () => {
      const descriptor = sctx.settings.describe({ redactSecrets: true }).find(row => row.ns === SETTINGS_NS)
      if (descriptor === undefined) return undefined
      return {
        value: descriptor.value ?? {},
        revision: descriptor.revision,
        writable: sctx.settings.writable !== false,
      }
    }
    // Effective catalog state (defaults applied): the client must toggle from
    // this, never from the raw stored value — an absent catalogAgents would
    // otherwise drop the built-in defaults on the first toggle.
    const catalogStateOf = () => ({
      agents: readField(config.catalogAgents, []),
      dirs: readField(config.catalogDirs, []),
    })
    const writeJson = (res, status, payload) => {
      const body = JSON.stringify(payload)
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) })
      res.end(body)
    }
    const readBody = (req, limit = 1024 * 1024) => new Promise((resolve, reject) => {
      const chunks = []
      let size = 0
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > limit) {
          reject(new Error('payload too large'))
          req.destroy()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      req.on('error', reject)
    })
    sctx.effect(() => sctx.webServer.register({
      auth: 'required',
      kind: 'prefix',
      path: '/skill-hub/api',
      handler: async (req, res) => {
        const method = new URL(req.url ?? '/', 'http://dsh.internal').pathname
          .slice('/skill-hub/api/'.length)
        try {
          if (method === 'settings' && req.method === 'GET') {
            const view = viewOf()
            if (view === undefined) {
              writeJson(res, 404, { ok: false, error: { message: `settings namespace "${SETTINGS_NS}" is not mounted` } })
              return
            }
            writeJson(res, 200, { ok: true, view, builtIns: builtinRootState(config), catalog: catalogStateOf() })
            return
          }
          if (method === 'settings' && req.method === 'POST') {
            const body = JSON.parse(await readBody(req))
            const patch = body?.patch
            if (patch === null || typeof patch !== 'object') {
              writeJson(res, 400, { ok: false, error: { message: 'a patch object is required' } })
              return
            }
            await sctx.settings.update(SETTINGS_NS, patch, typeof body.expectedRevision === 'number' ? body.expectedRevision : undefined)
            writeJson(res, 200, { ok: true, view: viewOf(), builtIns: builtinRootState(config), catalog: catalogStateOf() })
            return
          }
          writeJson(res, 404, { ok: false, error: { message: 'unknown method' } })
        } catch (error) {
          writeJson(res, 400, { ok: false, error: { message: error instanceof Error ? error.message : String(error) } })
        }
      },
    }), 'skill-hub: settings route')
  })
}
