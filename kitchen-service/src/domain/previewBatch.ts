import {
  assessBatch,
  emptyMarketEvidence,
  PREVIEW_DRAWS,
  type BatchAssessment,
  type MarketEvidence,
  type PreviewBestEffort,
  type PreviewBottleneck,
  type PreviewRecipe,
} from './batchRisk.js'
import type { InventorySnapshot } from './pickRecipe.js'
import type { Recipe } from './types.js'

export { PREVIEW_DRAWS }
export type { BatchAssessment, PreviewBestEffort, PreviewBottleneck, PreviewRecipe }

/** Stock-only preview. Prefer assessBatch when market evidence is available. */
export type PreviewBatch = BatchAssessment

export function previewBatch(input: {
  recipes: Recipe[]
  inventory: InventorySnapshot
  count: number
  evidence?: MarketEvidence
  random?: () => number
}): PreviewBatch {
  return assessBatch({
    recipes: input.recipes,
    inventory: input.inventory,
    count: input.count,
    evidence: input.evidence ?? emptyMarketEvidence(),
    random: input.random,
  })
}
