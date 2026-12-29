import assert from 'node:assert/strict'
import { copyFileSync, readFileSync } from 'node:fs'

/**
 * dsh-code-lens smoke harness.
 *
 * Groups 1–4 pin the static contracts (manifest, patch, client registration
 * shape, locale parity). Groups 5–7 boot the REAL client module against a
 * stub module table — React replaced by a structural fake — and pin the
 * folding decision matrix plus the layer's render contract: non-foldable
 * fences pass the host block through untouched (bare children identity);
 * foldable ones wrap it exactly once.
 */
const root = new URL('../', import.meta.url)
const read = (rel) => readFileSync(new URL(rel, root), 'utf8')

// 1. Manifest: bundle patch, client surface, and the conversation inject.
const manifest = JSON.parse(read('package.json'))
assert.equal(manifest.name, 'dsh-code-lens')
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(manifest.dsh?.client?.platform, 'web')
assert.ok(manifest.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-ui-conversation'))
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

// 5. Boot the real client module. The module table's react is replaced by a
// structural fake (createElement builds plain objects; useState returns the
// initial value; useId is constant), enough to pin render structure here —
// real interaction is verified in the running Harness (T5).
const reactStub = {
  // React semantics: children land inside props (single child unwrapped).
  createElement(type, props = {}, ...kids) {
    const merged = kids.length === 0 ? props : { ...props, children: kids.length === 1 ? kids[0] : kids }
    return { $$type: type, props: merged }
  },
  useState(init) { return [typeof init === 'function' ? init() : init, () => {}] },
  useId() { return 'cl-smoke-0' },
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

let registered
mod.apply({
  effect(fn) { fn() },
  locale: { register: () => () => {} },
  slots: {
    inject(key, cb) { assert.equal(key, 'conversation.chat.markdown.fence'); cb() },
    register(def, comp) { registered = { def, comp } },
  },
})
assert.equal(registered.def.name, 'conversation.chat.markdown.fence')
assert.equal(registered.def.id, 'dsh-code-lens/wrap')
assert.equal(registered.def.order, -10)
assert.equal(registered.def.locale, 'code-lens')

// 6. planLens decision matrix.
const { planLens, parseMeta } = mod.__test
const lines = (n) => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join('\n')
assert.equal(planLens({ lang: 'ts', code: lines(40), streaming: false }).fold, false, 'at threshold: no fold')
assert.equal(planLens({ lang: 'ts', code: lines(41), streaming: false }).fold, true, 'past threshold: fold')
assert.equal(planLens({ lang: 'ts', code: lines(100), streaming: true }).fold, false, 'streaming never folds')
assert.equal(planLens({ lang: 'math', code: lines(100), streaming: false }).fold, false, 'math excluded')
assert.equal(planLens({ lang: 'action-card', code: lines(100), streaming: false }).fold, false, 'action-card excluded')
assert.equal(planLens({ lang: 'ts', code: `${lines(10)}\n`, streaming: false }).lineCount, 10, 'trailing newline is not a line')
assert.equal(planLens({ lang: 'TS', code: lines(100), streaming: false }).fold, true, 'lang match is case-insensitive')
assert.equal(planLens({ lang: 'diff', code: lines(100), streaming: false }).fold, true, 'diff folds')
assert.equal(planLens({ lang: 'ts', code: lines(200), streaming: false }, { thresholdLines: 300 }).fold, false, 'config threshold raises the bar: 200 lines stay unfolded')
assert.equal(planLens({ lang: 'ts', code: lines(200), streaming: false }, { thresholdLines: 150 }).fold, true, 'config threshold lowers the bar: 200 lines fold')
assert.equal(planLens({}).fold, false, 'degenerate fence never folds')

// 6b. Meta chip resolution: title= wins with quotes stripped, otherwise the meta shows verbatim.
assert.equal(parseMeta('title=train.py'), 'train.py')
assert.equal(parseMeta('title="a b.ts" lang=ts'), 'a b.ts')
assert.equal(parseMeta("title='x.ts'"), 'x.ts')
assert.equal(parseMeta('foo=bar'), 'foo=bar', 'non-title meta shows verbatim')
assert.equal(parseMeta('   '), undefined)
assert.equal(parseMeta(undefined), undefined)
assert.equal(planLens({ lang: 'ts', code: lines(10), meta: 'title=train.py' }).metaChip, 'train.py')
assert.equal(planLens({ lang: 'ts', code: lines(10) }).metaChip, undefined)

// 6c. Gutter eligibility: diff/patch rows keep their own block layout; empty code has no gutter.
assert.equal(planLens({ lang: 'diff', code: lines(10) }).gutter, false)
assert.equal(planLens({ lang: 'patch', code: lines(10) }).gutter, false)
assert.equal(planLens({ lang: 'ts', code: lines(10) }).gutter, true)
assert.equal(planLens({ lang: 'ts', code: '' }).gutter, false)
assert.equal(planLens({ lang: 'math', code: lines(10) }).gutter, false)

// 7. Layer render contract.
const { comp } = registered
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
assert.ok(!String(foldedOut.props.className).includes('cl-linenum'), 'gutter starts off')
assert.equal(foldedOut.props.style['--cl-ln-width'], '2ch', 'gutter width follows the line count digits')

// 7b. Meta-only short block: chip renders, no folding controls, host block still exactly once.
const metaOut = comp({ lang: 'ts', code: lines(10), streaming: false, meta: 'title=train.py', children: marker, t })
assert.notEqual(metaOut, marker, 'meta-bearing block gains the chip wrapper')
assert.ok(!metaOut.props['data-cl-folded'], 'meta alone does not fold')
const mkids = metaOut.props.children
const metaRow = mkids.find((k) => k?.$$type === 'div' && k.props.className === 'cl-meta')
assert.ok(metaRow, 'meta chip row present')
assert.equal(metaRow.props.children.props.children, 'train.py')
assert.ok(!mkids.some((k) => k?.$$type === 'button'), 'meta-only block offers no folding controls')
assert.equal(mkids.find((k) => k?.$$type === 'div' && k.props.className === 'cl-body').props.children, marker, 'host block still rendered exactly once')

console.log('dsh-code-lens smoke: 7 groups + V2 additions passed')
