import { describe, expect, it } from 'vitest'
import type { BlokkliApp } from '#blokkli/editor/types/app'
import type { ReadabilityAnalysisResult } from '#blokkli/editor/features/analyze/readability/types'
import { runReadabilityAnalysisForValues } from './readability'

function appWith(analysis: ReadabilityAnalysisResult): BlokkliApp {
  return {
    readability: { analyzeFieldValues: async () => analysis },
  } as unknown as BlokkliApp
}

const chunk = (text: string, score: number, band: 'easy' | 'ok' | 'hard') => ({
  text,
  html: text,
  score,
  band,
  impact: 'serious' as const,
})

describe('the readability result for the agent', () => {
  it("has a field's flagged chunks, and not its whole text beside them", async () => {
    const result = await runReadabilityAnalysisForValues(
      appWith({
        'p1/field_text': {
          rawValue: '<p>Easy one.</p><p>Hard one.</p><p>Could be simpler.</p>',
          fieldType: 'markup',
          chunks: [
            chunk('Easy one.', 6, 'easy'),
            chunk('Hard one.', 21, 'hard'),
            chunk('Could be simpler.', 16, 'ok'),
          ],
        },
      }),
      [],
    )

    expect(result).toEqual({
      p1: {
        field_text: {
          issues: [
            { text: 'Hard one.', impact: 'serious', score: 21 },
            { text: 'Could be simpler.', impact: 'serious', score: 16 },
          ],
        },
      },
    })
  })

  it('leaves out a field without a flagged chunk', async () => {
    const result = await runReadabilityAnalysisForValues(
      appWith({
        'p1/field_text': {
          rawValue: '<p>Easy one.</p>',
          fieldType: 'markup',
          chunks: [chunk('Easy one.', 6, 'easy')],
        },
      }),
      [],
    )
    expect(result).toEqual({})
  })
})
