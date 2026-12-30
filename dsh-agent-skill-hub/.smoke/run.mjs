/**
 * Smoke tests for dsh-agent-skill-hub — pure-logic tests for lib/shared.js
 * (global + workspace roots) + lib/skill-catalog.js, plus a stubbed smoke
 * import of index.js / lib/remote.js.
 *
 * Bootstrap: the stub packages the plugin imports are written into
 * .smoke/node_modules on every run (gitignored), and the plugin sources are
 * copied beside this harness so their bare imports resolve against them —
 * the harness runs with plain Node anywhere, including CI, without a DSH
 * installation. The tested copy is regenerated every run, so it can never
 * drift from the source.
 *
 * All fixtures live in a temp directory; the suite never scans real
 * ~/.claude or ~/.dsh, so it is deterministic on every machine.
 * Run: node .smoke/run.mjs
 */

import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { symlink } from 'node:fs/promises'
import { EventEmitter } from 'node:events'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

// --- bootstrap stubs + the tested copy -------------------------------------

const STUB_DIR = new URL('./node_modules/', import.meta.url)
const STUBS = {
  '@deepseek-ai/schemastery/package.json':
    '{"name":"@deepseek-ai/schemastery","version":"3.99.0-stub","type":"module","main":"index.js"}',
  // Chainable stub: every property access returns the same callable node, so
  // z.array(z.string()).default([]) and z.number().step(1).min(...).max(...)
  // all evaluate; Config is never validated in the smoke run.
  '@deepseek-ai/schemastery/index.js': [
    'const node = () => {',
    '  const fn = () => node()',
    '  return new Proxy(fn, {',
    '    get: (_t, prop) => (prop === Symbol.toPrimitive ? undefined : fn),',
    '    apply: () => node(),',
    '  })',
    '}',
    'export default { object: node, union: node, string: node, array: node, number: node, boolean: node, never: node }',
    '',
  ].join('\n'),
  '@deepseek-ai/dsh-tools/package.json':
    '{"name":"@deepseek-ai/dsh-tools","version":"0.3.0-rc.5-stub","type":"module","main":"index.js"}',
  '@deepseek-ai/dsh-tools/index.js': [
    'export const defineTool = (options) => options',
    'export class ToolArgsError extends Error {}',
    '',
  ].join('\n'),
  '@deepseek-ai/dsh-typert-protocol/package.json':
    '{"name":"@deepseek-ai/dsh-typert-protocol","version":"0.3.0-rc.5-stub","type":"module","main":"index.js"}',
  '@deepseek-ai/dsh-typert-protocol/index.js': [
    'export class TypertRemoteService { constructor(ctx, key) { this.ctx = ctx; this.name = key } }',
    'export const Remote = () => () => {}',
    '',
  ].join('\n'),
}
for (const [relPath, content] of Object.entries(STUBS)) {
  const target = new URL(relPath, STUB_DIR)
  mkdirSync(new URL('.', target), { recursive: true })
  writeFileSync(target, content)
}
mkdirSync(new URL('./lib/', import.meta.url), { recursive: true })
copyFileSync(new URL('../index.js', import.meta.url), new URL('./index.js', import.meta.url))
for (const name of ['shared.js', 'remote.js', 'skill-catalog.js']) {
  copyFileSync(new URL(`../lib/${name}`, import.meta.url), new URL(`./lib/${name}`, import.meta.url))
}

// --- imports: logic from the real sources, smoke from the tested copy -------

const { buildRoots, scanAll, parseSkillMeta, readSkillAt, expandTilde, builtinRootState, AGENT_ROOTS, resolveWorkspaceRoots, resolveScanRoots, findProjectRoot, dedupeRoots, WORKSPACE_SEGMENTS, isWorkspaceRow }
  = await import('../lib/shared.js')
const { catalogRoots, workspaceCatalogRoots, SkillHubCatalogProvider, CATALOG_PROVIDER_NAME }
  = await import('../lib/skill-catalog.js')

let passed = 0
const failures = []
async function test(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok  ${label}`)
  } catch (error) {
    failures.push(label)
    console.log(`FAIL  ${label}\n      ${error?.message ?? error}`)
  }
}

const tmp = mkdtempSync(join(tmpdir(), 'skill-hub-'))
try {
  // --- fixture: one custom root with every shape ---
  const rootDir = join(tmp, 'custom-root')
  mkdirSync(join(rootDir, 'alpha'), { recursive: true })
  writeFileSync(join(rootDir, 'alpha', 'SKILL.md'), '---\nname: alpha-skill\ndescription: Alpha test skill\n---\n# Alpha body v1\n')
  mkdirSync(join(rootDir, '.hidden'))
  writeFileSync(join(rootDir, '.hidden', 'SKILL.md'), '---\nname: hidden-skill\ndescription: hidden\n---\n')
  writeFileSync(join(rootDir, 'beta.md'), '---\nname: beta-skill\ndescription: Beta flat skill\n---\nflat body\n')
  mkdirSync(join(rootDir, 'gamma'))
  writeFileSync(join(rootDir, 'gamma', 'SKILL.md'), '---\nname: gamma\n---\nno description\n')
  mkdirSync(join(rootDir, 'delta'))
  writeFileSync(join(rootDir, 'delta', 'SKILL.md'), 'no frontmatter at all\n')
  await symlink(join(rootDir, 'does-not-exist'), join(rootDir, 'zlink')) // broken link

  // --- fixture: a project with workspace skill dirs ---
  const project = join(tmp, 'project')
  const projectSkills = join(project, '.dsh', 'skills')
  mkdirSync(join(projectSkills, 'ws-alpha'), { recursive: true })
  writeFileSync(join(projectSkills, 'ws-alpha', 'SKILL.md'), '---\nname: ws-alpha\ndescription: Workspace alpha skill\n---\n# ws alpha\n')
  writeFileSync(join(projectSkills, 'ws-flat.md'), '---\nname: ws-flat\ndescription: Workspace flat skill\n---\nflat ws body\n')
  mkdirSync(join(project, '.git'), { recursive: true }) // directory-flavored .git (clone)
  const deep = join(project, 'sub', 'deep')
  mkdirSync(deep, { recursive: true })
  const noGitProject = join(tmp, 'no-git-project')
  const noGitSkills = join(noGitProject, '.agents', 'skills')
  mkdirSync(join(noGitSkills, 'plain-agent'), { recursive: true })
  writeFileSync(join(noGitSkills, 'plain-agent', 'SKILL.md'), '---\nname: plain-agent-skill\ndescription: Agent workspace skill without git\n---\n')

  // Every built-in root disabled, so scans only ever see the fixtures.
  const fixtureOnly = { disabledAgents: AGENT_ROOTS.map(agent => agent.id), dirs: [{ path: rootDir, enabled: true }] }

  await test('catalogRoots resolves agents + custom dirs, dedupes, applies rank', async () => {
    const roots = catalogRoots({ catalogAgents: ['claude', 'CODEX'], catalogDirs: [rootDir, '~/definitely-missing-xyz'], catalogRank: 400 })
    assert.equal(roots.length, 4) // 2 agents + 2 custom dirs (missing dirs stay; scan no-ops them)
    assert.equal(roots[0].source, 'user-claude')
    assert.ok(roots[0].path.endsWith('/.claude/skills'))
    assert.equal(roots[1].source, 'user-codex')
    assert.ok(roots[1].path.endsWith('/.codex/skills'))
    assert.equal(roots[2].source, 'custom')
    assert.equal(roots[2].path, rootDir)
    for (const root of roots) assert.equal(root.rank, 400)
  })

  await test('catalogRoots default rank is 360 and empty config yields nothing', async () => {
    const roots = catalogRoots({ catalogAgents: ['claude'] })
    assert.equal(roots.length, 1)
    assert.equal(roots[0].rank, 360)
    assert.deepEqual(catalogRoots({}), [])
    assert.deepEqual(catalogRoots({ catalogAgents: [] , catalogDirs: [] }), [])
  })

  await test('resolveWorkspaceRoots: cwd mode uses the cwd as project root', async () => {
    const roots = await resolveWorkspaceRoots(project, { workspaceRoot: 'cwd', workspaceDirs: ['.dsh/skills'] })
    assert.equal(roots.length, 1)
    assert.equal(roots[0].agent, 'workspace-dsh')
    assert.equal(roots[0].agentLabel, 'Workspace .dsh/skills')
    assert.equal(roots[0].path, join(project, '.dsh', 'skills'))
  })

  await test('resolveWorkspaceRoots: walk-up finds the nearest .git', async () => {
    const roots = await resolveWorkspaceRoots(deep, { workspaceRoot: 'walk-up', workspaceDirs: ['.dsh/skills'] })
    assert.equal(roots.length, 1)
    assert.equal(roots[0].path, join(project, '.dsh', 'skills'))
  })

  await test('resolveWorkspaceRoots: segment at cwd wins over walking further up', async () => {
    const nested = join(project, '.dsh', 'skills') // the segment dir itself as cwd
    const roots = await resolveWorkspaceRoots(nested, { workspaceRoot: 'walk-up', workspaceDirs: ['.dsh/skills'] })
    assert.equal(roots.length, 1)
    assert.equal(roots[0].path, nested)
  })

  await test('resolveWorkspaceRoots: no .git and no segment falls back to the cwd', async () => {
    const lonely = join(tmp, 'lonely', 'child')
    mkdirSync(lonely, { recursive: true })
    const roots = await resolveWorkspaceRoots(lonely, { workspaceRoot: 'walk-up', workspaceDirs: ['.dsh/skills'] })
    assert.equal(roots.length, 1)
    assert.equal(roots[0].path, join(lonely, '.dsh', 'skills')) // descriptor kept; scan reports it absent
  })

  await test('resolveWorkspaceRoots: no-git project still resolves at cwd', async () => {
    const roots = await resolveWorkspaceRoots(join(noGitProject, 'elsewhere'), { workspaceRoot: 'walk-up', workspaceDirs: ['.agents/skills'] })
    assert.equal(roots.length, 1)
    assert.equal(roots[0].agent, 'workspace-agents')
    assert.equal(roots[0].path, noGitSkills)
  })

  await test('resolveWorkspaceRoots defaults to the built-in duo', async () => {
    const roots = await resolveWorkspaceRoots(project, { workspaceRoot: 'cwd' })
    assert.deepEqual(roots.map(root => root.agent), ['workspace-agents', 'workspace-dsh'])
    assert.equal(WORKSPACE_SEGMENTS.length, 2)
    assert.equal(roots.filter(root => root.path === join(project, '.dsh', 'skills')).length, 1)
  })

  await test('resolveWorkspaceRoots dedupes and derives ids for custom segments', async () => {
    const roots = await resolveWorkspaceRoots(project, { workspaceRoot: 'cwd', workspaceDirs: ['.dsh/skills', './.dsh/skills', 'skills'] })
    assert.equal(roots.length, 2)
    assert.equal(roots[1].agent, 'workspace-skills')
    assert.equal(roots[1].agentLabel, 'Workspace skills')
    assert.equal(roots[1].path, join(project, 'skills'))
  })

  await test('resolveWorkspaceRoots rejects unsafe segments and disabled/unknown cwd', async () => {
    assert.deepEqual(await resolveWorkspaceRoots(project, { workspaceDirs: ['/abs/skills', '../escape', '  ', '..//x'] }), [])
    assert.deepEqual(await resolveWorkspaceRoots(project, { workspaceScan: false }), [])
    assert.deepEqual(await resolveWorkspaceRoots(null, {}), [])
    assert.deepEqual(await resolveWorkspaceRoots(undefined, {}), [])
    assert.deepEqual(await resolveWorkspaceRoots('', {}), [])
    assert.deepEqual(await resolveWorkspaceRoots('   ', {}), [])
  })

  await test('resolveScanRoots merges global + workspace roots', async () => {
    const { roots, workspaceRootCount } = await resolveScanRoots({ workspaceDirs: ['.dsh/skills'] }, project)
    assert.ok(roots.some(root => root.agent === 'claude'))
    assert.ok(roots.some(root => root.agent === 'workspace-dsh'))
    assert.equal(workspaceRootCount, 1)
    const globalOnly = await resolveScanRoots({}, undefined)
    assert.equal(globalOnly.workspaceRootCount, 0)
    assert.ok(globalOnly.roots.some(root => root.agent === 'claude'))
  })

  await test('findProjectRoot never treats the home directory as a project root', async () => {
    const home = join(tmp, 'fake-home')
    mkdirSync(join(home, '.dsh', 'skills'), { recursive: true })
    const child = join(home, 'work')
    mkdirSync(child, { recursive: true })
    // the segment exists at home, but the walk must not claim home: fall back to cwd
    assert.equal(await findProjectRoot(child, '.dsh/skills', home), child)
    assert.equal(await findProjectRoot(home, '.dsh/skills', home), home)
  })

  await test('resolveScanRoots drops workspace roots that duplicate a global root', async () => {
    const config = { dirs: [{ path: join(project, '.dsh', 'skills'), enabled: true }], disabledAgents: AGENT_ROOTS.map(agent => agent.id) }
    const { roots, workspaceRootCount } = await resolveScanRoots(config, project)
    const hits = roots.filter(root => root.path === join(project, '.dsh', 'skills'))
    assert.equal(hits.length, 1)
    assert.equal(hits[0].agent, 'custom') // first (global) root wins
    // workspace-dsh was dropped as a duplicate (its path equals the custom
    // root); workspace-agents survives with its absent project/.dsh dir
    assert.equal(workspaceRootCount, 1)
  })

  await test('dedupeRoots keeps absent paths and preserves order', async () => {
    const a = { path: join(tmp, 'absent-one') }
    const b = { path: join(tmp, 'absent-two') }
    const out = dedupeRoots([a, a, b])
    assert.equal(out.length, 2)
    assert.equal(out[0], a)
    assert.equal(out[1], b)
  })

  await test('scanAll over workspace roots finds workspace skills with workspace-* agents', async () => {
    const { roots, workspaceRootCount } = await resolveScanRoots({ ...fixtureOnly, workspaceDirs: ['.dsh/skills'] }, project)
    const { skills, rootStats } = await scanAll(roots, 400)
    const wsRows = skills.filter(skill => isWorkspaceRow(skill))
    assert.ok(wsRows.some(skill => skill.name === 'ws-alpha' && skill.agent === 'workspace-dsh'))
    assert.ok(wsRows.some(skill => skill.name === 'ws-flat' && skill.kind === 'flat'))
    assert.ok(skills.some(skill => skill.agent === 'custom' && skill.name === 'alpha-skill')) // fixture global root
    const wsStat = rootStats.find(stat => stat.agent === 'workspace-dsh')
    assert.equal(wsStat.exists, true)
    assert.equal(wsStat.count, 2)
    assert.equal(workspaceRootCount, 1)
  })

  const provider = new SkillHubCatalogProvider(catalogRoots({ catalogAgents: [], catalogDirs: [rootDir], catalogRank: 400 }), {})

  await test('provider.name matches the constant', async () => {
    assert.equal(provider.name, CATALOG_PROVIDER_NAME)
    assert.equal(CATALOG_PROVIDER_NAME, 'skill-hub')
  })

  const candidates = await provider.list({})

  await test('provider.list returns an array', async () => {
    assert.ok(Array.isArray(candidates))
  })

  await test('list keeps valid shapes, filters invalid/hidden/broken', async () => {
    const names = candidates.map(candidate => candidate.name)
    assert.ok(names.includes('alpha-skill'))
    assert.ok(names.includes('beta-skill'))
    assert.ok(!names.includes('gamma'))       // missing description
    assert.ok(!names.includes('delta'))       // no frontmatter
    assert.ok(!names.includes('hidden-skill')) // dot entry skipped
    assert.ok(!names.includes('zlink'))       // broken symlink skipped
  })

  await test('candidate fields follow the registry contract', async () => {
    const alpha = candidates.find(candidate => candidate.name === 'alpha-skill')
    assert.equal(alpha.provider, CATALOG_PROVIDER_NAME)
    assert.equal(alpha.source, 'custom')
    assert.equal(alpha.rank, 400)
    assert.equal(alpha.resourceBase.kind, 'directory')
    assert.equal(alpha.resourceBase.path, join(rootDir, 'alpha'))
    assert.equal(alpha.path, join(rootDir, 'alpha', 'SKILL.md'))
    assert.equal(alpha.locator.directory, join(rootDir, 'alpha'))
    const beta = candidates.find(candidate => candidate.name === 'beta-skill')
    assert.equal(beta.locator.directory, rootDir)
    assert.equal(beta.resourceBase.path, rootDir)
    assert.deepEqual(alpha.invocation, { modelInvocable: true, userInvocable: true })
    assert.equal(alpha.content, undefined) // list candidates carry no body
  })

  await test('list output is name-sorted', async () => {
    for (let i = 1; i < candidates.length; i += 1) {
      assert.ok(candidates[i - 1].name.localeCompare(candidates[i].name) <= 0)
    }
  })

  await test('get returns the skill with full content', async () => {
    const alpha = candidates.find(candidate => candidate.name === 'alpha-skill')
    const got = await provider.get(alpha, {})
    assert.equal(got.name, 'alpha-skill')
    assert.equal(got.provider, CATALOG_PROVIDER_NAME)
    assert.ok(got.content.startsWith('---'))
    assert.ok(got.content.includes('# Alpha body v1'))
  })

  await test('get re-reads edited bodies without restart', async () => {
    const alpha = candidates.find(candidate => candidate.name === 'alpha-skill')
    writeFileSync(join(rootDir, 'alpha', 'SKILL.md'), '---\nname: alpha-skill\ndescription: Alpha test skill\n---\n# Alpha body v2\n')
    const got = await provider.get(alpha, {})
    assert.ok(got.content.includes('# Alpha body v2'))
    assert.ok(!got.content.includes('# Alpha body v1'))
  })

  await test('get of a vanished skill returns undefined', async () => {
    const alpha = candidates.find(candidate => candidate.name === 'alpha-skill')
    const ghost = { ...alpha, locator: { path: join(rootDir, 'gone', 'SKILL.md'), directory: rootDir } }
    assert.equal(await provider.get(ghost, {}), undefined)
  })

  await test('missing root is a silent no-op, not an error', async () => {
    const p = new SkillHubCatalogProvider([{ path: join(tmp, 'missing'), source: 'custom', rank: 300 }], {})
    assert.deepEqual(await p.list({}), [])
  })

  await test('provider workspace registration: off by default, on with catalogWorkspace + cwd', async () => {
    const off = new SkillHubCatalogProvider([], { catalogWorkspace: false })
    assert.deepEqual(await off.list({ cwd: project }), [])
    const on = new SkillHubCatalogProvider([], { catalogWorkspace: true, workspaceRoot: 'cwd', workspaceDirs: ['.dsh/skills'], catalogRank: 500 })
    const withoutCwd = await on.list({})
    assert.deepEqual(withoutCwd, []) // no cwd → no workspace candidates
    const rows = await on.list({ cwd: project })
    assert.equal(rows.length, 2)
    assert.ok(rows.every(row => row.provider === 'skill-hub' && row.rank === 500))
    const alpha = rows.find(row => row.name === 'ws-alpha')
    assert.equal(alpha.source, 'project-dsh')
    assert.equal(alpha.path, join(projectSkills, 'ws-alpha', 'SKILL.md'))
  })

  await test('provider workspace registration dedupes against static roots', async () => {
    const both = new SkillHubCatalogProvider(
      [{ path: projectSkills, source: 'custom', rank: 400 }],
      { catalogWorkspace: true, workspaceRoot: 'cwd', workspaceDirs: ['.dsh/skills'], catalogRank: 500 },
    )
    const rows = await both.list({ cwd: project })
    assert.equal(rows.length, 2) // same dir listed once (static custom wins the first slot)
    assert.ok(rows.every(row => row.rank === 400))
  })

  await test('workspaceCatalogRoots mirrors resolveWorkspaceRoots with project-* sources', async () => {
    const roots = await workspaceCatalogRoots({ catalogWorkspace: true, workspaceRoot: 'cwd', workspaceDirs: ['.dsh/skills'] }, project)
    assert.equal(roots.length, 1)
    assert.equal(roots[0].source, 'project-dsh')
    assert.deepEqual(await workspaceCatalogRoots({ catalogWorkspace: false }, project), [])
  })

  await test('parseSkillMeta accepts real frontmatter with when-to-use', async () => {
    const meta = parseSkillMeta('---\nname: foo-bar\ndescription: does things\nwhen-to-use: when foo\n---\nbody')
    assert.equal(meta.name, 'foo-bar')
    assert.equal(meta.description, 'does things')
    assert.equal(meta.whenToUse, 'when foo')
    assert.deepEqual(meta.invocation, { modelInvocable: true, userInvocable: true })
  })

  await test('parseSkillMeta rejects invalid name / empty description / no frontmatter', async () => {
    assert.equal(parseSkillMeta('no frontmatter'), undefined)
    assert.equal(parseSkillMeta('---\nname: BAD NAME\ndescription: x\n---\n'), undefined)
    assert.equal(parseSkillMeta('---\nname: foo\ndescription: ""\n---\n'), undefined)
    assert.equal(parseSkillMeta('---\ndescription: no name\n---\n'), undefined)
  })

  await test('parseSkillMeta honors disable-model-invocation and user-invocable', async () => {
    const meta = parseSkillMeta('---\nname: a\ndescription: b\ndisable-model-invocation: true\nuser-invocable: false\n---\n')
    assert.deepEqual(meta.invocation, { modelInvocable: false, userInvocable: false })
  })

  await test('AGENT_ROOTS covers claude/codex/universal', async () => {
    const ids = AGENT_ROOTS.map(agent => agent.id)
    for (const id of ['universal', 'dsh', 'claude', 'codex', 'cursor']) assert.ok(ids.includes(id))
  })

  await test('scanAll over fixture-only roots lists directory/flat/broken shapes', async () => {
    const { skills } = await scanAll(buildRoots(fixtureOnly), 400)
    assert.ok(skills.some(skill => skill.name === 'alpha-skill' && skill.kind === 'directory' && skill.status === 'entity'))
    assert.ok(skills.some(skill => skill.name === 'beta-skill' && skill.kind === 'flat'))
    const zlink = skills.find(skill => skill.name === 'zlink')
    assert.ok(zlink, 'broken symlink row is listed')
    assert.equal(zlink.status, 'broken')
    assert.equal(zlink.kind, 'unknown')
    for (const skill of skills) {
      assert.ok(skill.name.length > 0)
      assert.ok(skill.path.startsWith('/'))
      assert.equal(typeof skill.nameValid, 'boolean')
    }
  })

  await test('catalog candidates over the fixture root all pass strict validation', async () => {
    const p = new SkillHubCatalogProvider(catalogRoots({ catalogAgents: [], catalogDirs: [rootDir] }), {})
    const rows = await p.list({})
    assert.ok(rows.length >= 2)
    for (const row of rows) {
      assert.match(row.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
      assert.ok(row.description !== '')
      assert.equal(row.provider, CATALOG_PROVIDER_NAME)
    }
  })

  await test('readSkillAt resolves single entries without a full scan', async () => {
    const roots = buildRoots(fixtureOnly)
    const row = await readSkillAt(roots, join(rootDir, 'alpha'), 400)
    assert.equal(row.name, 'alpha-skill')
    assert.equal(row.agent, 'custom')
    assert.equal(row.nameValid, true)
    const flat = await readSkillAt(roots, join(rootDir, 'beta.md'), 400)
    assert.equal(flat.kind, 'flat')
    const link = await readSkillAt(roots, join(rootDir, 'zlink'), 400)
    assert.equal(link.status, 'broken')
    assert.equal(await readSkillAt(roots, join(rootDir, '.hidden'), 400), undefined) // hidden entries never scan
    assert.equal(await readSkillAt(roots, join(tmp, 'outside', 'x'), 400), undefined) // outside every root
    assert.equal(await readSkillAt(roots, join(rootDir, 'gone'), 400), undefined) // missing entry
  })

  await test('read_skill reads by path directly and still resolves by name', async () => {
    const registered = []
    const fakeCtx = {
      tools: { register: tool => registered.push(tool) },
      skills: {},
      workingDirectory: { get: async () => project },
      logger: { info() {}, warn() {} },
      inject() {}, // settings wiring has its own test below
    }
    const mod = await import('./index.js')
    await mod.apply(fakeCtx, {
      ...fixtureOnly, maxDescChars: 400, maxReadChars: 60000,
      workspaceScan: true, workspaceRoot: 'walk-up', workspaceDirs: ['.agents/skills', '.dsh/skills'],
      catalogAgents: ['claude'], catalogWorkspace: false, catalogDirs: [], catalogRank: 360,
    })
    const listTool = registered.find(tool => tool.name === 'list_skills')
    const readTool = registered.find(tool => tool.name === 'read_skill')
    assert.ok(listTool && readTool)
    const listed = await listTool.execute({ agent: 'custom' }, { agent: { session: {} } })
    const alpha = listed.skills.find(skill => skill.name === 'alpha-skill')
    assert.ok(alpha)
    const out = await readTool.execute({ path: alpha.path }, { agent: { session: {} } })
    assert.equal(out.skill.name, 'alpha-skill')
    assert.ok(out.content.includes('# Alpha body'))
    assert.equal(out.truncated, false)
    const byName = await readTool.execute({ name: 'beta-skill' }, { agent: { session: {} } })
    assert.equal(byName.skill.kind, 'flat')
    await assert.rejects(
      () => readTool.execute({ path: '/etc/definitely-not-a-skill' }, { agent: { session: {} } }),
      /no skill matches/,
    )
  })

  await test('remote scan marks inCatalog/winsCatalog without debug payload; read is direct', async () => {
    const { SkillHubRemote } = await import('./lib/remote.js')
    const winnersRegistry = { list: async () => [
      { name: 'alpha-skill', provider: 'skill-hub', source: 'custom', path: join(rootDir, 'alpha', 'SKILL.md') },
      { name: 'beta-skill', provider: 'skill-hub', source: 'custom', path: join(rootDir, 'beta.md') },
      { name: 'ws-alpha', provider: 'other', source: 'project-dsh', path: join(projectSkills, 'ws-alpha', 'SKILL.md') },
    ] }
    const config = {
      ...fixtureOnly, maxDescChars: 400,
      workspaceScan: true, workspaceRoot: 'walk-up', workspaceDirs: ['.agents/skills', '.dsh/skills'],
    }
    const svc = new SkillHubRemote({ logger: { warn() {}, info() {} } }, config, winnersRegistry)
    const scan = await svc.scan(project)
    assert.equal(scan.catalogDebug, undefined)
    const alpha = scan.skills.find(skill => skill.name === 'alpha-skill')
    assert.equal(alpha.inCatalog, true)
    assert.equal(alpha.winsCatalog, true) // winner path matches <dir>/SKILL.md
    const beta = scan.skills.find(skill => skill.name === 'beta-skill')
    assert.equal(beta.winsCatalog, true) // flat copy wins by its own path
    const wsAlpha = scan.skills.find(skill => skill.name === 'ws-alpha' && skill.agent === 'workspace-dsh')
    assert.equal(wsAlpha.inCatalog, true)
    assert.equal(wsAlpha.winsCatalog, false) // the winning summary comes from another provider
    const zlink = scan.skills.find(skill => skill.name === 'zlink')
    assert.equal(zlink.inCatalog, false)
    const read = await svc.read(join(rootDir, 'alpha'), project)
    assert.equal(read.ok, true)
    assert.ok(read.content.includes('# Alpha body'))
    const broken = await svc.read(join(rootDir, 'zlink'), project)
    assert.equal(broken.ok, false)
    assert.match(broken.error, /broken symlink/)
    const missing = await svc.read('/etc/definitely-not-a-skill', project)
    assert.equal(missing.ok, false)
  })

  await test('remote scan without a registry leaves badges undefined, read still works', async () => {
    const { SkillHubRemote } = await import('./lib/remote.js')
    const svc = new SkillHubRemote({ logger: { warn() {}, info() {} } }, fixtureOnly, null)
    const scan = await svc.scan(undefined)
    const alpha = scan.skills.find(skill => skill.name === 'alpha-skill')
    assert.equal(alpha.inCatalog, undefined)
    assert.equal(alpha.winsCatalog, undefined)
    const read = await svc.read(join(rootDir, 'beta.md'), undefined)
    assert.equal(read.ok, true)
  })

  await test('settings route wires describe/update and reports builtIns', async () => {
    let stored = { dirs: [{ path: '~/.claude/skills', enabled: false, label: '' }] }
    let revision = 3
    const updates = []
    let route = null
    const fakeCtx = {
      tools: { register() {} },
      skills: {},
      workingDirectory: { get: async () => project },
      logger: { info() {}, warn() {} },
      inject(deps, fn) {
        if (!Array.isArray(deps) || !deps.includes('settings') || !deps.includes('webServer')) return
        fn({
          effect: register => { if (typeof register === 'function') register() },
          settings: {
            writable: true,
            describe: () => [{ ns: 'dsh-agent-skill-hub', value: stored, revision }],
            update: async (ns, patch, expected) => {
              updates.push({ ns, patch, expected })
              stored = { ...stored, ...patch }
              revision += 1
            },
          },
          webServer: { register: (r) => { route = r } },
        })
      },
    }
    const mod = await import('./index.js')
    // Simulate volatile fields: builtinRootState must read the live reference.
    await mod.apply(fakeCtx, {
      maxDescChars: 400, maxReadChars: 60000,
      dirs: { get: () => stored.dirs },
      disabledAgents: { get: () => [] },
    })
    assert.ok(route, 'webServer route registered')
    assert.equal(route.path, '/skill-hub/api')
    assert.equal(route.auth, 'required')
    const res = { status: 0, body: '', writeHead(status) { this.status = status }, end(body) { this.body = body } }
    await route.handler({ url: '/skill-hub/api/settings', method: 'GET' }, res)
    const got = JSON.parse(res.body)
    assert.equal(got.ok, true, 'GET ok: ' + res.body)
    assert.equal(got.view.value.dirs[0].path, '~/.claude/skills')
    assert.equal(got.view.revision, 3)
    const claude = got.builtIns.find(row => row.id === 'claude')
    assert.equal(claude.enabled, false, 'GET claude.enabled')
    assert.equal(claude.switched, true, 'GET claude.switched')
    const post = new EventEmitter()
    post.url = '/skill-hub/api/settings'
    post.method = 'POST'
    queueMicrotask(() => {
      post.emit('data', Buffer.from(JSON.stringify({ patch: { dirs: [{ path: rootDir, enabled: true, label: 'Team' }] }, expectedRevision: 3 })))
      post.emit('end')
    })
    await route.handler(post, res)
    const pushed = JSON.parse(res.body)
    assert.equal(pushed.ok, true, 'POST ok: ' + res.body)
    assert.equal(updates.length, 1)
    assert.equal(updates[0].ns, 'dsh-agent-skill-hub')
    assert.equal(updates[0].expected, 3)
    assert.equal(pushed.view.value.dirs[0].label, 'Team', 'POST label')
    const claudeAfter = pushed.builtIns.find(row => row.id === 'claude')
    assert.equal(claudeAfter.enabled, true, 'POST claude.enabled')
    assert.equal(claudeAfter.switched, false, 'POST claude.switched')
  })

  await test('buildRoots respects disabledAgents and dirs entries', async () => {
    const roots = buildRoots({ disabledAgents: ['claude'], dirs: [{ path: rootDir, enabled: true }] })
    const ids = roots.map(root => root.agent)
    assert.ok(!ids.includes('claude'))
    assert.ok(ids.includes('custom'))
    assert.ok(roots.find(root => root.agent === 'custom').path === rootDir)
  })

  await test('dirs switches toggle built-in roots and win over disabledAgents', async () => {
    const off = buildRoots({ dirs: [{ path: '~/.claude/skills', enabled: false }] })
    assert.ok(!off.some(root => root.agent === 'claude')) // switched off → not scanned at all
    assert.ok(off.some(root => root.agent === 'codex')) // others unaffected
    const on = buildRoots({ disabledAgents: ['claude'], dirs: [{ path: '~/.claude/skills', enabled: true }] })
    assert.ok(on.some(root => root.agent === 'claude')) // the entry wins over the coarse agent hide
  })

  await test('dirs entries add custom roots with optional labels and tilde expansion', async () => {
    const roots = buildRoots({ dirs: [
      { path: rootDir, enabled: true, label: 'Team skills' },
      { path: '~/definitely-missing-xyz', enabled: true },
      { path: rootDir + '-disabled', enabled: false },
    ] })
    const custom = roots.filter(root => root.agent === 'custom')
    assert.equal(custom.length, 2)
    assert.equal(custom[0].agentLabel, 'Team skills')
    assert.equal(custom[0].path, rootDir)
    assert.equal(custom[1].agentLabel, 'Custom 2') // no label → positional fallback
    assert.ok(custom[1].path.startsWith('/'))
    assert.ok(!roots.some(root => root.path === rootDir + '-disabled'))
  })

  await test('buildRoots reads volatile refs (settings live-write shape)', async () => {
    // The host hands apply() a config whose volatile fields are { get } refs;
    // every config read must go through readField (regression: the custom
    // entries loop iterated the raw ref and threw "object is not iterable").
    const config = {
      dirs: { get: () => [{ path: rootDir, enabled: true, label: 'Team' }] },
      disabledAgents: { get: () => ['claude'] },
      workspaceScan: { get: () => true },
      workspaceRoot: { get: () => 'walk-up' },
      workspaceDirs: { get: () => ['.agents/skills', '.dsh/skills'] },
    }
    const roots = buildRoots(config)
    const ids = roots.map(root => root.agent)
    assert.ok(ids.includes('custom'), 'custom entry resolved through the ref')
    assert.ok(roots.find(root => root.agent === 'custom').agentLabel === 'Team')
    assert.ok(ids.includes('codex'), 'built-ins still listed')
    assert.ok(!ids.includes('claude'), 'disabledAgents honored through the ref')
    const { roots: merged } = await resolveScanRoots(config, project)
    assert.ok(merged.length >= 2)
  })

  await test('windows: case-folded switch keys and %USERPROFILE% expansion', async () => {
    // darwin control: a differently-cased entry is just a missing custom dir;
    // the built-in stays enabled because matching is case-sensitive here.
    const macRoots = buildRoots({ dirs: [{ path: '~/.CLAUDE/SKILLS', enabled: false }] })
    assert.ok(macRoots.some(root => root.agent === 'claude'), 'case-sensitive platform keeps the built-in enabled')
    // win32: the folded entry toggles the built-in itself.
    const winRoots = buildRoots({ dirs: [{ path: '~/.CLAUDE/SKILLS', enabled: false }] }, 'win32')
    assert.ok(!winRoots.some(root => root.agent === 'claude'), 'win32 folds case: the entry toggles the built-in')
    assert.ok(winRoots.some(root => root.agent === 'codex'), 'other built-ins unaffected')
    // %USERPROFILE% expansion (Windows accepts forward slashes as separators).
    assert.equal(expandTilde('%USERPROFILE%'), homedir())
    assert.equal(expandTilde('%userprofile%/skills'), join(homedir(), 'skills'))
    // builtinRootState reflects the folded switch state on win32.
    const rows = builtinRootState({ dirs: [{ path: '~/.CLAUDE/SKILLS', enabled: false }] }, 'win32')
    const claude = rows.find(row => row.id === 'claude')
    assert.equal(claude.enabled, false)
    assert.equal(claude.switched, true)
  })

  await test('catalogRoots drops switched-off directories', async () => {
    const config = {
      catalogAgents: ['claude', 'codex'],
      catalogDirs: [rootDir],
      dirs: [{ path: '~/.claude/skills', enabled: false }, { path: rootDir, enabled: false }],
    }
    const roots = catalogRoots(config)
    const sources = roots.map(root => root.source)
    assert.ok(!sources.includes('user-claude')) // switched off → not catalogued either
    assert.ok(sources.includes('user-codex'))
    assert.ok(!sources.includes('custom')) // catalogDirs entry disabled
  })

  // --- stubbed smoke imports ---

  await test('index.js / remote.js import cleanly against stubs', async () => {
    const mod = await import('./index.js')
    const remote = await import('./lib/remote.js')
    assert.equal(mod.name, 'skill-hub')
    assert.deepEqual(mod.inject, ['tools', 'skills', 'workingDirectory'])
    assert.equal(typeof mod.apply, 'function')
    assert.ok(mod.Config)
    assert.equal(remote.SKILL_HUB_NAMESPACE, 'skillHub')
    assert.equal(typeof remote.SkillHubRemote, 'function')
    assert.equal(remote.installSkillHubRemote.length, 3, 'installSkillHubRemote forwards the apply-time registry')
  })

} finally {
  rmSync(tmp, { recursive: true, force: true })
}

console.log(`\n${passed} passed, ${failures.length} failed`)
if (failures.length > 0) process.exitCode = 1
