import { z } from 'zod'
import { defineBlokkliAgentTool } from '#blokkli/agent/app/composables'
import { runPageChecks } from '../../helpers/pageChecks'

const findingSchema = z.object({
  paragraph: z
    .string()
    .optional()
    .describe(
      "The UUID of the paragraph the finding is in. Without it and without a field, the finding is of the page as a whole, or of a part of it that isn't edited here.",
    ),
  field: z
    .string()
    .optional()
    .describe(
      "The field the finding is in: the paragraph's, or the page's own without a paragraph.",
    ),
  text: z
    .string()
    .optional()
    .describe(
      "Which element it is: its first words, or an image's file name. An excerpt, not the field's value.",
    ),
  score: z.number().optional(),
  impact: z
    .string()
    .optional()
    .describe("Only when it differs from the issue's impact."),
  description: z.string().optional(),
  link: z.string().optional().describe('Where the user can fix it.'),
})

const issueSchema = z.object({
  check: z.string(),
  title: z.string(),
  status: z
    .enum(['violation', 'to_review'])
    .describe(
      '"to_review": the check couldn\'t decide, or found something that is only worth a look.',
    ),
  impact: z.string().optional(),
  description: z
    .string()
    .optional()
    .describe(
      "The check's words about all it found. Left out when the issue has only some of the findings (those of `uuids`).",
    ),
  note: z.string().optional().describe('What holds for each of the findings.'),
  findings: z.array(findingSchema),
  more: z
    .number()
    .optional()
    .describe(
      'How many more findings the issue has. Pass `uuids` to get those of some paragraphs.',
    ),
})

export const paramsSchema = z.object({
  uuids: z
    .array(z.string())
    .optional()
    .describe(
      'Paragraph UUIDs: only what is flagged in these paragraphs and in the paragraphs inside them. Without it, the whole page.',
    ),
})

export const resultSchema = z.object({
  checks: z
    .object({
      flagged: z.array(z.string()),
      nothingFlagged: z.array(z.string()),
      failed: z
        .array(z.object({ check: z.string(), reason: z.string() }))
        .optional()
        .describe("Checks that didn't finish: nothing is known of them."),
    })
    .describe('The checks that ran, by their names in the "Analyze" panel.'),
  issues: z.array(issueSchema),
  ignored: z
    .number()
    .optional()
    .describe('Findings the user chose to ignore: left out.'),
})

export default defineBlokkliAgentTool({
  name: 'get_page_issues',
  // A line of the system prompt's list: under 180 characters with its name.
  summary:
    "Run the editor's checks and list what they flag: missing alt texts, the heading structure, validation errors, hard texts. A report, for a review.",
  description:
    'Run the checks of the editor\'s "Analyze" panel on the rendered page and return what they flag. Which checks there are depends on the site: typically what the backend refuses of the page (validation errors), images without an alt text, the heading structure, accessibility rules and texts that are hard to read. ' +
    'Use it for a review of the page, and when the user asks whether something is wrong with it.\n' +
    '`checks` names every check that ran: say of those in `nothingFlagged` that they found nothing, and of no other check. Each finding of an issue names its paragraph and field where it has one, and `text` says which element it is: an excerpt, never a value to write back. What passed and what the user chose to ignore is left out.\n' +
    "It is a report and changes nothing. Much of what it finds is the user's to fix: an image's alt text belongs to the media, and a finding without a paragraph and a field is often in a part of the page that isn't edited here. To make hard texts easier, use the readability skill: `get_readability_issues` has the flagged texts in full, by field.\n" +
    "The editor's interface can disappear for a moment while a check runs.",
  category: 'query',
  lazy: true,
  modes: ['readonly', 'editing', 'translating', 'review'],
  label($t) {
    return $t('aiAgentPageIssuesRunning', 'Checking the page', { more: true })
  },
  paramsSchema,
  resultSchema,
  async execute(ctx, params) {
    const { $t } = ctx.app

    const checks = await runPageChecks(ctx.app, { uuids: params.uuids })
    if (!checks) {
      return {
        error:
          "The checks need the rendered page, and the editor is in its structure view, which doesn't render it. Ask the user to leave the structure view.",
      }
    }
    const report = checks.report

    const count = report.issues.reduce(
      (sum, issue) => sum + issue.findings.length + (issue.more ?? 0),
      0,
    )

    return {
      label:
        count === 0
          ? $t('aiAgentPageIssuesDoneNone', 'Checked the page: nothing flagged')
          : count === 1
            ? $t('aiAgentPageIssuesDoneOne', 'Checked the page: 1 finding')
            : $t(
                'aiAgentPageIssuesDone',
                'Checked the page: @count findings',
              ).replace('@count', String(count)),
      result: report,
    }
  },
})
