import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

/**
 * dsh-code-lens smoke harness.
 *
 * Groups 1–4 pin the static contracts (manifest, patch, client source shape,
 * locale parity). Group 5 boots the REAL client module against stub module
 * tables — React replaced by a structural fake — and pins the registrations
 * (fence layer + four settings rows) and the store's graceful degradation
 * when no route is reachable (plain Node has no document.baseURI). Groups
 * 6–7 pin the decision matrix and render contract, including settings-aware
 * behavior through the shared store. Group 8 boots the REAL host half and
 * pins the authenticated settings route. Real interaction is verified in the
 * running Harness (T5/T10).
 */
const root = new URL('../', import.meta.url)
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

// 1. Manifest: bundle patch, client surface, locale only (no configForms dependency).
const manifest = JSON.parse(read('package.json'))
assert.equal(manifest.name, 'dsh-code-lens')
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(manifest.dsh?.client?.platform, 'web')
assert.deepEqual(
  manifest.dsh?.client?.inject,
  ['@deepseek-ai/dsh-client-ui-conversation', '@deepseek-ai/dsh-client-locale'],
  'the client module stays activatable without settings-only services',
)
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
assert.match(clientSource, /code-lens\/api\/settings/, 'the client reads its own authenticated route')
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

// 5. Boot the real client module. React is a structural fake; the settings
// store is the module's own (its load degrades to `unavailable` here, since
// plain Node has no document.baseURI to build a route URL from).
const reactStub = {
  // React semantics: children land inside props (single child unwrapped).
  createElement(type, props = {}, ...kids) {
    const merged = kids.length === 0 ? props : { ...props, children: kids.length === 1 ? kids[0] : kids }
    return { $$type: type, props: merged }
  },
  useState(init) { return [typeof init === 'function' ? init() : init, () => {}] },
  useId() { return 'cl-smoke-0' },
  useEffect(fn) { return fn() },
  useRef(init) { return { current: init } },
  useLayoutEffect(fn) { return fn() },
  useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
}
const loaded = []
globalThis.window = {
  __ModuleLoader__: { load(spec) { loaded.push(spec) } },
  addEventListener() {},
  removeEventListener() {},
}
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
  locale: { register: () => () => {} },
  slots: {
    inject(key, cb) { cb(); return () => {} },
    register(def, comp) { registrations.push({ def, comp }) },
  },
})

const fence = registrations.find(({ def }) => def.id === 'dsh-code-lens/wrap')
assert.ok(fence, 'fence layer registered')
assert.equal(fence.def.name, 'conversation.chat.markdown.fence')
assert.equal(fence.def.order, -10)
assert.equal(fence.def.locale, 'code-lens')

const rows = registrations.filter(({ def }) => def.name === 'settings.general.group.display.item')
assert.deepEqual(rows.map(({ def }) => def.id),
  ['code-lens-threshold', 'code-lens-gutter', 'code-lens-excluded', 'code-lens-status'])

const selectionAction = registrations.find(({ def }) => def.id === 'code-lens-copy-fence')
assert.ok(selectionAction, 'selection pill action registered')
assert.equal(selectionAction.def.name, 'conversation.chat.selection-actions')
const overlay = registrations.find(({ def }) => def.id === 'dsh-code-lens:fullscreen')
assert.ok(overlay, 'fullscreen overlay registered')
assert.equal(overlay.def.name, 'shell.overlay')

// The store degrades gracefully without a reachable route (plain Node here).
await new Promise((resolve) => setTimeout(resolve, 20))
const { settingsStore } = mod.__test
assert.equal(settingsStore.getSnapshot().status, 'unavailable', 'unreachable route degrades to unavailable')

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

// 7. Layer render contract (defaults: store is unavailable here).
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

// 7b. Settings-aware layer behavior through the shared store.
const READY = { status: 'ready', value: { thresholdLines: 100, gutterDefault: true, excludedLangs: ['ts'] }, revision: 1, writable: true }
settingsStore.update(READY)
assert.equal(
  comp({ lang: 'ts', code: lines(45), streaming: false, children: marker, t }),
  marker,
  'configured threshold 100 keeps a 45-line block bare',
)
assert.equal(
  comp({ lang: 'ts', code: lines(80), streaming: false, children: marker, t }),
  marker,
  'configured exclusion of ts keeps an 80-line block bare',
)
const gutterOut = comp({ lang: 'python', code: lines(120), streaming: false, children: marker, t })
assert.ok(String(gutterOut.props.className).includes('cl-linenum'), 'gutterDefault true starts the gutter on')
const excludedMetaOut = comp({ lang: 'ts', code: lines(80), streaming: false, meta: 'title=train.py', children: marker, t })
assert.ok(!excludedMetaOut.props['data-cl-folded'], 'excluded languages keep the block unfolded')
assert.ok(excludedMetaOut.props.children.some((k) => k?.$$type === 'div' && k.props.className === 'cl-meta'), 'the meta chip still applies to excluded blocks')
settingsStore.update({ status: 'loading', value: undefined, revision: undefined, writable: false })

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

// 7d. Settings rows render their controls from the shared store.
settingsStore.update({ status: 'ready', value: { thresholdLines: 60, gutterDefault: true, excludedLangs: ['ts'] }, revision: 2, writable: true })
const thresholdOut = rows.find(({ def }) => def.id === 'code-lens-threshold').comp({ t })
const select = thresholdOut.props.children.find((k) => k?.$$type === 'select')
assert.ok(select, 'threshold row renders a selector')
assert.equal(select.props.value, '60', 'the selector mirrors the configured threshold')
const gutterRowOut = rows.find(({ def }) => def.id === 'code-lens-gutter').comp({ t })
const switchButton = gutterRowOut.props.children.find((k) => k?.$$type === 'button')
assert.equal(switchButton.props['aria-checked'], true, 'gutter row reflects the configured default')
const excludedOut = rows.find(({ def }) => def.id === 'code-lens-excluded').comp({ t })
const input = excludedOut.props.children.find((k) => k?.$$type === 'input')
assert.equal(input.props.value, 'ts', 'excluded row mirrors the configured languages')
const statusOut = rows.find(({ def }) => def.id === 'code-lens-status').comp({ t })
assert.equal(statusOut, null, 'ready store renders no status note')
settingsStore.update({ status: 'unavailable', value: undefined, revision: undefined, writable: false })
const statusDown = rows.find(({ def }) => def.id === 'code-lens-status').comp({ t })
const statusKids = Array.isArray(statusDown.props.children) ? statusDown.props.children : [statusDown.props.children]
assert.equal(statusKids[1], 'settings.unavailable', 'unavailable store renders the status note (the fake t passes the key through)')

// 7e. Folding memory (V4c): content-keyed, survives remounts, capped.
const { fenceKey, rememberExpanded, expandedMemory, EXPANDED_MEMORY_CAP } = mod.__test
const memKey = fenceKey('ts', lines(80))
rememberExpanded(memKey, true)
assert.equal(expandedMemory.get(memKey), true)
const remembered = comp({ lang: 'ts', code: lines(80), streaming: false, children: marker, t })
assert.ok(!remembered.props['data-cl-folded'], 'a remembered expanded fence stays expanded across remounts')
rememberExpanded(memKey, false)
assert.equal(expandedMemory.has(memKey), false)
const collapsedAgain = comp({ lang: 'ts', code: lines(80), streaming: false, children: marker, t })
assert.ok(collapsedAgain.props['data-cl-folded'], 'a forgotten fence folds again')
for (let i = 0; i < EXPANDED_MEMORY_CAP + 5; i++) rememberExpanded(`k${i}`, true)
assert.ok(expandedMemory.size <= EXPANDED_MEMORY_CAP, 'the memory map is capped')
expandedMemory.clear()

// 7f. Selection pill action (V4a): writes the fenced selection, consumes it.
const clipWrites = []
Object.defineProperty(globalThis, 'navigator', {
  value: { clipboard: { writeText: async (text) => { clipWrites.push(text) } } },
  configurable: true,
})
const selElement = selectionAction.comp({ readText: () => 'hello world', clearSelection: () => {}, dismiss: () => {}, t })
assert.equal(selElement.props.children, 'copyFence', 'the pill action renders its label (the fake t passes the key through)')
selElement.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 10))
assert.deepEqual(clipWrites, ['```markdown\nhello world\n```'])
const selElement2 = selectionAction.comp({ readText: () => null, clearSelection: () => {}, dismiss: () => {}, t })
selElement2.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 10))
assert.equal(clipWrites.length, 1, 'an empty selection writes nothing')

// 7g. Fullscreen viewer (V4b): opens with the fence body, closes back to null.
const fullscreenStore = mod.__test.fullscreenStore
fullscreenStore.open('python', lines(5))
const overlayOut = overlay.comp({ t })
assert.ok(String(overlayOut.props.className).includes('cl-fs-backdrop'), 'the viewer renders a backdrop when open')
const backdropKids = Array.isArray(overlayOut.props.children) ? overlayOut.props.children : [overlayOut.props.children]
const card = backdropKids.find((k) => k?.$$type === 'div' && k.props.className === 'cl-fs-card')
assert.ok(card, 'viewer card present')
assert.equal(card.props.children[0].props.children[0].props.children, 'python', 'viewer header carries the fence language')
assert.match(card.props.children[1].props.children.props.children, /line 5/, 'viewer body shows the fence code')
fullscreenStore.close()
assert.equal(overlay.comp({ t }), null, 'closed viewer renders nothing')

// 8. Host half: the settings namespace and the authenticated route.
copyFileSync(new URL('./index.js', root), new URL('./host.copy.mjs', import.meta.url))
const host = await import(new URL('./host.copy.mjs', import.meta.url).href)
assert.equal(host.name, 'code-lens', 'plugin name')
assert.equal(host.SETTINGS_NS, 'dsh-code-lens', 'settings namespace doubles as the patch insert id')
assert.deepEqual(Object.keys(host.Config.fields ?? {}), ['thresholdLines', 'gutterDefault', 'excludedLangs'])
const routes = []
host.apply({
  inject(deps, cb) {
    if (deps.includes('settings') && deps.includes('webServer')) {
      cb({
        effect(fn) { fn() },
        settings: { writable: true, describe: () => [], update: async () => {} },
        webServer: { register: (route) => routes.push(route) },
      })
    }
  },
})
assert.equal(routes.length, 1, 'exactly one settings route registered')
assert.equal(routes[0].path, '/code-lens/api')
assert.equal(routes[0].auth, 'required')
assert.equal(routes[0].kind, 'prefix')

console.log('dsh-code-lens smoke: 8 groups passed')
