import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * V1 harness: the client layer is a bare passthrough, so the smoke suite pins
 * the contracts that must hold before richer features land. T3 (planLens)
 * extends this suite with folding-decision assertions.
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

// 3. Client module: one wildcard fence layer, bare-children passthrough, no DOM escapes.
const client = read('client.js')
assert.match(client, /conversation\.chat\.markdown\.fence/)
assert.match(client, /id:\s*'dsh-code-lens\/wrap'/)
assert.match(client, /props\.children/)
assert.doesNotMatch(client, /document\.body/)
assert.doesNotMatch(client, /querySelector|innerHTML/)

// 4. Locale dictionaries: both languages share one key set and name the detail doc.
const en = JSON.parse(read('locale/en.json'))
const zh = JSON.parse(read('locale/zh.json'))
assert.deepEqual(Object.keys(en), Object.keys(zh))
assert.equal(en.meta.detail, 'docs/DETAIL.md')
assert.ok(zh.meta.title && en.meta.title)

console.log('dsh-code-lens smoke: 4 checks passed')
