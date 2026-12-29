import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'

/**
 * Bootstrap the two stub packages the plugin under test imports. They are
 * written into .smoke/node_modules on every run (gitignored), so the harness
 * works with plain Node anywhere — including CI — without a DSH installation.
 */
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
    '  array: () => node(),',
    '  boolean: () => node(),',
    '}',
    '',
  ].join('\n'),
  '@deepseek-ai/dsh-tools/package.json':
    '{"name":"@deepseek-ai/dsh-tools","version":"0.3.0-rc.5-stub","type":"module","main":"index.js"}',
  '@deepseek-ai/dsh-tools/index.js': 'export const RUN_CODE_NAME = "run_code"\n',
}
for (const [relPath, content] of Object.entries(STUBS)) {
  const target = new URL(relPath, STUB_DIR)
  mkdirSync(new URL('.', target), { recursive: true })
  writeFileSync(target, content)
}

// The plugin under test is the REAL source one level up; copy it beside this
// harness so its bare imports resolve against the stubs above. Regenerated on
// every run (gitignored), so the tested copy can never drift from the source.
copyFileSync(new URL('../index.js', import.meta.url), new URL('./index.js', import.meta.url))

const plugin = await import('./index.js')

function makeCtx(config, approvalPolicy = undefined) {
  const listeners = {}
  const ctx = {
    on(name, fn, opts) { (listeners[name] ??= []).push({ fn, opts }); return () => {} },
    approval: { overrideOf: () => approvalPolicy },
    // Minimal face of the V4 settings-route block: today's assertions cover
    // the guard and masking listeners only, so the injected sub-context just
    // lets apply() complete against the real source and sinks the route.
    inject(deps, fn) {
      if (!Array.isArray(deps) || !deps.includes('settings') || !deps.includes('webServer')) return
      fn({
        effect: (register) => { if (typeof register === 'function') register() },
        settings: { writable: true, describe: () => [], update: async () => {} },
        webServer: { register: (route) => { (listeners['webServer/route'] ??= []).push(route) } },
      })
    },
  }
  plugin.apply(ctx, config)
  return listeners
}
const call = (l, exec, next = async () => ({ isError: false, value: {}, content: [] })) => l[0].fn(exec, next)
const agent = { session: {} }

// 1. pre-execute: bash reading id_rsa -> ask
let l = makeCtx({})
let d = await call(l['tools/pre-execute'], { name: 'bash', arguments: { command: 'cat ~/.ssh/id_rsa' }, agent, signal: undefined }, async () => { throw new Error('should not dispatch') })
assert.equal(d.kind, 'ask'); assert.match(d.reason, /id_rsa/); assert.ok(d.displayReason.zh && d.displayReason.en)

// 2. allowlist passes through
d = await call(l['tools/pre-execute'], { name: 'read', arguments: { file_path: '/p/.env.example' }, agent }, async () => 'dispatched')
assert.equal(d, 'dispatched')

// 3. run_code outer skipped
d = await call(l['tools/pre-execute'], { name: 'run_code', arguments: { code: 'cat .env' }, agent }, async () => 'dispatched')
assert.equal(d, 'dispatched')

// 4. never policy + allow action -> pass
l = makeCtx({}, 'never')
d = await call(l['tools/pre-execute'], { name: 'read', arguments: { file_path: '/p/.env' }, agent }, async () => 'dispatched')
assert.equal(d, 'dispatched')

// 5. never policy + deny action -> deny
l = makeCtx({ neverPolicyAction: 'deny' }, 'never')
d = await call(l['tools/pre-execute'], { name: 'read', arguments: { file_path: '/p/.env' }, agent }, async () => 'dispatched')
assert.equal(d.kind, 'deny'); assert.equal(d.info.code, 'SECRET_FIREWALL_DENIED')

// 6. readGuard=deny
l = makeCtx({ readGuard: 'deny' })
d = await call(l['tools/pre-execute'], { name: 'bash', arguments: { command: 'echo --env-file=.env' }, agent }, async () => 'dispatched')
assert.equal(d.kind, 'deny')

// 7. masking masks content text
l = makeCtx({})
const secretResult = {
  isError: false,
  value: { env: 'OPENAI_API_KEY=supersecretvalue12345678' },
  content: [{ type: 'text', text: 'Bearer abcdefghijklmnopqrstuvwxyz123456' }],
}
const masked = await call(l['tools/execute'], { name: 'bash', arguments: {}, agent }, async () => secretResult)
assert.equal(masked.content[0].text, 'Bearer [REDACTED:bearer-token]')
assert.equal(masked.value.env, 'OPENAI_API_KEY=[REDACTED:env-secret]')
// original result object untouched (frozen safety)
assert.match(secretResult.value.env, /supersecret/)

// 8. unchanged result keeps reference
const clean = { isError: false, value: { n: 1 }, content: [{ type: 'text', text: 'hello world' }] }
assert.equal(await call(l['tools/execute'], { name: 'read', arguments: {}, agent }, async () => clean), clean)

// 9. more pattern kinds
const multi = 'key sk-abcdef0123456789abcdef12, tok ghp_' + 'A'.repeat(36) + ', google AIza' + ('0123456789abcdefghij' + '0123456789abcde') + ', jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
const m2 = await call(l['tools/execute'], { name: 'bash', arguments: {}, agent }, async () => ({ isError: false, value: {}, content: [{ type: 'text', text: multi }] }))
const out = m2.content[0].text
assert.match(out, /\[REDACTED:api-key\]/)
assert.match(out, /\[REDACTED:github-token\]/)
assert.match(out, /\[REDACTED:google-api-key\]/)
assert.match(out, /\[REDACTED:jwt\]/)
assert.doesNotMatch(out, /ghp_|AIza|eyJ|sk-/)

// 10. private key block
const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIB\nabc\n-----END RSA PRIVATE KEY-----'
const m3 = await call(l['tools/execute'], { name: 'bash', arguments: {}, agent }, async () => ({ isError: false, value: {}, content: [{ type: 'text', text: pem }] }))
assert.equal(m3.content[0].text, '[REDACTED:private-key]')

// 11. masking disabled -> results pass through unmasked (listener stays registered, gates live)
l = makeCtx({ masking: false })
const passUnmasked = await call(l['tools/execute'], { name: 'bash', arguments: {}, agent }, async () => ({
  isError: false, value: {}, content: [{ type: 'text', text: 'OPENAI_API_KEY=supersecretvalue12345678' }],
}))
assert.equal(passUnmasked.content[0].text, 'OPENAI_API_KEY=supersecretvalue12345678')

// 12. ptc-dispatch-log mask
l = makeCtx({})
const blocks = await l['tools/ptc-dispatch-log'][0].fn({}, async () => [{ type: 'text', text: 'PASSWORD: hunter2hunter2hunter2' }])
assert.match(blocks[0].text, /\[REDACTED:env-secret\]/)

// 13. grep-style env scan still gated for bash tokens
d = await call(l['tools/pre-execute'], { name: 'bash', arguments: { command: 'export $(cat .env | xargs)' }, agent }, async () => 'dispatched')
assert.equal(d.kind, 'ask')

console.log('all smoke tests passed')

// ===== V2: agent/pre-step message masking =====
// 14. masks step messages and preserves other decision fields
l = makeCtx({})
assert.ok(l['agent/pre-step'], 'pre-step listener registered')
const frozenMessage = Object.freeze({
  role: 'user',
  source: { kind: 'user' },
  content: Object.freeze([{ type: 'text', text: 'use OPENAI_API_KEY=supersecretvalue12345678 please' }]),
})
const decision = { kind: 'enter', messages: [frozenMessage], startsRequestSeries: true }
const d2 = await l['agent/pre-step'][0].fn({}, async () => decision)
assert.equal(d2.kind, 'enter')
assert.equal(d2.startsRequestSeries, true, 'spread preserves decision fields')
assert.match(d2.messages[0].content[0].text, /\[REDACTED:env-secret\]/)
assert.doesNotMatch(d2.messages[0].content[0].text, /supersecretvalue/)
// original frozen message untouched
assert.match(frozenMessage.content[0].text, /supersecretvalue/)

// 15. reject decision passes through unchanged
const rejectDecision = { kind: 'reject' }
assert.equal(await l['agent/pre-step'][0].fn({}, async () => rejectDecision), rejectDecision)

// 16. clean decision keeps identity
const cleanDecision = { kind: 'enter', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] }
assert.equal(await l['agent/pre-step'][0].fn({}, async () => cleanDecision), cleanDecision)

// 17. maskMessages=false -> pre-step decision passes through unchanged
l = makeCtx({ maskMessages: false })
const passthroughDecision = { kind: 'enter', messages: [{ role: 'user', content: [{ type: 'text', text: 'OPENAI_API_KEY=supersecretvalue12345678' }] }] }
assert.equal(await l['agent/pre-step'][0].fn({}, async () => passthroughDecision), passthroughDecision)

console.log('V2 smoke tests passed')

// ===== V3: maskAllowPaths exemption =====
// 18. exempt path -> result keeps real values
l = makeCtx({ maskAllowPaths: ['.env'] })
const exemptResult = {
  isError: false,
  value: { out: 'DEMO_API_KEY=sk-fake1234567890abcdef1234' },
  content: [{ type: 'text', text: 'DEMO_TOKEN=ghp_FAKEFAKEFAKEFAKEFAKEFAKEFAKE' }],
}
const passthrough = await call(l['tools/execute'], { name: 'bash', arguments: { command: 'cat .env' }, agent }, async () => exemptResult)
assert.equal(passthrough, exemptResult, 'exempt call returns the original result reference')
assert.match(passthrough.content[0].text, /ghp_FAKEFAKEFAKE/)

// 19. non-exempt call in the same config -> still masked
const stillMasked = await call(l['tools/execute'], { name: 'bash', arguments: { command: 'cat config.yaml' }, agent }, async () => ({
  isError: false, value: {}, content: [{ type: 'text', text: 'OPENAI_API_KEY=supersecretvalue12345678' }],
}))
assert.match(stillMasked.content[0].text, /\[REDACTED:env-secret\]/)

// 20. exemption does not silence the read guard (ask still returned)
d = await call(l['tools/pre-execute'], { name: 'read', arguments: { file_path: '/p/.env' }, agent }, async () => 'dispatched')
assert.equal(d.kind, 'ask', 'maskAllowPaths does not bypass the read guard')

// 21. default config (no exemption) -> masked (regression guard)
l = makeCtx({})
const defaultMasked = await call(l['tools/execute'], { name: 'bash', arguments: { command: 'cat .env' }, agent }, async () => ({
  isError: false, value: {}, content: [{ type: 'text', text: 'DEMO_TOKEN=ghp_FAKEFAKEFAKEFAKEFAKEFAKEFAKE' }],
}))
assert.match(defaultMasked.content[0].text, /\[REDACTED:github-token\]/)

console.log('V3 smoke tests passed')

// ===== V4: volatile live config refs =====

// 22. config values delivered as reactive refs (.get()) are read per dispatch
const liveListeners = (() => {
  const listeners = {}
  const holder = { masking: true }
  const config = {
    readGuard: { get: () => 'ask' },
    neverPolicyAction: { get: () => 'allow' },
    masking: { get: () => holder.masking },
    maskMessages: { get: () => true },
    maskAllowPaths: { get: () => [] },
    sensitivePaths: { get: () => plugin.DEFAULT_SENSITIVE_PATHS },
    allowPaths: { get: () => plugin.DEFAULT_ALLOW_PATHS },
    extraPatterns: { get: () => [] },
  }
  const ctx = {
    on(n, fn) { (listeners[n] ??= []).push({ fn }); return () => {} },
    approval: { overrideOf: () => undefined },
    inject(deps, fn) { /* V4 settings-route block: sink it, same as makeCtx above */ },
  }
  plugin.apply(ctx, config)
  return { listeners, holder }
})()
const SECRET_LINE = 'OPENAI_API_' + 'KEY=supersecret' + 'value12345678'
const liveMasked = await call(liveListeners.listeners['tools/execute'], { name: 'bash', arguments: {}, agent }, async () => ({
  isError: false, value: {}, content: [{ type: 'text', text: SECRET_LINE }],
}))
assert.match(liveMasked.content[0].text, /\[REDACTED:env-secret\]/)
liveListeners.holder.masking = false
const liveUnmasked = await call(liveListeners.listeners['tools/execute'], { name: 'bash', arguments: {}, agent }, async () => ({
  isError: false, value: {}, content: [{ type: 'text', text: SECRET_LINE }],
}))
assert.equal(liveUnmasked.content[0].text, SECRET_LINE, 'live flip disables masking without re-apply')

console.log('V4 smoke tests passed')
