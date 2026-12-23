import { describe, expect, test } from 'vitest'
import {
  applyExceptions,
  findProblems,
  isChecked,
} from '../../scripts/texts/untranslated'

const FEATURE = 'src/runtime/editor/features/foo/index.vue'
const HELPER = 'src/runtime/editor/helpers/foo.ts'
const TOOL = 'src/modules/agent/runtime/app/tools/foo/index.ts'

function texts(source: string, file = HELPER): string[] {
  return findProblems(file, source).map((v) => v.text)
}

describe('Untranslated texts in scripts', () => {
  test('are found where the user can see them', () => {
    expect(texts("error.value = 'An unexpected error happened.'")).toEqual([
      'An unexpected error happened.',
    ])
    expect(texts("return header[i] || 'Value'")).toEqual(['Value'])
    expect(texts('const name = `Series ${index + 1}`')).toEqual(['Series …'])
    expect(texts("const text = 'moved 3 blocks to the end'")).toEqual([
      'moved 3 blocks to the end',
    ])
  })

  test('are not those that never reach the user', () => {
    const source = `
      import foo from 'Some module'
      $t('foo', 'A translated text')
      app.$t('foo', 'A translated text')
      console.warn('Something is wrong')
      baseLogger.log('Entity loaded')
      throw new Error('Something is wrong')
      element.query(document, '.foo', 'Get the main canvas.')
      if (event.key === 'Home' || 'Segmenter' in Intl) {}
      const shortcut = { code: 'Home', debugLabel: 'Some dialog' }
      const classes = 'flex items-center hover:bg-mono-100'
      const css = \`opacity \${duration}ms ease-out\`
      type Foo = 'Some type'
      const key = 'bk_mdi_edit'
      const className = 'HTMLElement'
    `
    expect(texts(source)).toEqual([])
  })

  test('are not those written out for each language', () => {
    expect(
      texts(`const TEXTS = {
        en: { close: 'Close', months: ['January'] },
        de: { close: 'Schliessen', months: ['Januar'] },
      }`),
    ).toEqual([])
    expect(
      texts(`const label = (langcode) => {
        return langcode === 'de' ? 'Lesbarkeit' : 'Readability'
      }`),
    ).toEqual([])
    // Only one language: nobody gets another.
    expect(texts("const TEXTS = { en: 'Close the dialog' }")).toEqual([
      'Close the dialog',
    ])
  })

  test('are only labels where the texts are for the model', () => {
    const source = `
      const description = 'Searches the content.'
      return { error: 'Paragraph not found', label: \`Searched \${tab}\` }
    `
    expect(texts(source, TOOL)).toEqual(['Searched …'])
  })
})

describe('Untranslated texts in templates', () => {
  test('are found in elements, attributes and expressions', () => {
    const source = `<template>
  <div class="Some class" data-test="Some test">
    <h1>Key</h1>
    <Button label="filter" />
    <Tooltip :label="isCopied ? 'Copied!' : $t('copy', 'Copy')" />
    {{ count }} {{ $t('foo', 'A text') }} {{ name || 'Unknown' }} px
  </div>
</template>`
    expect(findProblems(FEATURE, source)).toEqual([
      { file: FEATURE, line: 3, text: 'Key', type: 'untranslated' },
      { file: FEATURE, line: 4, text: 'filter', type: 'untranslated' },
      { file: FEATURE, line: 5, text: 'Copied!', type: 'untranslated' },
      { file: FEATURE, line: 6, text: 'Unknown', type: 'untranslated' },
    ])
  })

  test('are found in both scripts, with the line in the file', () => {
    const source = `<template>
  <div />
</template>

<script setup lang="ts">
const title = 'Some title'
</script>

<script lang="ts">
export default { name: 'Foo' }
</script>`
    expect(findProblems(FEATURE, source)).toEqual([
      { file: FEATURE, line: 6, text: 'Some title', type: 'untranslated' },
    ])
  })
})

describe('Texts with a count', () => {
  const TEXT = "$t('blocks', '@count blocks').replace('@count', count)"

  test('need a text for 1', () => {
    expect(findProblems(HELPER, `const label = ${TEXT}`)).toEqual([
      {
        file: HELPER,
        line: 1,
        text: '@count blocks',
        type: 'count',
        key: 'blocks',
      },
    ])
    // Another condition isn't one.
    expect(texts(`const label = count > 10 ? '' : ${TEXT}`)).toHaveLength(1)
    expect(texts(`const label = count === 10 ? '' : ${TEXT}`)).toHaveLength(1)
  })

  test('are right with a condition for 1', () => {
    const one = "$t('blocksOne', '1 block')"
    expect(texts(`const a = count === 1 ? ${one} : ${TEXT}`)).toEqual([])
    expect(texts(`const a = label === '1' ? ${one} : ${TEXT}`)).toEqual([])
    expect(texts(`const a = count > 1 ? ${TEXT} : ${one}`)).toEqual([])
    expect(
      texts(`function a() {
        if (count === 1) { return ${one} }
        return ${TEXT}
      }`),
    ).toEqual([])
  })

  test('are right with the count behind a colon', () => {
    expect(texts("$t('blocks', 'Blocks: @count')")).toEqual([])
  })
})

describe('The exceptions', () => {
  const problems = [
    ...findProblems(HELPER, "const a = 'Some text'\nconst b = 'Another text'"),
    ...findProblems(HELPER, "$t('blocks', '@count blocks')"),
  ]

  test('leave out a text, a whole file or a count', () => {
    const left = (...args: [any, any]) =>
      applyExceptions(problems, ...args).problems.map((v) => v.text)

    expect(left({ [HELPER]: { 'Some text': 'A reason.' } }, {})).toEqual([
      'Another text',
      '@count blocks',
    ])
    expect(left({ [HELPER]: 'A reason.' }, {})).toEqual(['@count blocks'])
    expect(left({}, { blocks: 'A reason.' })).toEqual([
      'Some text',
      'Another text',
    ])
  })

  test('are reported when nothing needs them any more', () => {
    const { unused } = applyExceptions(
      problems,
      {
        [HELPER]: { 'Some text': 'A reason.', 'Old text': 'A reason.' },
        [FEATURE]: 'A reason.',
      },
      { blocks: 'A reason.', oldCount: 'A reason.' },
    )
    expect(unused).toEqual([`${HELPER}: Old text`, FEATURE, 'oldCount'])
  })
})

test('Only what runs in the editor is checked', () => {
  expect(isChecked(FEATURE)).toBe(true)
  expect(isChecked(TOOL)).toBe(true)
  expect(isChecked('src/runtime/editor/helpers/foo.spec.ts')).toBe(false)
  expect(isChecked('src/runtime/editor/features/debug/Main.vue')).toBe(false)
  expect(isChecked('src/runtime/editor/components/Pill/story.ts')).toBe(false)
  expect(isChecked('src/build/foo.ts')).toBe(false)
})
