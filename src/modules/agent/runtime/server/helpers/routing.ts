import { provider, models } from '#blokkli-build/agent-server'
import { createUsageTurn } from './models'
import { logRefusal } from './refusal'
import { languageCode } from './language'
import {
  asSentence,
  formatItem,
  formatToolGroups,
} from '../system-prompts/helpers'
import type { CacheLifetime } from '../system-prompts/types'
import type { ResolvedSkill } from '../skills/types'
import type {
  AgentModelDefinition,
  ServerToolMetadata,
  UsageTurn,
} from '../../shared/types'

export type RoutingResult = {
  skills: string[]
  tools: string[]
  /**
   * The language the user wrote the message in, as a code ("en"), where the
   * message shows one.
   */
  language?: string
  usage?: UsageTurn
}

/** What the routing reads of one of the page's tools. */
export type RoutingTool = Pick<
  ServerToolMetadata,
  'name' | 'description' | 'summary' | 'category' | 'lazy'
>

/**
 * Resolve the routing model from the models array.
 * Uses the model with `routing: true`, or falls back to the default model.
 */
function getRoutingModel(): AgentModelDefinition | null {
  if (!models.length) return null
  return (
    models.find((m) => m.routing) ||
    models.find((m) => m.isDefault) ||
    models[0]!
  )
}

/**
 * The tools the routing never loads: what they return comes with the message
 * that is routed.
 *
 * The selection is a note of every message of the user, and a message
 * without it means that nothing was selected. "Make this shorter" makes the
 * routing model pick the tool that reads the selection, and the
 * conversation's model then calls what was loaded for it: a request for what
 * it already has. The model can still load the tool itself, to see what is
 * selected after its own changes.
 */
const COMES_WITH_THE_MESSAGE = new Set(['get_selected_paragraphs'])

/**
 * The tools the routing never loads since the assistant has no use for them
 * at a conversation's start.
 *
 * The routing picked find_paragraphs whenever a message named a paragraph by
 * a word (9 of 87 answers in the model test's check of 2026-12-27), and no
 * conversation of any run called it: the assistant finds such a paragraph
 * with the structure, a search or the page's content. A pick is about 540
 * tokens of definition, in the conversation from then on. The assistant can
 * still load the tool, to list paragraphs by a type or an option's value.
 *
 * mark_translations_up_to_date clears a mark that is the user's to clear, so
 * the assistant takes it only once the user asks for it. The routing picked
 * it for a message that asked for a new translation of an outdated one (one
 * answer of three in the check of 2026-12-29), and the assistant calls what
 * was loaded for its message. It loads the tool itself when the user asks.
 */
const LEFT_TO_THE_ASSISTANT = new Set([
  'find_paragraphs',
  'mark_translations_up_to_date',
])

/**
 * How long the provider keeps the routing's system prompt. It's the same for
 * every first message on pages with the same skills and tools, and an editor
 * starts a conversation whenever they come to the next task: an hour keeps
 * it between those, five minutes wouldn't.
 */
const LISTS_LIFETIME: CacheLifetime = '1h'

/**
 * The output a routing request may have. The model's thinking counts, and an
 * answer names what it picks: 700 tokens at most in the model test's check,
 * 370 in the median. An answer that is cut off is lost whole.
 */
const MAX_OUTPUT_TOKENS = 2048

const ROUTE_TOOL = 'route_prompt'

/** What the routing model is there for, and what a pick costs. */
const TASK = `You prepare a conversation with the assistant of blökkli, an editor for the pages of a website. A page is built of paragraphs: texts, images, accordions, tables and other blocks, some of them inside others. The assistant reads and changes the page with tools, and follows skills: guidelines for a kind of task.

You get a user's first message, and with it a note that says what is selected in the editor: the types of the selected paragraphs, or that nothing is selected. You don't answer the message. You pick the skills and tools the assistant needs for it, so that it starts with them loaded.

What you pick is put into the conversation and read again with every step of it. What you leave out, the assistant loads itself when it needs it, which takes it one more step. So pick what the task needs, not what it might touch.`

/** What needs no pick, since the conversation's model starts with it. */
const KNOWN = `Before it reads anything, the assistant knows:

- the page's type and title, its fields for paragraphs, and the paragraph types each field takes;
- the selected paragraphs, by type and UUID, without their texts.`

/**
 * How to pick. A change to these words, or to the ones above, is checked
 * with the model: the model test's routing check asks the routing about
 * every case, and its report compares the picks with what a run's
 * conversations then called.
 */
const RULES = `## How to pick

- Pick for the task the message names, not for every way to do it. One tool to read the page with is enough: the one whose line fits what the message is about. Don't pick several that would find the same thing.
- "This", "that" or "these" in a message that names nothing else mean the selected paragraphs, whose UUIDs the assistant has: a task about them needs no tool that finds paragraphs. With nothing selected, they mean the page, or the user forgot to select and the assistant has to ask: no tool reads a paragraph that isn't known.
- Pick a tool that changes the page only for a change the message asks for.
- Pick a skill only when the message asks for the kind of task its line names. A word that both have is no reason.
- Don't guess what is on the page. A pick that depends on what a paragraph turns out to be is the assistant's to make, once it has read the page. The types of the selected paragraphs are no guess: pick a skill whose line names such a type when the task is about that paragraph.
- A skill loads the tools its line names. Don't pick those as well.
- Pick nothing for a greeting, a question about the assistant, or a message that has nothing to do with the page or the website.`

const LANGUAGE =
  'Also name the language the user writes in. The assistant will talk to the user in it, whatever language the page is in.'

function byName(a: { name: string }, b: { name: string }): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

/**
 * A skill's line: when the assistant loads it, and the tools that come with
 * it, of those that would have to be loaded.
 */
function skillLine(skill: ResolvedSkill, toLoad: Set<string>): string {
  const tools = (skill.tools ?? []).filter((name) => toLoad.has(name))
  const line = formatItem({
    id: skill.name,
    description: asSentence(skill.description),
  })
  return tools.length ? `${line} Loads ${tools.join(', ')}.` : line
}

/**
 * The routing's system prompt: the same for every message, so that the
 * provider's cache has it. Nothing of the message or of the page's state
 * belongs here.
 */
function systemPrompt(
  skills: ResolvedSkill[],
  toLoad: RoutingTool[],
  always: RoutingTool[],
): string {
  const names = new Set(toLoad.map((tool) => tool.name))
  const has = always.length
    ? `The assistant always has: ${always.map((tool) => tool.name).join(', ')}.`
    : null

  return [
    TASK,
    ['## What needs no pick', has, KNOWN].filter(Boolean).join('\n\n'),
    skills.length
      ? [
          '## Skills',
          'A line says when the assistant loads the skill: "you" is the assistant.',
          skills.map((skill) => skillLine(skill, names)).join('\n'),
        ].join('\n\n')
      : null,
    toLoad.length
      ? ['## Tools', ...formatToolGroups(toLoad)].join('\n\n')
      : null,
    skills.length || toLoad.length ? RULES : null,
    `${LANGUAGE}\n\nAnswer with one call of ${ROUTE_TOOL}, and with nothing else.`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/**
 * Pre-process the user's prompt to determine which skills and lazy tools
 * should be pre-loaded before the main agent loop, and which language the
 * user writes in: the agent talks to them in it.
 *
 * A request of its own to a small model. Its system prompt has the skills and
 * the tools of the page (`tools`: all of them, the ones that are always
 * loaded too), its only message is what the user wrote, with what the editor
 * says is selected (`selection`, the text of `selectedTypesNote`) as a note
 * after it: a provider sends a note apart from the user's words.
 *
 * Returns null when routing is not configured, on error, and when the model
 * gave no answer.
 */
export async function preprocessPrompt(
  apiKey: string,
  prompt: string,
  resolvedSkills: ResolvedSkill[],
  tools: RoutingTool[],
  selection?: string | null,
  signal?: AbortSignal,
): Promise<RoutingResult | null> {
  const routingModelDef = getRoutingModel()
  if (!routingModelDef) return null

  // Sorted, so that the request begins the same whatever order the editor
  // names its tools in.
  const toLoad = tools
    .filter(
      (tool) =>
        tool.lazy &&
        !COMES_WITH_THE_MESSAGE.has(tool.name) &&
        !LEFT_TO_THE_ASSISTANT.has(tool.name),
    )
    .sort(byName)
  const always = tools.filter((tool) => !tool.lazy).sort(byName)
  const skillNames = resolvedSkills.map((s) => s.name)
  const toolNames = toLoad.map((t) => t.name)

  // Build the routing tool with enum constraints for valid names
  const properties: Record<string, unknown> = {}
  const required: string[] = []

  if (skillNames.length > 0) {
    properties['skills'] = {
      type: 'array',
      items: { type: 'string', enum: skillNames },
      description: 'The skills to load. Empty when the message needs none.',
    }
    required.push('skills')
  }

  if (toolNames.length > 0) {
    properties['tools'] = {
      type: 'array',
      items: { type: 'string', enum: toolNames },
      description:
        'The tools to load, without those a picked skill loads. Empty when the message needs none.',
    }
    required.push('tools')
  }

  // Asked of a small model here, and named to the conversation's model: left
  // to infer it, that one follows the page's texts, which fill its context.
  properties['language'] = {
    type: 'string',
    description:
      'The language the user wrote their message in, as an ISO 639-1 code ("en", "de", "fr"). Go by the user\'s own words: not by a word, a name or a text of the page that they quote, and not by what they attach (<attachment>). An empty string when their own words show no language.',
  }
  required.push('language')

  const routeTool = {
    name: ROUTE_TOOL,
    description:
      "What to load for the user's message, and the language the user writes in.",
    input_schema: {
      type: 'object' as const,
      properties,
      required,
    },
  }

  const capabilities = provider.capabilities(routingModelDef.name)

  try {
    let toolInput: unknown
    let usage: UsageTurn | undefined
    let stopReason: string | undefined

    const stream = provider.createStream(
      { apiKey, model: routingModelDef.name },
      {
        systemPrompt: [
          {
            text: systemPrompt(resolvedSkills, toLoad, always),
            cacheHint: LISTS_LIFETIME,
          },
        ],
        messages: [
          {
            role: 'user',
            content: selection
              ? [
                  { type: 'text', text: prompt },
                  { type: 'note', text: selection },
                ]
              : prompt,
          },
        ],
        tools: [routeTool],
        maxTokens: MAX_OUTPUT_TOKENS,
        // No call is forced: the system prompt's last sentence asks for it.
        // A forced call has no thinking, and the model then picks by
        // likeness (the skill for compositions for any section). Thinking
        // takes it a second more, before a conversation's first reply.
        //
        // The lowest effort: a pick, not a piece of work, and `medium` picked
        // the same in the model test's check. Not the effort the project set
        // for the model, which is for its conversations.
        ...(capabilities.effort ? { effort: 'low' as const } : {}),
        signal,
      },
    )

    for await (const event of stream) {
      if (signal?.aborted) return null

      if (event.type === 'block') {
        if (event.block.type === 'tool_use' && !event.malformed) {
          toolInput = event.block.input
        }
      } else if (event.type === 'message_end') {
        usage = createUsageTurn(event, routingModelDef) ?? usage
        stopReason = event.stop_reason
        // Nothing is loaded then, as for any response without an answer.
        if (event.stop_reason === 'refusal') {
          logRefusal('routing', routingModelDef.name, event.refusalCategory)
        }
      } else if (event.type === 'error') {
        console.warn('[blokkli:agent] Routing error:', event.error.message)
        return null
      }
    }

    // Nothing is loaded ahead then, and the agent talks in the language of
    // the editor's interface.
    if (!toolInput) {
      console.warn(
        '[blokkli:agent] Routing got no answer. The response ended with:',
        stopReason,
      )
      return null
    }

    const parsed = toolInput as {
      skills?: string[]
      tools?: string[]
      language?: unknown
    }

    // Validate against known names
    const validSkills = new Set(skillNames)
    const validTools = new Set(toolNames)

    return {
      skills: (parsed.skills ?? []).filter((s) => validSkills.has(s)),
      tools: (parsed.tools ?? []).filter((t) => validTools.has(t)),
      language:
        typeof parsed.language === 'string'
          ? languageCode(parsed.language)
          : undefined,
      usage,
    }
  } catch (error) {
    console.warn(
      '[blokkli:agent] Routing failed:',
      error instanceof Error ? error.message : error,
    )
    return null
  }
}
