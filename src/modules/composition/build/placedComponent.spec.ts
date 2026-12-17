import { describe, expect, it } from 'vitest'
import { describePlacedComponent } from './placedComponent'

function sfc(template: string, script = "defineBlokkli({ bundle: 'link' })") {
  return `<template>\n${template}\n</template>\n\n<script lang="ts" setup>\n${script}\n</script>\n`
}

describe('describePlacedComponent', () => {
  it('reads a link: its text field, its root and its markup', () => {
    expect(
      describePlacedComponent(
        sfc(`  <a class="link" :href="href">
    <span v-blokkli-editable:field_title>{{ label }}</span>
  </a>`),
      ),
    ).toEqual({
      textField: 'field_title',
      rootTag: 'a',
      template: { tags: ['a', 'span'], classes: ['link'], dynamic: false },
      warnings: [],
    })
  })

  it('reads an image without a text field', () => {
    const result = describePlacedComponent(
      sfc(`  <div><img :src="src" alt="" class="w-full object-cover" /></div>`),
    )
    expect(result.textField).toBeUndefined()
    expect(result.rootTag).toBe('div')
    expect(result.template.tags).toEqual(['div', 'img'])
    expect(result.template.classes).toEqual(['w-full', 'object-cover'])
  })

  it('takes the field from the object form of the directive', () => {
    expect(
      describePlacedComponent(
        sfc(
          `  <a :href="href"><span v-blokkli-editable="{ name: 'field_title' }">{{ label }}</span></a>`,
        ),
      ).textField,
    ).toBe('field_title')
  })

  it('ignores comments: neither a field nor an element in one counts', () => {
    const result = describePlacedComponent(
      sfc(`  <a :href="href">
    <!-- was v-blokkli-editable:field_old, then <button class="old"> -->
    <span v-blokkli-editable:field_title>{{ label }}</span>
  </a>`),
    )
    expect(result.textField).toBe('field_title')
    expect(result.template.tags).toEqual(['a', 'span'])
    expect(result.template.classes).toEqual([])
  })

  it('reads no element from an expression', () => {
    const result = describePlacedComponent(
      sfc(`  <div><p v-if="count<max">{{ label }}</p></div>`),
    )
    expect(result.template.tags).toEqual(['div', 'p'])
    expect(result.template.dynamic).toBe(true)
  })

  it('has no fixed root when it renders one of two elements', () => {
    const result = describePlacedComponent(
      sfc(`  <a v-if="href" :href="href">{{ label }}</a>
  <span v-else>{{ label }}</span>`),
    )
    expect(result.rootTag).toBeUndefined()
    expect(result.warnings).toEqual([])
  })

  it('takes the declared root of a component root, and lists it', () => {
    expect(
      describePlacedComponent(
        sfc(`  <VuepalLink :to="href">
    <span v-blokkli-editable:field_title>{{ label }}</span>
  </VuepalLink>`),
        'a',
      ),
    ).toEqual({
      textField: 'field_title',
      rootTag: 'a',
      template: { tags: ['a', 'span'], classes: [], dynamic: false },
      warnings: [],
    })
  })

  it('warns about a component root without a declared one', () => {
    const result = describePlacedComponent(
      sfc(`  <NuxtLink :to="href">
    <span v-blokkli-editable:field_title>{{ label }}</span>
  </NuxtLink>`),
    )
    expect(result.rootTag).toBeUndefined()
    expect(result.warnings).toEqual([
      "Its root is a component (<NuxtLink>): name the element it renders with rootTag in defineBlokkli (rootTag: 'a'). Without it, the compiler can't keep the paragraph out of a trigger, and the agent's guide doesn't name it.",
    ])
  })

  it('takes no text field from a component that edits two', () => {
    const result = describePlacedComponent(
      sfc(`  <div>
    <h3 v-blokkli-editable:field_title>{{ title }}</h3>
    <p v-blokkli-editable:field_lead>{{ lead }}</p>
  </div>`),
    )
    expect(result.textField).toBeUndefined()
    expect(result.warnings).toEqual([
      'It edits several fields (field_title, field_lead): the agent sets a text only where it edits one field, so it sets none of them.',
    ])
  })

  it('reads nothing from a file without a template', () => {
    expect(
      describePlacedComponent(
        "<script setup>defineBlokkli({ bundle: 'link' })</script>",
      ),
    ).toEqual({
      template: { tags: [], classes: [], dynamic: false },
      warnings: [],
    })
  })
})
