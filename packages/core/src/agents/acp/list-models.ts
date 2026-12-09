import { z } from 'zod'
import type { AcpModel } from './acp-schema'
import { AcpOptionValue } from './acp-schema'

// The model listing Antumi's own bridges answer (antumi/list_models): each model carries the
// reasoning levels it takes. A bridge has no session open, so its config options have no
// currentValue, which the session config schema requires; this reader fills it in rather than
// dropping the whole listing.
const ListedConfig = z.looseObject({
  id: z.string(),
  category: z.string().optional(),
  name: z.string(),
  currentValue: z.string().optional(),
  options: z.array(z.union([AcpOptionValue, z.looseObject({ group: z.string(), options: z.array(AcpOptionValue) })])).catch([])
})

const Listed = z.object({
  models: z.array(z.object({
    value: z.string(),
    name: z.string(),
    contextWindow: z.number().nullable().optional(),
    costRate: z.string().nullable().optional(),
    configOptions: z.array(ListedConfig).catch([])
  }))
})

export function parseAntumiModels(result: unknown): AcpModel[] | null {
  const parsed = Listed.safeParse(result)
  if (!parsed.success) return null
  return parsed.data.models.map((model) => ({
    ...model,
    configOptions: model.configOptions.map((config) => ({ ...config, currentValue: config.currentValue ?? '' }))
  }))
}
