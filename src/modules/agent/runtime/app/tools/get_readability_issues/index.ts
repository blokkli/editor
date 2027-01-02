import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { runReadabilityAnalysis } from '../readability'

const issueSchema = z.object({
  text: z.string(),
  impact: z.string().optional(),
  score: z.number().optional(),
})

const fieldResultSchema = z.object({
  issues: z.array(issueSchema),
})

export const paramsSchema = z.object({
  uuids: z
    .array(z.string())
    .optional()
    .describe(
      'Optional list of paragraph UUIDs to return results for. If omitted, returns results for all paragraphs.',
    ),
})

export const resultSchema = z.record(
  z.string(),
  z.record(z.string(), fieldResultSchema),
)

type Result = z.infer<typeof resultSchema>

export default defineBlokkliAgentTool({
  name: 'get_readability_issues',
  // For the fix: a review reads get_page_issues, which has every check's
  // findings, these in brief. What a review reads with is said once, in
  // get_all_page_content's line: said here, the routing also picked the
  // page's read for a fix of hard texts.
  summary: 'Find the texts of the page that are hard to read.',
  description:
    'Run all readability analyzers against the full page. Returns an object keyed by paragraph UUID and field name, with a list of issues for each field. Each issue contains the flagged text segment, impact, and scores. Only the flagged segments are returned: a field can hold more text than its issues show. To fix what it finds, give the fields to delegate_text_rewrite with the template fix_readability.',
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  requiredAdapterMethods: ['getAnalyzers'],
  isAvailable: (app) => app.readability.isAvailable.value,
  label($t) {
    return $t('aiAgentAnalyzeContentRunning', 'Analyzing content', {
      more: true,
    })
  },
  paramsSchema,
  resultSchema,
  async execute(ctx, params) {
    const { $t } = ctx.app

    const allResults: Result = await runReadabilityAnalysis(ctx.app)

    const result: Result = params.uuids
      ? Object.fromEntries(
          Object.entries(allResults).filter(([uuid]) =>
            params.uuids!.some(
              (selected) =>
                selected === uuid || ctx.app.state.isChildOf(uuid, selected),
            ),
          ),
        )
      : allResults

    let issueCount = 0
    for (const fields of Object.values(result)) {
      for (const field of Object.values(fields)) {
        issueCount += field.issues.length
      }
    }

    return {
      label:
        issueCount === 1
          ? $t('aiAgentAnalyzeContentDoneOne', 'Analyzed 1 result')
          : $t('aiAgentAnalyzeContentDone', 'Analyzed @count results').replace(
              '@count',
              String(issueCount),
            ),
      result,
    }
  },
})
