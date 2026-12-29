import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

/**
 * dsh-code-lens smoke harness.
 *
 * Groups 1–4 pin the static contracts (manifest, patch, client source shape,
 * locale parity). Group 5 boots the REAL client module against stub module
 * tables — React replaced by a structural fake, configForms by a scripted
 * form — and pins the wiring (fence-layer hooks, three settings rows while
 * the namespace is served). Groups 6–7 pin the decision matrix and render
 * contract, including config-aware behavior. Group 8 boots the REAL host
 * half against a schemastery stub and pins the settings namespace contract.
 * Real interaction is verified in the running Harness (T5/T10).
 */
const root = new URL('../', import.meta.url)
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

// 1. Manifest: bundle patch, client surface, and the settings peer.
const manifest = JSON.parse(read('package.json'))
assert.equal(manifest.name, 'dsh-code-lens')
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(manifest.dsh?.client?.platform, 'web')
assert.ok(manifest.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-ui-conversation'))
assert.ok(manifest.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-locale'))
assert.ok(manifest.peerDependencies?.['@deepseek-ai/schemastery'], 'host half declares the schemastery peer')
assert.match(manifest.engines?.dsh ?? '', /0\.4/)

// 2. Patch inserts exactly one row named after the package.
const patch = read('cordis.patch.yml')
assert.match(patch, /id:\s*dsh-code-lens\b/)
assert.match(patch, /name:\s*['"]?dsh-code-lens['"]?/)

// 3. Client module source: one wildcard fence layer, no DOM escapes, no host snooping.
const clientSource = read('client.js')
assert.match(clientSource, /conversation\.chat\.markdown\.fence/)
assert.match(clientSource, /id:\s*'dsh-code-lens\/wrap'/)
assert.doesNotMatch(clientSource, /document\.body/)
assert.doesNotMatch(clientSource, /querySelector|innerHTML/)

// 4. Locale dictionaries: both languages share one key set and name the detail doc.
const en = JSON.parse(read('locale/en.json'))
const zh = JSON.parse(read('locale/zh.json'))
assert.deepEqual(Object.keys(en), Object.keys(zh))
assert.equal(en.meta.detail, 'docs/DETAIL.md')
assert.ok(zh.meta.title && en.meta.title)

// Bootstrap stubs: schemastery for the host half (the client module never imports it).
const STUB_DIR = new URL('./node_modules/', import.meta.url)
const STUBS = {
  '@deepseek-ai/schemastery/package.json':
    '{"name":"@deepseek-ai/schemastery","version":"3.99.0-stub","type":"module","main":"index.js"}',
  '@deepseek-ai/schemastery/index.js': [
    'const node = () => ({ default() { return node() }, volatile() { return node() } })',
    'export default {',
    '  object: (fields) => ({ fields }),',
    '  union: () => node(),',
    '  string: () => node(),',
    '  number: () => node(),',
    '  array: () => node(),',
    '  boolean: () => node(),',
    '}',
    '',
  ].join('\n'),
}
for (const [relPath, content] of Object.entries(STUBS)) {
  const target = new URL(relPath, STUB_DIR)
  mkdirSync(new URL('.', target), { recursive: true })
  writeFileSync(target, content)
}

// 5. Boot the real client module. React is a structural fake; configForms is
// a scripted form; the slots service records every registration.
const reactStub = {
  // React semantics: children land inside props (single child unwrapped).
  createElement(type, props = {}, ...kids) {
    const merged = kids.length === 0 ? props : { ...props, children: kids.length === 1 ? kids[0] : kids }
    return { $$type: type, props: merged }
  },
  useState(init) { return [typeof init === 'function' ? init() : init, () => {}] },
  useId() { return 'cl-smoke-0' },
}
const CONFIG_SNAPSHOT = {
  status: 'ready',
  value: { thresholdLines: 100, gutterDefault: true, excludedLangs: ['ts'] },
  revision: 1,
  writable: true,
}
const fakeForm = {
  getSnapshot: () => CONFIG_SNAPSHOT,
  subscribe: () => () => {},
  set: async () => true,
}
const getCalls = []
const whileServedCalls = []
const fakeConfigForms = {
  get(id) { getCalls.push(id); return fakeForm },
  whileServed(namespaces, register) { whileServedCalls.push({ namespaces, register }); register(); return () => {} },
}
const loaded = []
globalThis.window = { __ModuleLoader__: { load(spec) { loaded.push(spec) } } }
try {
  copyFileSync(new URL('./client.js', root), new URL('./client.copy.mjs', import.meta.url))
  await import(new URL('./client.copy.mjs', import.meta.url).href)
} finally {
  delete globalThis.window
}
assert.equal(loaded.length, 1, 'the client module registers exactly one loader entry')
const mod = loaded[0].factory((name) => (name === 'react' ? reactStub : undefined))
assert.deepEqual(mod.inject, ['slots', 'locale'])

const registrations = []
mod.apply({
  effect(fn) { fn() },
  inject(deps, cb) { if (deps.includes('configForms')) cb(fakeConfigForms) },
  locale: { register: () => () => {} },
  slots: {
    inject(key, cb) { cb(); return () => {} },
    register(def, comp) { registrations.push({ def, comp }) },
  },
})
assert.deepEqual(getCalls, ['dsh-code-lens'], 'the client mirrors the loader-entry-id namespace')

const fence = registrations.find(({ def }) => def.id === 'dsh-code-lens/wrap')
assert.ok(fence, 'fence layer registered')
assert.equal(fence.def.name, 'conversation.chat.markdown.fence')
assert.equal(fence.def.order, -10)
assert.equal(fence.def.locale, 'code-lens')
assert.deepEqual(fence.def.inject(), { hooks: { codeLens: fakeForm } }, 'fence layer receives the live form')

assert.equal(whileServedCalls.length, 1)
assert.deepEqual(whileServedCalls[0].namespaces, ['dsh-code-lens'])
const rows = registrations.filter(({ def }) => def.name === 'settings.general.group.display.item')
assert.deepEqual(rows.map(({ def }) => def.id), ['code-lens-threshold', 'code-lens-gutter', 'code-lens-excluded'])
assert.deepEqual(rows.map(({ def }) => def.order), [40, 41, 42])
for (const { def } of rows) {
  const injected = def.inject()
  assert.equal(injected.hooks.codeLens, fakeForm)
  assert.equal(typeof Object.values(injected).find((value) => typeof value === 'function'), 'function')
}

// 6. planLens decision matrix.
const { planLens, parseMeta, snapConfig } = mod.__test
const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n')
assert.equal(planLens({ lang: 'ts', code: lines(40), streaming: false }).fold, false, 'at threshold: no fold')
assert.equal(planLens({ lang: 'ts', code: lines(41), streaming: false }).fold, true, 'past threshold: fold')
assert.equal(planLens({ lang: 'ts', code: lines(100), streaming: true }).fold, false, 'streaming never folds')
assert.equal(planLens({ lang: 'math', code: lines(100), streaming: false }).fold, false, 'math excluded')
assert.equal(planLens({ lang: 'action-card', code: lines(100), streaming: false }).fold, false, 'action-card excluded')
assert.equal(planLens({ lang: 'ts', code: `${lines(10)}\n`, streaming: false }).lineCount, 10, 'trailing newline is not a line')
assert.equal(planLens({ lang: 'TS', code: lines(100), streaming: false }).fold, true, 'lang match is case-insensitive')
assert.equal(planLens({ lang: 'diff', code: lines(100), streaming: false }).fold, true, 'diff folds')
assert.equal(planLens({}).fold, false, 'degenerate fence never folds')
assert.equal(planLens({ lang: 'ts', code: lines(200), streaming: false }, { thresholdLines: 300 }).fold, false, 'config threshold raises the bar')
assert.equal(planLens({ lang: 'ts', code: lines(200), streaming: false }, { thresholdLines: 150 }).fold, true, 'config threshold lowers the bar')
assert.equal(planLens({ lang: 'ts', code: lines(80), streaming: false }, { excludedLangs: ['ts'] }).fold, false, 'config exclusion list applies')

// 6b. Meta chip resolution: title= wins with quotes stripped, otherwise the meta shows verbatim.
assert.equal(parseMeta('title=train.py'), 'train.py')
assert.equal(parseMeta('title="a b.ts" lang=ts'), 'a b.ts')
assert.equal(parseMeta("title='x.ts'"), 'x.ts')
assert.equal(parseMeta('foo=bar'), 'foo=bar', 'non-title meta shows verbatim')
assert.equal(parseMeta('   '), undefined)
assert.equal(parseMeta(undefined), undefined)
assert.equal(planLens({ lang: 'ts', code: lines(10), meta: 'title=train.py' }).metaChip, 'train.py')
assert.equal(planLens({ lang: 'ts', code: lines(10) }).metaChip, undefined)

// 6c. Gutter eligibility and snapshot normalization.
assert.equal(planLens({ lang: 'diff', code: lines(10) }).gutter, false)
assert.equal(planLens({ lang: 'patch', code: lines(10) }).gutter, false)
assert.equal(planLens({ lang: 'ts', code: lines(10) }).gutter, true)
assert.equal(planLens({ lang: 'ts', code: '' }).gutter, false)
assert.equal(planLens({ lang: 'math', code: lines(10) }).gutter, false)
assert.deepEqual(snapConfig(undefined), { thresholdLines: 40, gutterDefault: false, excludedLangs: [] }, 'missing snapshot falls back to defaults')
assert.deepEqual(snapConfig({ status: 'unavailable' }).thresholdLines, 40)
assert.deepEqual(snapConfig(CONFIG_SNAPSHOT).thresholdLines, 100, 'ready snapshot supplies the configured values')
assert.deepEqual(snapConfig(CONFIG_SNAPSHOT).gutterDefault, true)
assert.deepEqual(snapConfig(CONFIG_SNAPSHOT).excludedLangs, ['ts'])

// 7. Layer render contract (defaults: no settings hook passed).
const { comp } = fence
const marker = { $$marker: 'host-block' }
const t = (key, params) => (key === 'fold.expand' ? `expand ${params.lines}` : key)
const foldedOut = comp({ lang: 'ts', code: lines(80), streaming: false, children: marker, t })
assert.notEqual(foldedOut, marker, 'foldable fence gains a wrapper')
assert.ok(foldedOut.props['data-cl-folded'], 'folded by default')
const kids = foldedOut.props.children
const body = kids.find((k) => k?.$$type === 'div' && k.props.className === 'cl-body')
assert.ok(body, 'clip container present')
assert.equal(body.props.children, marker, 'the host block renders exactly once inside the body')
const button = kids.find((k) => k?.$$type === 'button')
assert.equal(button.props['aria-expanded'], false)
assert.equal(button.props.children, 'expand 80', 'folded label carries the line count')
assert.ok(kids.some((k) => k?.$$type === 'style'), 'component-local styles ride the wrapper')
const bareOut = comp({ lang: 'ts', code: lines(10), streaming: false, children: marker, t })
assert.equal(bareOut, marker, 'non-foldable fence: zero added DOM (bare children identity)')
const streamingOut = comp({ lang: 'ts', code: lines(80), streaming: true, children: marker, t })
assert.equal(streamingOut, marker, 'streaming fence: zero added DOM')
assert.ok(!String(foldedOut.props.className).includes('cl-linenum'), 'gutter starts off without the setting')
assert.equal(foldedOut.props.style['--cl-ln-width'], '2ch', 'gutter width follows the line count digits')

// 7b. Config-aware layer behavior: the settings hook changes the decisions.
const withConfig = (sel) => sel(CONFIG_SNAPSHOT)
assert.equal(
  comp({ lang: 'ts', code: lines(45), streaming: false, children: marker, t, useCodeLens: withConfig }),
  marker,
  'configured threshold 100 keeps a 45-line block bare',
)
assert.equal(
  comp({ lang: 'ts', code: lines(80), streaming: false, children: marker, t, useCodeLens: withConfig }),
  marker,
  'configured exclusion of ts keeps an 80-line block bare',
)
const gutterOut = comp({ lang: 'python', code: lines(120), streaming: false, children: marker, t, useCodeLens: withConfig })
assert.ok(String(gutterOut.props.className).includes('cl-linenum'), 'gutterDefault true starts the gutter on')

// 7c. Meta-only short block: chip renders, no folding controls, host block still exactly once.
const metaOut = comp({ lang: 'ts', code: lines(10), streaming: false, meta: 'title=train.py', children: marker, t })
assert.notEqual(metaOut, marker, 'meta-bearing block gains the chip wrapper')
assert.ok(!metaOut.props['data-cl-folded'], 'meta alone does not fold')
const mkids = metaOut.props.children
const metaRow = mkids.find((k) => k?.$$type === 'div' && k.props.className === 'cl-meta')
assert.ok(metaRow, 'meta chip row present')
assert.equal(metaRow.props.children.props.children, 'train.py')
assert.ok(!mkids.some((k) => k?.$$type === 'button'), 'meta-only block offers no folding controls')
assert.equal(mkids.find((k) => k?.$$type === 'div' && k.props.className === 'cl-body').props.children, marker, 'host block still rendered exactly once')

// 7d. Settings rows render their controls from the mirrored snapshot.
const thresholdOut = rows.find(({ def }) => def.id === 'code-lens-threshold').comp({
  useCodeLens: withConfig, setThreshold: () => {}, t,
})
const select = thresholdOut.props.children.find((k) => k?.$$type === 'select')
assert.ok(select, 'threshold row renders a selector')
assert.equal(select.props.value, '40', 'unset threshold fields render the built-in default option')
const gutterRowOut = rows.find(({ def }) => def.id === 'code-lens-gutter').comp({
  useCodeLens: withConfig, setGutterDefault: () => {}, t,
})
const switchButton = gutterRowOut.props.children.find((k) => k?.$$type === 'button')
assert.equal(switchButton.props['aria-checked'], true, 'gutter row reflects the configured default')
const excludedOut = rows.find(({ def }) => def.id === 'code-lens-excluded').comp({
  useCodeLens: withConfig, setExcludedLangs: () => {}, t,
})
const input = excludedOut.props.children.find((k) => k?.$$type === 'input')
assert.equal(input.props.value, 'ts', 'excluded row mirrors the configured languages')

// 8. Host half: the settings namespace contract.
copyFileSync(new URL('./index.js', root), new URL('./host.copy.mjs', import.meta.url))
const host = await import(new URL('./host.copy.mjs', import.meta.url).href)
assert.equal(host.name, 'code-lens', 'plugin name doubles as the settings namespace')
assert.equal(typeof host.apply, 'function')
assert.deepEqual(Object.keys(host.Config.fields ?? {}), ['thresholdLines', 'gutterDefault', 'excludedLangs'])

console.log('dsh-code-lens smoke: 8 groups passed')
