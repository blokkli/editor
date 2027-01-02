import { describe, expect, it } from 'vitest'
import { resolveTemplate, type TemplateCall } from './index'
import type { FieldInput } from './types'

const FIELDS: FieldInput[] = [
  {
    uuid: 'a',
    fieldName: 'field_text',
    currentValue: '<p>The pool has a jetty into the lake.</p>',
    fieldType: 'markup',
  },
  { uuid: 'b', fieldName: 'field_title', currentValue: '', fieldType: 'plain' },
]

const SITE_RULES = '# House style\n\n- Always "ss", never "ß".'

const CALLS: TemplateCall[] = [
  { template: 'rewrite', templateParams: { instruction: 'Make it lighter.' } },
  {
    template: 'generate_content',
    templateParams: {
      instruction: 'Write a title.',
      context: 'A page about the lakeside pool.',
    },
  },
  { template: 'translate', templateParams: { targetLanguage: 'French' } },
  {
    template: 'fix_readability',
    templateParams: {
      issues: [
        {
          fieldIndex: 0,
          text: 'The pool has a jetty into the lake.',
          impact: 'serious',
          score: 21,
        },
      ],
      scoreLabel: 'WSTF',
      scoreReference: '## WSTF Score Reference\n\n- Above 18: Difficult',
      retryFields: [
        {
          fieldIndex: 0,
          fieldLabel: 'Text',
          originalValue: '<p>The original sentence of the jetty.</p>',
          previousAttempt: '<p>The earlier attempt at the jetty.</p>',
        },
      ],
    },
  },
]

describe("a field edit stream's request", () => {
  // The system prompt has the system's standing with the model. Text from
  // the page never gets it in the conversation, and doesn't here.
  it.each(CALLS)(
    'has nothing of the page in the system prompt ($template)',
    (call) => {
      const { systemPrompt } = resolveTemplate(call, FIELDS, SITE_RULES)
      expect(systemPrompt).not.toContain('jetty')
      expect(systemPrompt).not.toContain('lakeside pool')
    },
  )

  it.each(CALLS)("has the fields in the user's message ($template)", (call) => {
    const { userMessage } = resolveTemplate(call, FIELDS)
    expect(userMessage).toContain(
      '<field number="0" type="HTML">\n<p>The pool has a jetty into the lake.</p>\n</field>',
    )
    expect(userMessage).toContain(
      '<field number="1" type="plain text">\n</field>',
    )
  })

  it("ends the user's message with the task", () => {
    const [rewrite, generate, translate, readability] = CALLS.map(
      (call) => resolveTemplate(call, FIELDS).userMessage,
    )
    expect(rewrite!.endsWith('Make it lighter.')).toBe(true)
    expect(generate!.endsWith('Write a title.')).toBe(true)
    expect(generate).toContain('A page about the lakeside pool.')
    expect(translate!.endsWith('Translate every field into French.')).toBe(true)
    expect(readability).toContain(
      '- Field 0: "The pool has a jetty into the lake." [impact: serious, WSTF: 21]',
    )
    expect(readability).toContain('## WSTF Score Reference')
    expect(readability).toContain('The earlier attempt at the jetty.')
  })

  // Two requests of a template differ only in the user's message.
  it('has the same system prompt whatever the fields and the task', () => {
    const one = resolveTemplate(CALLS[0]!, FIELDS, SITE_RULES)
    const other = resolveTemplate(
      { template: 'rewrite', templateParams: { instruction: 'Shorter.' } },
      [FIELDS[1]!],
      SITE_RULES,
    )
    expect(other.systemPrompt).toBe(one.systemPrompt)
  })

  it.each(CALLS)(
    "has the site's rules before the format, in place of the defaults ($template)",
    (call) => {
      const withRules = resolveTemplate(call, FIELDS, SITE_RULES).systemPrompt
      const without = resolveTemplate(call, FIELDS).systemPrompt
      expect(withRules).toContain(SITE_RULES)
      expect(withRules.indexOf(SITE_RULES)).toBeLessThan(
        withRules.indexOf('[[[FIELD:'),
      )
      expect(without).not.toContain('House style')
      expect(without).toContain('[[[FIELD:')
    },
  )

  // In a translation the editor sends the source language's texts and both
  // languages as codes: the writer is told what it translates from.
  it('names the source language, and both by name', () => {
    const { userMessage } = resolveTemplate(
      {
        template: 'translate',
        templateParams: { targetLanguage: 'fr', sourceLanguage: 'de' },
      },
      FIELDS,
    )
    expect(
      userMessage.endsWith('Translate every field from German into French.'),
    ).toBe(true)
  })

  it('takes a target language as the model names it', () => {
    const { userMessage } = resolveTemplate(
      {
        template: 'translate',
        templateParams: { targetLanguage: 'Swiss French' },
      },
      FIELDS,
    )
    expect(
      userMessage.endsWith('Translate every field into Swiss French.'),
    ).toBe(true)
  })

  // While a translation is edited, a field's text is the source language's,
  // and the translation that the field has goes along. The writer keeps one
  // that is still right and corrects one that isn't: the small model does
  // that with a translation in view, whatever it is told, so it is what the
  // template asks for. The page's names are in the translations, and other
  // parts of the site use them too.
  describe('with the translations that fields have now', () => {
    const TRANSLATED: FieldInput[] = [
      {
        uuid: 'a',
        fieldName: 'title',
        currentValue: 'Strandbad',
        fieldType: 'plain',
        translation: 'Plage',
      },
      {
        uuid: 'b',
        fieldName: 'field_text',
        currentValue: '<p>Das Strandbad hat einen Steg.</p>',
        fieldType: 'markup',
      },
      {
        uuid: 'c',
        fieldName: 'field_title',
        currentValue: 'Baderegeln',
        fieldType: 'plain',
        translation: '  ',
      },
    ]
    const CALL: TemplateCall = {
      template: 'translate',
      templateParams: { targetLanguage: 'fr', sourceLanguage: 'de' },
    }

    it("has each after the fields, with its field's number", () => {
      const { userMessage } = resolveTemplate(CALL, TRANSLATED)
      const field = userMessage.indexOf(
        '<field number="0" type="plain text">\nStrandbad\n</field>',
      )
      const translation = userMessage.indexOf(
        '<translation field="0">\nPlage\n</translation>',
      )
      const task = userMessage.indexOf('Translate from German into French:')
      expect(field).toBeGreaterThan(-1)
      expect(translation).toBeGreaterThan(userMessage.lastIndexOf('</field>'))
      expect(task).toBeGreaterThan(translation)
    })

    it('has none for a field without one, or with an empty one', () => {
      const { userMessage } = resolveTemplate(CALL, TRANSLATED)
      expect(userMessage.match(/<translation /g)).toHaveLength(1)
    })

    it('ends with which fields to translate, and which to leave out', () => {
      const { userMessage } = resolveTemplate(CALL, TRANSLATED)
      expect(
        userMessage.endsWith(
          "Translate from German into French: the fields that have no translation, and those whose translation doesn't say what their text says or isn't French. Leave out a field whose translation is right. In what you write, use the names and terms of the translations.",
        ),
      ).toBe(true)
    })

    it('says nothing of translations when no field has one', () => {
      const { userMessage } = resolveTemplate(CALL, FIELDS)
      expect(userMessage).not.toContain('translation')
      expect(
        userMessage.endsWith('Translate every field from German into French.'),
      ).toBe(true)
    })

    // The system prompt is the same with and without them.
    it('is told to keep a translation that is right, and to correct one that is not', () => {
      const { systemPrompt } = resolveTemplate(CALL, TRANSLATED)
      expect(systemPrompt).toBe(resolveTemplate(CALL, FIELDS).systemPrompt)
      expect(systemPrompt).toContain('stays as it is: leave that field out')
      expect(systemPrompt).toContain('it can be of an earlier text')
      expect(systemPrompt).toContain('is in another language')
      expect(systemPrompt).toContain('keep what its translation has right')
      expect(systemPrompt).toContain('keeps that name in what you write')
      expect(systemPrompt).toContain(
        'Translate a field that has no translation',
      )
    })

    it('has them for a translation only', () => {
      const { userMessage } = resolveTemplate(CALLS[0]!, TRANSLATED)
      expect(userMessage).not.toContain('<translation')
    })
  })

  // A site without writing rules of its own: a rewrite for a lighter tone
  // made an invitation to jump of a jetty that the text only named.
  it('tells a rewrite to keep to what the text says, with or without site rules', () => {
    for (const rules of [SITE_RULES, undefined]) {
      expect(resolveTemplate(CALLS[0]!, FIELDS, rules).systemPrompt).toContain(
        'a text keeps what it says',
      )
    }
  })

  // A heading is a paragraph of its own on most sites.
  it("doesn't send new content to headings by default", () => {
    const { systemPrompt } = resolveTemplate(CALLS[1]!, FIELDS)
    expect(systemPrompt).toContain('no headings')
  })

  // Capitals for emphasis make current models apply a rule too widely.
  it.each(CALLS)('has no word in capitals for emphasis ($template)', (call) => {
    const { systemPrompt, userMessage } = resolveTemplate(call, FIELDS)
    const text = `${systemPrompt}\n${userMessage}`
      .replaceAll(/\[\[\[[A-Z:0-9]+\]\]\]/g, '')
      .replaceAll('WSTF', '')
      .replaceAll('HTML', '')
    expect(text).not.toMatch(/\b[A-Z]{2,}\b/)
  })
})
