import { describe, it, expect, vi } from 'vitest'
import { z } from 'zod'
import type { PageContext, ServerToolMetadata } from '../../shared/types'
import type { ProviderCapabilities } from '../providers/types'
import loadSkills from '../server-tools/load_skills'
import loadTools from '../server-tools/load_tools'
import { defineBlokkliAgentSkill } from '../skills'
import { defineBlokkliAgentSystemPrompt } from '../system-prompts'
import { buildHead } from './requestHead'

vi.mock('#blokkli-build/agent-server', async () => {
  const tools = await import('../default-system-prompts/available-tools')
  return {
    debugPrompt: false,
    skills: [
      {
        name: 'searching',
        label: 'Searching',
        description: 'How to search the page.',
        // What a skill is written from. A bare page has no skills.
        getContents: (context: { entityBundle: string }) =>
          context.entityBundle === 'bare'
            ? null
            : Object.keys(context).sort().join(),
        tools: ['search_text'],
      },
      {
        name: 'reporting',
        label: 'Reporting',
        description: 'How to write news.',
        getContents: (context: { entityBundle: string }) =>
          context.entityBundle === 'news' ? 'Lead with the news.' : null,
      },
      {
        name: 'not-here',
        label: 'Not here',
        description: 'Not for this page.',
        getContents: () => null,
      },
    ],
    systemPrompts: [
      {
        id: 'page',
        title: 'Page',
        weight: 10,
        // What a section is written from.
        getPrompt: (context: { pageContext: object }) =>
          Object.keys(context.pageContext).sort().join(),
      },
      {
        id: 'bundles',
        title: 'Bundles',
        weight: 20,
        getPrompt: (context: { pageContext: { bundles: { id: string }[] } }) =>
          context.pageContext.bundles.map((bundle) => bundle.id).join(),
      },
      tools.default,
      {
        id: 'rules',
        title: 'Rules',
        weight: 500,
        cacheGroup: 'static',
        getPrompt: () => 'Be brief.',
      },
      {
        id: 'role',
        title: 'Role',
        weight: 0,
        cacheGroup: 'static',
        getPrompt: () => 'You edit the page.',
      },
      { id: 'empty', title: 'Empty', weight: 1, getPrompt: () => null },
    ],
  }
})

const clientTools: ServerToolMetadata[] = [
  {
    name: 'write_page',
    description: 'Writes the page.',
    category: 'mutation',
    modes: ['editing', 'translating'],
    paramsSchema: z.object({ text: z.string() }),
  },
  {
    name: 'search_text',
    description: 'Searches the page.',
    category: 'query',
    modes: [],
    paramsSchema: z.object({ query: z.string() }),
    lazy: true,
  },
  {
    name: 'Zoom',
    description: 'Zooms.',
    category: 'query',
    modes: [],
    paramsSchema: z.object({}),
  },
]

const pageContext: PageContext = {
  title: 'Trams',
  entityType: 'node',
  entityUuid: '1',
  entityBundle: 'page',
  bundleLabel: 'Page',
  itemEntityType: 'paragraph',
  bundles: ['title', 'accordion', 'text'].map((id) => ({
    id,
    label: id,
    contentFields: [],
    paragraphFields: [],
  })),
  interfaceLanguage: 'en',
  entityLanguage: 'en',
  isPublished: true,
  editMode: 'editing',
  fragments: [],
  entityContentFields: [],
}

const all: ProviderCapabilities = {
  deferredTools: true,
  systemMessages: true,
  thinking: true,
}
const none: ProviderCapabilities = {
  deferredTools: false,
  systemMessages: false,
  thinking: false,
}

function head(
  overrides: Partial<Parameters<typeof buildHead>[0]> = {},
): ReturnType<typeof buildHead> {
  return buildHead({
    model: 'test-model',
    capabilities: all,
    pageContext,
    clientTools,
    serverTools: [loadSkills, loadTools],
    ...overrides,
  })
}

describe('buildHead', () => {
  it('declares every tool, by name', () => {
    expect(
      head().tools.map((tool) => [tool.name, tool.deferred ?? false]),
    ).toEqual([
      // By code point, whatever the server's locale.
      ['Zoom', false],
      ['load_skills', false],
      ['load_tools', false],
      ['search_text', true],
      ['write_page', false],
    ])
  })

  it('writes the same bytes from the same input', () => {
    const first = head()
    const second = head({
      // The page's state changed, and the client lists its tools and the
      // paragraph types otherwise.
      pageContext: {
        ...pageContext,
        title: 'Buses',
        editMode: 'readonly',
        entityLanguage: 'de',
        isPublished: false,
        bundles: pageContext.bundles.toReversed(),
      },
      clientTools: clientTools.toReversed(),
    })
    expect(first.sections.find((s) => s.id === 'bundles')!.content).toBe(
      'accordion,text,title',
    )

    expect(JSON.stringify(second.systemPrompt)).toBe(
      JSON.stringify(first.systemPrompt),
    )
    expect(JSON.stringify(second.tools)).toBe(JSON.stringify(first.tools))
    expect(second.hash).toBe(first.hash)
  })

  it('has another hash for another model, tool or page', () => {
    const hash = head().hash
    expect(head({ model: 'other-model' }).hash).not.toBe(hash)
    expect(head({ clientTools: clientTools.slice(1) }).hash).not.toBe(hash)
    expect(head({ capabilities: none }).hash).not.toBe(hash)
  })

  it('says in a description which edit modes a tool is limited to', () => {
    const tool = (name: string) =>
      head().tools.find((t) => t.name === name)!.description
    expect(tool('write_page')).toBe(
      'Writes the page. Only in the edit modes "editing" and "translating".',
    )
    expect(tool('search_text')).toBe('Searches the page.')
  })

  it('writes the system prompt from what stays as it is', () => {
    const { sections, skills } = head()
    const stable =
      'bundleLabel,bundles,entityBundle,entityContentFields,entityType,entityUuid,fragments,interfaceLanguage,itemEntityType'
    expect(sections.find((s) => s.id === 'page')!.content).toBe(stable)
    // A skill that returns nothing isn't one of this page's.
    expect(skills.map((s) => [s.name, s.content])).toEqual([
      ['searching', stable],
    ])
  })

  it('puts the static sections first, each group by weight', () => {
    const { sections, systemPrompt } = head()
    expect(sections.map((s) => s.id)).toEqual([
      'role',
      'rules',
      'page',
      'bundles',
      'available-tools',
    ])
    expect(
      systemPrompt.map((b) => [b.text.split('\n')[0], b.cacheHint]),
    ).toEqual([
      ['## Role', undefined],
      // What every conversation begins with.
      ['## Rules', '1h'],
      ['## Page', undefined],
      ['## Bundles', undefined],
      // This conversation's tools and system prompt.
      ['## Additional Tools', '1h'],
    ])
  })

  it('lists the tools to load in a section, and names none in the tools that load', () => {
    const { sections, tools } = head()
    expect(sections.find((s) => s.id === 'available-tools')!.content).toMatch(
      /### `search_text`\nSearches the page\.$/,
    )
    const definition = (name: string) =>
      JSON.stringify(tools.find((t) => t.name === name))
    expect(definition('load_tools')).not.toContain('search_text')
    expect(definition('load_skills')).not.toContain('searching')
  })

  // The tools are the beginning of every request. What differs there between
  // two pages keeps them from sharing anything in the provider's cache.
  it('declares the same tools on every page, whatever skills it has', () => {
    const page = head()
    const news = head({
      pageContext: { ...pageContext, entityBundle: 'news' },
    })
    const bare = head({
      pageContext: { ...pageContext, entityBundle: 'bare' },
    })
    expect(page.skills.map((s) => s.name)).toEqual(['searching'])
    expect(news.skills.map((s) => s.name)).toEqual(['searching', 'reporting'])
    expect(bare.skills).toEqual([])

    expect(JSON.stringify(news.tools)).toBe(JSON.stringify(page.tools))
    expect(JSON.stringify(bare.tools)).toBe(JSON.stringify(page.tools))
    expect(bare.tools.map((tool) => tool.name)).toContain('load_skills')
  })

  it('declares the same load tools whatever tools there are to load', () => {
    const definition = (of: ReturnType<typeof head>, name: string) =>
      JSON.stringify(of.tools.find((t) => t.name === name))
    const more = head({
      clientTools: [
        ...clientTools,
        {
          name: 'replace_text',
          description: 'Replaces text.',
          category: 'mutation',
          modes: [],
          paramsSchema: z.object({ text: z.string() }),
          lazy: true,
        },
      ],
    })
    expect(more.toolContext.deferredTools.map((tool) => tool.name)).toEqual([
      'replace_text',
      'search_text',
    ])
    expect(definition(more, 'load_tools')).toBe(
      definition(head(), 'load_tools'),
    )
    expect(definition(more, 'load_skills')).toBe(
      definition(head(), 'load_skills'),
    )
  })

  it('declares every tool in full for a provider that defers none', () => {
    const { tools, sections } = head({ capabilities: none })
    expect(tools.map((tool) => [tool.name, tool.deferred ?? false])).toEqual([
      ['Zoom', false],
      ['load_skills', false],
      ['search_text', false],
      ['write_page', false],
    ])
    expect(sections.map((s) => s.id)).toEqual([
      'role',
      'rules',
      'page',
      'bundles',
    ])
  })
  describe('a tool that the conversation names and that is gone', () => {
    const named = ['search_text', 'old_tool', 'load_tools', 'older_tool']

    it('is still declared, deferred, so that a result can refer to it', () => {
      const { tools, gone } = head({ named })
      expect(gone).toEqual(['old_tool', 'older_tool'])
      expect(tools.map((tool) => [tool.name, tool.deferred ?? false])).toEqual([
        ['Zoom', false],
        ['load_skills', false],
        ['load_tools', false],
        ['old_tool', true],
        ['older_tool', true],
        ['search_text', true],
        ['write_page', false],
      ])
      expect(tools.find((tool) => tool.name === 'old_tool')).toEqual({
        name: 'old_tool',
        description: 'This tool is no longer available. Do not call it.',
        input_schema: { type: 'object', properties: {} },
        deferred: true,
      })
    })

    it('is neither listed nor loadable', () => {
      const { sections, tools, toolContext } = head({ named })
      expect(JSON.stringify(sections)).not.toContain('old_tool')
      expect(
        JSON.stringify(tools.find((t) => t.name === 'load_tools')),
      ).not.toContain('old_tool')
      expect(toolContext.deferredTools.map((tool) => tool.name)).toEqual([
        'search_text',
      ])
    })

    it('makes another head, and the same one from the same names', () => {
      const without = head()
      expect(without.gone).toEqual([])
      expect(head({ named: ['search_text', 'load_tools'] }).hash).toBe(
        without.hash,
      )
      const withGone = head({ named })
      expect(withGone.hash).not.toBe(without.hash)
      expect(head({ named: named.toReversed() }).hash).toBe(withGone.hash)
      expect(JSON.stringify(withGone.systemPrompt)).toBe(
        JSON.stringify(without.systemPrompt),
      )
    })

    it("isn't declared for a provider that defers no tools", () => {
      const { tools, gone } = head({ named, capabilities: none })
      expect(gone).toEqual([])
      expect(tools.map((tool) => tool.name)).toEqual([
        'Zoom',
        'load_skills',
        'search_text',
        'write_page',
      ])
    })
  })
})

describe('what a section or a skill is written from', () => {
  it('has nothing that changes while a conversation runs', () => {
    defineBlokkliAgentSystemPrompt({
      id: 'types',
      title: 'Types',
      weight: 0,
      getPrompt: (context) => {
        // @ts-expect-error The edit mode changes: it comes with the messages.
        void context.pageContext.editMode
        // @ts-expect-error So does the page's title.
        void context.pageContext.title
        // @ts-expect-error And its language.
        void context.pageContext.entityLanguage
        // @ts-expect-error And whether it is published.
        void context.pageContext.isPublished
        // @ts-expect-error A plan's progress is in its tools' results.
        void context.activePlan
        // @ts-expect-error What is loaded is in the conversation.
        void context.loadedSkills
        // @ts-expect-error Every tool is listed, loaded or not.
        void context.lazyTools
        return context.pageContext.entityBundle
      },
    })
    defineBlokkliAgentSkill({
      name: 'types',
      label: 'Types',
      description: 'Types.',
      getContents: (context) => {
        // @ts-expect-error The edit mode changes: it comes with the messages.
        void context.editMode
        // @ts-expect-error So does the page's title.
        void context.title
        return context.entityBundle
      },
    })
    expect(true).toBe(true)
  })
})
