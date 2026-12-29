/** Host half of dsh-code-lens: the settings namespace the client mirror reads. */
import z from '@deepseek-ai/schemastery'

/** Cordis plugin name. The settings namespace the client reads via configForms is the PATCH INSERT ID (dsh-code-lens), not this name. */
export const name = 'code-lens'

/**
 * Plugin configuration. Every field is volatile: the client reads the live
 * mirror on each dispatch, so a settings write applies without a restart.
 * No custom transport needed — the settings provider serves this namespace
 * and the client writes through `configForms` (`remote:settings` rides on
 * the PROVIDING fiber, not ours).
 */
export const Config = z.object({
  /** Settled blocks beyond this line count fold. */
  thresholdLines: z.number().default(40).volatile(),
  /** Show the line-number gutter when a folded block expands. */
  gutterDefault: z.boolean().default(false).volatile(),
  /** Languages whose fences never fold (lowercase language words). */
  excludedLangs: z.array(z.string()).default([]).volatile(),
})

/** No host-side listeners: the config mirror and the client own everything. */
export function apply() {}
