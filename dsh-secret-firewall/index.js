/**
 * Secret firewall for DeepSeek Harness.
 *
 * Defenses over the tool pipeline and step intake:
 *
 * - `tools/pre-execute` (prepended): before the `read` tool and the `bash` /
 *   `pwsh` shells dispatch, their arguments are tokenized and matched against
 *   the configured sensitive-path patterns; a match asks the user (default)
 *   or denies, per `readGuard`. The outer `run_code` program call is skipped.
 * - `tools/execute` (wrapping): every normalized tool result has its text
 *   blocks, JSON value, error message, meta, and deferred contexts masked
 *   against built-in and custom secret patterns before the result enters the
 *   session.
 * - `tools/ptc-dispatch-log`: the durable log copy of a `run_code`
 *   sub-dispatch outcome is masked with the same patterns.
 * - `agent/pre-step`: messages entering each step are masked before they are
 *   appended to the session log, so the durable log and every later request
 *   derived from it carry the masked text. Already-committed history is never
 *   rewritten; until compaction folds it away, older events stay as written.
 *
 * @module dsh-secret-firewall
 */

import z from '@deepseek-ai/schemastery'
import { RUN_CODE_NAME } from '@deepseek-ai/dsh-tools'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'secret-firewall'

/** Host services this plugin requires. */
export const inject = ['approval']

/** Default sensitive-path patterns (wildcards, matched case-insensitively). */
export const DEFAULT_SENSITIVE_PATHS = [
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  '*.ppk',
  '*.p12',
  '*.pfx',
  '*.jks',
  '*.keystore',
  'id_rsa*',
  'id_ed25519*',
  'id_ecdsa*',
  'credentials.json',
  'service-account*.json',
  '.npmrc',
  '.netrc',
  '.git-credentials',
  '.aws/credentials',
  '.docker/config.json',
  'secrets',
  'secrets/*',
  '*.secret',
]

/** Default allow-list patterns, checked before the sensitive list. */
export const DEFAULT_ALLOW_PATHS = [
  '.env.example',
  '.env.sample',
  '.env.template',
  '*.example',
  '*.sample',
  '*.template',
  '*.pub',
]

const DEFAULT_CONFIG = {
  readGuard: 'ask',
  neverPolicyAction: 'allow',
  masking: true,
  maskMessages: true,
  maskAllowPaths: [],
  sensitivePaths: DEFAULT_SENSITIVE_PATHS,
  allowPaths: DEFAULT_ALLOW_PATHS,
  extraPatterns: [],
}

/** Plugin configuration schema. */
export const Config = z.object({
  /** Action when a tool call touches a sensitive path: ask, deny, or off. */
  readGuard: z.union(['ask', 'deny', 'off']).default('ask').volatile(),
  /** What a sensitive-path call does when the session approval policy is `never`. */
  neverPolicyAction: z.union(['allow', 'deny']).default('allow').volatile(),
  /** Mask recognized secrets in tool results before they enter the session. */
  masking: z.boolean().default(true).volatile(),
  /** Mask secret-shaped text in messages entering each step, at log write time. */
  maskMessages: z.boolean().default(true).volatile(),
  /**
   * Paths whose tool results are exempt from masking: when a tool call's
   * arguments reference one of these wildcard patterns, its result keeps the
   * real values. The read guard still applies independently.
   */
  maskAllowPaths: z.array(z.string()).default([]).volatile(),
  /** Sensitive-path wildcard patterns for the read guard. */
  sensitivePaths: z.array(z.string()).default(DEFAULT_SENSITIVE_PATHS).volatile(),
  /** Allow-list wildcard patterns checked before `sensitivePaths`. */
  allowPaths: z.array(z.string()).default(DEFAULT_ALLOW_PATHS).volatile(),
  /** Additional JS regular-expression sources masked as `[REDACTED:custom]`. */
  extraPatterns: z.array(z.string()).default([]).volatile(),
})

/** Structured error name persisted for every final guard denial. */
const DENIED_ERROR_NAME = 'SecretFirewallDeniedError'
/** Structured error code persisted for every final guard denial. */
const DENIED_ERROR_CODE = 'SECRET_FIREWALL_DENIED'

/** Settings namespace: this bundle's patch mounts the entry with this id. */
const SETTINGS_NS = 'secret-firewall'

/** Tools whose arguments the read guard tokenizes for sensitive paths. */
const PATH_TOOLS = new Set(['read', 'bash', 'pwsh'])

/**
 * Built-in secret patterns. `replace` prefixes the replacement to keep a
 * prefix (such as `Bearer ` or the env key) visible; the redaction marker is
 * appended to it.
 */
const BUILTIN_SECRET_PATTERNS = [
  {
    kind: 'private-key',
    regex: /-----BEGIN[A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END[A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  {
    kind: 'private-key',
    regex: /-----BEGIN[A-Z ]*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  { kind: 'aws-access-key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  {
    kind: 'github-token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{22,}/g,
  },
  { kind: 'gitlab-token', regex: /\bglpat-[A-Za-z0-9_-]{15,}/g },
  { kind: 'slack-token', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'google-api-key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  {
    kind: 'jwt',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  },
  { kind: 'api-key', regex: /\bsk-[A-Za-z0-9_-]{16,}/g },
  {
    kind: 'bearer-token',
    regex: /(\bBearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi,
    replace: '$1',
  },
  {
    kind: 'env-secret',
    regex: /(^|[^\w])([A-Z0-9_]*?(?:KEY|TOKEN|SECRETS?|PASSWORDS?|PASSWD|CREDENTIALS?)[A-Z0-9_]*)(\s*[=:]\s*["']?)[A-Za-z0-9+/_=-]{16,}/g,
    replace: '$1$2$3',
  },
  {
    kind: 'env-secret',
    regex: /("[A-Za-z0-9_]*?(?:key|token|secret|password|passwd|credential)[A-Za-z0-9_]*"\s*:\s*")([^"[\]]{16,})(")/gi,
    replace: '$1$3',
  },
]

/** Compile one wildcard path pattern into an anchored, case-insensitive regex. */
function compilePathPattern(raw) {
  const escaped = raw
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
  return new RegExp(`^${escaped}$`, 'i')
}

/** Compile a wildcard path list, skipping empty entries. */
function compilePaths(list) {
  const out = []
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string' || raw === '') continue
    out.push(compilePathPattern(raw))
  }
  return out
}

/** Compile the masking pattern list: built-ins plus validated user patterns. */
function compileSecretPatterns(config) {
  const patterns = BUILTIN_SECRET_PATTERNS.map(pattern => ({ ...pattern }))
  for (const source of Array.isArray(config.extraPatterns) ? config.extraPatterns : []) {
    if (typeof source !== 'string' || source === '') continue
    try {
      patterns.push({ kind: 'custom', regex: new RegExp(source, 'g') })
    } catch {
      console.warn(`secret-firewall: ignoring invalid extra pattern: ${source}`)
    }
  }
  return patterns
}

/** Collect every string reachable in a lossless-JSON argument value. */
function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) for (const item of value) collectStrings(item, out)
  else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collectStrings(item, out)
  }
  return out
}

/** Path-shaped candidates one token is matched against. */
function pathCandidates(token) {
  const base = token.slice(token.lastIndexOf('/') + 1)
  const segments = token.split('/')
  const lastTwo = segments.slice(-2).join('/')
  return [...new Set([token, base, lastTwo])]
}

/** Whether one token matches any compiled path pattern. */
function matchesAnyPath(token, compiled) {
  for (const candidate of pathCandidates(token)) {
    for (const regex of compiled) {
      if (regex.test(candidate)) return true
    }
  }
  return false
}

/** Path-shaped candidate tokens found in argument strings. */
function* pathTokens(strings) {
  for (const raw of strings) {
    if (typeof raw !== 'string' || raw === '' || raw.length > 8192) continue
    const normalized = raw.replaceAll('\\', '/')
    for (const token of normalized.split(/[\s"'`;|&<>(){}[\],=]+/)) {
      const trimmed = token.replace(/^[-]+/, '')
      if (trimmed === '' || trimmed.length > 4096) continue
      yield trimmed
    }
  }
}

/**
 * Find the first sensitive path token in argument strings. Shell punctuation
 * and option prefixes are stripped so `cat ~/.ssh/id_rsa` and
 * `--env-file=.env` both surface their sensitive token.
 */
function firstSensitiveToken(strings, allowPatterns, sensitivePatterns) {
  for (const token of pathTokens(strings)) {
    if (matchesAnyPath(token, allowPatterns)) continue
    if (matchesAnyPath(token, sensitivePatterns)) return token
  }
  return undefined
}

/** Whether any argument token references a masking-exempt path. */
function isMaskExempt(strings, maskAllowPatterns) {
  for (const token of pathTokens(strings)) {
    if (matchesAnyPath(token, maskAllowPatterns)) return true
  }
  return false
}

/** Replace every recognized secret in one text with a redaction marker. */
function maskText(text, patterns) {
  let out = text
  for (const pattern of patterns) {
    pattern.regex.lastIndex = 0
    out = out.replace(pattern.regex, `${pattern.replace ?? ''}[REDACTED:${pattern.kind}]`)
  }
  return out
}

/** Mask text blocks of one content-block array; same reference when unchanged. */
function maskBlocks(blocks, patterns) {
  if (!Array.isArray(blocks)) return blocks
  let changed = false
  const next = blocks.map((block) => {
    if (
      block !== null && typeof block === 'object'
      && block.type === 'text' && typeof block.text === 'string'
    ) {
      const text = maskText(block.text, patterns)
      if (text !== block.text) {
        changed = true
        return { ...block, text }
      }
    }
    return block
  })
  return changed ? next : blocks
}

/** Deep-mask string leaves of one lossless-JSON value; same reference when unchanged. */
function maskValue(value, patterns) {
  if (typeof value === 'string') return maskText(value, patterns)
  if (Array.isArray(value)) {
    let changed = false
    const next = value.map((item) => {
      const masked = maskValue(item, patterns)
      if (masked !== item) changed = true
      return masked
    })
    return changed ? next : value
  }
  if (value !== null && typeof value === 'object') {
    let changed = false
    const next = {}
    for (const [key, item] of Object.entries(value)) {
      const masked = maskValue(item, patterns)
      if (masked !== item) changed = true
      next[key] = masked
    }
    return changed ? next : value
  }
  return value
}

/** Mask one normalized tool result across value, content, error, meta, and contexts. */
function maskResult(result, patterns) {
  if (result === null || typeof result !== 'object') return result
  let changed = false
  const next = { ...result }

  const content = maskBlocks(result.content, patterns)
  if (content !== result.content) {
    next.content = content
    changed = true
  }

  const value = result.value
  if (typeof value === 'string' || (value !== null && typeof value === 'object')) {
    const masked = maskValue(value, patterns)
    if (masked !== value) {
      next.value = masked
      changed = true
    }
  }

  if (result.error !== null && typeof result.error === 'object' && typeof result.error.message === 'string') {
    const message = maskText(result.error.message, patterns)
    if (message !== result.error.message) {
      next.error = { ...result.error, message }
      changed = true
    }
  }

  const meta = result.meta
  if (typeof meta === 'string' || (meta !== null && typeof meta === 'object')) {
    const masked = maskValue(meta, patterns)
    if (masked !== meta) {
      next.meta = masked
      changed = true
    }
  }

  if (Array.isArray(result.additionalContexts)) {
    let contextsChanged = false
    const contexts = result.additionalContexts.map((message) => {
      if (message === null || typeof message !== 'object') return message
      const maskedContent = maskBlocks(message.content, patterns)
      if (maskedContent === message.content) return message
      contextsChanged = true
      return { ...message, content: maskedContent }
    })
    if (contextsChanged) {
      next.additionalContexts = contexts
      changed = true
    }
  }

  return changed ? next : result
}

/** The localized ask prompt shown by the Client for one sensitive-path call. */
function askDecision(toolName, token) {
  return {
    kind: 'ask',
    reason: `Secret firewall: tool "${toolName}" touches sensitive path "${token}"`,
    displayReason: {
      en: `Secret firewall: "${toolName}" touches sensitive path "${token}". Allow it?`,
      zh: `密钥防火墙：“${toolName}” 触及敏感路径 “${token}”。允许执行吗？`,
    },
  }
}

/** The final denial returned when the guard is configured to deny. */
function denyDecision(toolName, token, why) {
  return {
    kind: 'deny',
    reason: `Secret firewall denied tool "${toolName}" (${why}): sensitive path "${token}"`,
    info: { name: DENIED_ERROR_NAME, code: DENIED_ERROR_CODE },
  }
}

/**
 * Mask text blocks of the messages entering one step. Returns the same array
 * when nothing matched; never mutates the input messages.
 */
function maskStepMessages(messages, patterns) {
  if (!Array.isArray(messages)) return messages
  let changed = false
  const next = messages.map((message) => {
    if (message === null || typeof message !== 'object') return message
    const maskedContent = maskBlocks(message.content, patterns)
    if (maskedContent === message.content) return message
    changed = true
    return { ...message, content: maskedContent }
  })
  return changed ? next : messages
}

/**
 * Read one config field that may be a live volatile reference (`.get()`) or a
 * plain value, falling back when unset.
 */
function readField(field, fallback) {
  if (field !== null && typeof field === 'object' && typeof field.get === 'function') {
    const value = field.get()
    return value === undefined ? fallback : value
  }
  return field === undefined ? fallback : field
}

/**
 * Install the read guard and the masking wrappers. Every field of the config
 * is volatile: listeners read the live values on each dispatch (a settings
 * write takes effect immediately, without a plugin restart) and the compiled
 * pattern sets are memoized against the whole snapshot.
 * @param ctx - the mounting plugin context.
 * @param config - the validated plugin configuration (volatile references).
 */
export function apply(ctx, config) {
  const readConfig = () => ({
    readGuard: readField(config.readGuard, 'ask'),
    neverPolicyAction: readField(config.neverPolicyAction, 'allow'),
    masking: readField(config.masking, true),
    maskMessages: readField(config.maskMessages, true),
    maskAllowPaths: readField(config.maskAllowPaths, []),
    sensitivePaths: readField(config.sensitivePaths, DEFAULT_SENSITIVE_PATHS),
    allowPaths: readField(config.allowPaths, DEFAULT_ALLOW_PATHS),
    extraPatterns: readField(config.extraPatterns, []),
  })

  let memoKey = null
  let memo = null
  const compiled = (cfg) => {
    const key = JSON.stringify([
      cfg.masking, cfg.maskMessages, cfg.readGuard, cfg.neverPolicyAction,
      cfg.maskAllowPaths, cfg.sensitivePaths, cfg.allowPaths, cfg.extraPatterns,
    ])
    if (memoKey !== key) {
      memoKey = key
      memo = {
        secretPatterns: compileSecretPatterns(cfg),
        sensitivePatterns: compilePaths(cfg.sensitivePaths),
        allowPatterns: compilePaths(cfg.allowPaths),
        maskAllowPatterns: compilePaths(cfg.maskAllowPaths),
      }
    }
    return memo
  }

  ctx.on('tools/pre-execute', async (exec, next) => {
    // The outer run_code transport carries a program, not a path argument;
    // its inner calls arrive here as ordinary executions.
    if (exec.parent === undefined && exec.name === RUN_CODE_NAME) return next()
    if (!PATH_TOOLS.has(exec.name)) return next()

    const cfg = readConfig()
    if (cfg.readGuard === 'off') return next()

    const neverPolicy = exec.agent !== undefined
      && ctx.approval.overrideOf(exec.agent.session) === 'never'
    if (neverPolicy && cfg.neverPolicyAction === 'allow') return next()

    const sets = compiled(cfg)
    const token = firstSensitiveToken(collectStrings(exec.arguments), sets.allowPatterns, sets.sensitivePatterns)
    if (token === undefined) return next()

    if (cfg.readGuard === 'deny' || neverPolicy) {
      return denyDecision(exec.name, token, neverPolicy ? 'never policy' : 'readGuard=deny')
    }
    // An agent-less dispatch cannot route the approval; the tools service
    // degrades such asks to a denial, so this stays fail-closed.
    return askDecision(exec.name, token)
  }, { prepend: true })

  ctx.on('tools/execute', async (exec, next) => {
    const cfg = readConfig()
    const sets = compiled(cfg)
    if (!cfg.masking) return next()
    const result = await next()
    // A call referencing an exempt path keeps its real values; the read
    // guard above still decides whether the call may run at all.
    if (sets.maskAllowPatterns.length > 0 && isMaskExempt(collectStrings(exec.arguments), sets.maskAllowPatterns)) {
      return result
    }
    return maskResult(result, sets.secretPatterns)
  })

  ctx.on('tools/ptc-dispatch-log', async (dispatch, next) => {
    if (!readConfig().masking) return next()
    const blocks = await next()
    return maskBlocks(blocks, compiled(readConfig()).secretPatterns)
  })

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision === null || typeof decision !== 'object' || decision.kind !== 'enter') return decision
    const cfg = readConfig()
    if (!cfg.maskMessages) return decision
    const messages = maskStepMessages(decision.messages, compiled(cfg).secretPatterns)
    if (messages === decision.messages) return decision
    // Spreading preserves every other decision field, such as
    // `startsRequestSeries`, for later listeners and the loop.
    return { ...decision, messages }
  }, { prepend: true })

  // Settings page transport: an own authenticated HTTP route over the
  // settings service. The client deliberately does NOT declare the
  // `remote`/`remote.settings` injects — several client surfaces (the
  // desktop shell among them) do not carry that service, and a failed
  // inject deactivates the whole client module, taking the settings
  // section with it.
  ctx.inject(['settings', 'webServer'], (sctx) => {
    const viewOf = () => {
      const descriptor = sctx.settings.describe({ redactSecrets: true }).find((row) => row.ns === SETTINGS_NS)
      if (descriptor === undefined) return undefined
      return {
        value: descriptor.value ?? {},
        revision: descriptor.revision,
        writable: sctx.settings.writable !== false,
      }
    }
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
      path: '/secret-firewall/api',
      handler: async (req, res) => {
        const method = new URL(req.url ?? '/', 'http://dsh.internal').pathname
          .slice('/secret-firewall/api/'.length)
        try {
          if (method === 'settings' && req.method === 'GET') {
            const view = viewOf()
            if (view === undefined) {
              writeJson(res, 404, { ok: false, error: { message: `settings namespace "${SETTINGS_NS}" is not mounted` } })
              return
            }
            writeJson(res, 200, { ok: true, view })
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
            writeJson(res, 200, { ok: true, view: viewOf() })
            return
          }
          writeJson(res, 404, { ok: false, error: { message: 'unknown method' } })
        } catch (error) {
          writeJson(res, 400, { ok: false, error: { message: error instanceof Error ? error.message : String(error) } })
        }
      },
    }), 'secret-firewall: settings route')
  })
}
