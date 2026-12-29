/** Host half of dsh-code-lens: the settings namespace plus an own authenticated settings route. */
import z from '@deepseek-ai/schemastery'

/** Cordis plugin name. */
export const name = 'code-lens'

/** Services the settings route needs: the mirror it reads and the HTTP carrier it registers on. */
export const inject = ['settings', 'webServer']

/**
 * Plugin configuration. Every field is volatile: the client reads the live
 * values on each decision, so a settings write applies without a restart.
 * The settings namespace is the PATCH INSERT ID (`dsh-code-lens`), which the
 * settings service derives from `entry.options.id`.
 */
export const Config = z.object({
  /** Settled blocks beyond this line count fold. */
  thresholdLines: z.number().default(40).volatile(),
  /** Show the line-number gutter when a folded block expands. */
  gutterDefault: z.boolean().default(false).volatile(),
  /** Languages whose fences never fold (lowercase language words). */
  excludedLangs: z.array(z.string()).default([]).volatile(),
})

/** The settings namespace served to the client: the patch insert id. */
export const SETTINGS_NS = 'dsh-code-lens'

/**
 * Own authenticated HTTP route over the settings service (the firewall V4
 * pattern). The client does NOT declare the remote/remote.settings injects —
 * several client surfaces do not carry that service, and a failed inject
 * deactivates the whole client module.
 * @param ctx - the mounting plugin context.
 * @param config - the validated plugin configuration (volatile references).
 */
export function apply(ctx, config) {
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
      path: '/code-lens/api',
      handler: async (req, res) => {
        const method = new URL(req.url ?? '/', 'http://dsh.internal').pathname
          .slice('/code-lens/api/'.length)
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
    }), 'code-lens: settings route')
  })
}
