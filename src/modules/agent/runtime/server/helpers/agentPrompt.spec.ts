import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StablePageContext } from '../../shared/types'
import type { ResolvedSkill } from '../skills/types'
import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import type {
  SystemPromptDefinition,
  SystemPromptTool,
} from '../system-prompts/types'
import { buildSystemPrompt } from './agentPrompt'

const build = vi.hoisted(() => ({ systemPrompts: [] as unknown[] }))

vi.mock('#blokkli-build/agent-server', () => ({
  debugPrompt: false,
  get systemPrompts() {
    return build.systemPrompts
  },
}))

const pageContext: StablePageContext = {
  entityType: 'node',
  entityUuid: '1',
  entityBundle: 'page',
  bundleLabel: 'Page',
  itemEntityType: 'paragraph',
  bundles: [],
  interfaceLanguage: 'de',
  fragments: [],
  entityContentFields: [],
  entityParagraphFields: [],
  sourceLanguage: 'de',
}

const tools: SystemPromptTool[] = [
  {
    name: 'search_text',
    description: 'Searches the page.',
    category: 'query',
    modes: [],
    deferred: true,
  },
]

const skills: ResolvedSkill[] = [
  {
    name: 'searching',
    // In the user's language, and written from the page.
    label: 'Suchen',
    englishLabel: 'Searching',
    description: 'How to search the page.',
    content: 'This page is a page.',
    tools: ['search_text'],
  },
]

/** A section that says its id. */
const section = (
  id: string,
  weight: number,
  scope?: SystemPromptDefinition['scope'],
) => ({ id, title: id.toUpperCase(), weight, scope, getPrompt: () => id })

function prompt(sections: unknown[], input: { skills?: ResolvedSkill[] } = {}) {
  build.systemPrompts = sections
  return buildSystemPrompt({ pageContext, tools, skills, ...input })
}

/** Which blocks end a part that the provider can cache. */
const hints = (result: ReturnType<typeof buildSystemPrompt>) =>
  result.blocks.map((block) => [
    block.text.split('\n')[0],
    block.cacheHint ?? null,
  ])

describe('buildSystemPrompt', () => {
  beforeEach(() => {
    build.systemPrompts = []
  })

  // A part that more conversations share stands before one that fewer
  // share: a request's beginning is all that the provider's cache reads.
  it("puts the site's sections first, then the list of skills, then the page type's, then the page's", () => {
    const { sections } = prompt([
      section('page-late', 20, 'page'),
      section('type', 9000, 'pageType'),
      section('skills', 900, 'skills'),
      section('site-late', 9000, 'site'),
      // A section that doesn't say is the page's.
      section('page-early', 10),
      section('site-early', 0, 'site'),
    ])

    expect(sections.map((s) => [s.id, s.scope])).toEqual([
      ['site-early', 'site'],
      ['site-late', 'site'],
      ['skills', 'skills'],
      ['type', 'pageType'],
      ['page-early', 'page'],
      ['page-late', 'page'],
    ])
  })

  // A request may have four hints, and its last message has one. So the
  // page's own sections, which no other page reads, stand after the last
  // hint here: they are cached with the messages.
  it('ends every scope that pages share with a part to cache, for an hour', () => {
    expect(
      hints(
        prompt([
          section('a', 1, 'site'),
          section('b', 2, 'site'),
          section('c', 1, 'skills'),
          section('d', 1, 'pageType'),
          section('e', 2, 'pageType'),
          section('f', 1, 'page'),
          section('g', 2),
        ]),
      ),
    ).toEqual([
      ['## A', null],
      // What every conversation of the site begins with.
      ['## B', '1h'],
      // What the pages with these skills share.
      ['## C', '1h'],
      ['## D', null],
      // What the pages of this type share.
      ['## E', '1h'],
      // This page's own.
      ['## F', null],
      ['## G', null],
    ])
  })

  it('has no part to cache for a scope without a section', () => {
    expect(
      hints(
        prompt([
          section('a', 1, 'site'),
          // It returns nothing: the page has no skills.
          { ...section('c', 1, 'skills'), getPrompt: () => null },
          section('d', 1, 'pageType'),
        ]),
      ),
    ).toEqual([
      ['## A', '1h'],
      ['## D', '1h'],
    ])
    // Nor for the page's own sections alone.
    expect(hints(prompt([section('d', 1)]))).toEqual([['## D', null]])
  })

  // The types keep a section from reading more than its scope has. This
  // keeps a section written in JavaScript, or one that casts, from it.
  it('gives a section what its scope is written from, and nothing else', () => {
    const seen: Record<string, object> = {}
    const keep = (id: string) => (context: object) => {
      seen[id] = context
      return id
    }
    prompt([
      { ...section('a', 1, 'site'), getPrompt: keep('site') },
      { ...section('b', 1, 'skills'), getPrompt: keep('skills') },
      { ...section('c', 1, 'pageType'), getPrompt: keep('pageType') },
      { ...section('d', 1, 'page'), getPrompt: keep('page') },
      { ...section('e', 2), getPrompt: keep('none') },
    ])

    expect(seen.site).toEqual({ tools, isDebugMode: false })
    // A skill as the list names it: without its text, which is written
    // from the page, and with its English label.
    expect(seen.skills).toEqual({
      tools,
      isDebugMode: false,
      skills: [
        {
          name: 'searching',
          label: 'Searching',
          description: 'How to search the page.',
          tools: ['search_text'],
        },
      ],
    })
    // The page's type without what names the one page: its UUID, and the
    // language it was written in.
    const { entityUuid, sourceLanguage, ...ofType } = pageContext
    expect(entityUuid).toBe('1')
    expect(sourceLanguage).toBe('de')
    expect(seen.pageType).toEqual({ ...seen.skills, pageContext: ofType })
    expect(seen.page).toEqual({ ...seen.skills, pageContext })
    expect(seen.none).toEqual(seen.page)
  })

  it('leaves out a section that returns nothing, and a heading without a title', () => {
    const { blocks, sections } = prompt([
      { ...section('a', 1, 'site'), title: '' },
      { ...section('b', 2, 'site'), getPrompt: () => '  ' },
    ])
    expect(blocks).toEqual([{ text: 'a', cacheHint: '1h' }])
    expect(sections).toEqual([
      { id: 'a', name: '', content: 'a', scope: 'site' },
    ])
  })

  // Checked by the compiler, not by the test: the server's typecheck reads
  // this file, and a directive that nothing needs is an error.
  it("types a section's context by its scope", () => {
    const definitions = [
      defineBlokkliAgentSystemPrompt({
        id: 'site',
        title: 'Site',
        weight: 0,
        scope: 'site',
        getPrompt: (context) => context.tools.map((tool) => tool.name).join(),
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'site-page',
        title: 'Site',
        weight: 0,
        scope: 'site',
        // @ts-expect-error A section of the site has no page.
        getPrompt: (context) => context.pageContext.entityBundle,
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'site-skills',
        title: 'Site',
        weight: 0,
        scope: 'site',
        // @ts-expect-error Nor the page's skills.
        getPrompt: (context) => context.skills.length.toString(),
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'skills',
        title: 'Skills',
        weight: 0,
        scope: 'skills',
        getPrompt: (context) => context.skills.map((s) => s.label).join(),
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'skills-page',
        title: 'Skills',
        weight: 0,
        scope: 'skills',
        // @ts-expect-error The list of skills has no page.
        getPrompt: (context) => context.pageContext.entityBundle,
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'type',
        title: 'Type',
        weight: 0,
        scope: 'pageType',
        getPrompt: (context) =>
          context.pageContext.entityBundle + context.skills.length,
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'type-page',
        title: 'Type',
        weight: 0,
        scope: 'pageType',
        // @ts-expect-error A page type's section doesn't know which page.
        getPrompt: (context) => context.pageContext.entityUuid,
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'page',
        title: 'Page',
        weight: 0,
        scope: 'page',
        getPrompt: (context) =>
          context.pageContext.entityBundle + context.pageContext.entityUuid,
      }),
      defineBlokkliAgentSystemPrompt({
        id: 'unscoped',
        title: 'Page',
        weight: 0,
        getPrompt: (context) =>
          context.pageContext.entityBundle + context.skills.length,
      }),
    ]
    expect(definitions).toHaveLength(9)
  })
})
