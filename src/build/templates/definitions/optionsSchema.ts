import { defineFileTemplate, withHelper } from '../defineTemplate'
import { isBlock, isFragment } from '../../Collector/Blocks'
import type { ExtractedDefinition } from '../../Collector/Blocks'
import { defu } from 'defu'
import { sortObjectKeys } from '../../helpers'
import { resolveAlias } from '@nuxt/kit'

/**
 * The version of the file's layout. Drupal reads a file without one as the
 * options of bundles only.
 */
export const OPTIONS_SCHEMA_VERSION = 2

/**
 * Builds the schema file for the backend: the options of each bundle, and the
 * texts of each fragment.
 *
 * Drupal shows the options in its own paragraphs form. It learns from a
 * fragment's texts which are markup (to filter them and to edit them in its
 * rich text form), their labels, and which stored texts the fragment no longer
 * uses.
 */
export function buildOptionsSchema(
  definitions: (ExtractedDefinition | null | undefined)[],
  options: {
    globalOptions: Record<string, any>
    defaultLanguage: string
  },
): Record<string, any> {
  const { globalOptions, defaultLanguage } = options

  // A label/description may be defined either as a plain string or as an
  // object keyed by language code. Normalize both to the object form so the
  // generated schema is always identical regardless of how it was authored.
  const normalizeDefinitionString = (value: any): any => {
    if (typeof value === 'string') {
      return { [defaultLanguage]: value }
    }
    return value
  }

  // Recursively normalize a single option definition: its own label and
  // description, plus the labels/descriptions of any nested `options`.
  const normalizeOption = (option: any): any => {
    if (!option || typeof option !== 'object') {
      return option
    }

    const result: Record<string, any> = { ...option }

    if ('label' in result) {
      result.label = normalizeDefinitionString(result.label)
    }
    if ('description' in result) {
      result.description = normalizeDefinitionString(result.description)
    }

    if (result.options && typeof result.options === 'object') {
      const normalizedOptions: Record<string, any> = {}
      for (const [key, value] of Object.entries(result.options)) {
        if (result.type === 'checkboxes') {
          // For checkboxes the value is the label itself (a DefinitionString).
          normalizedOptions[key] = normalizeDefinitionString(value)
        } else if (typeof value === 'string') {
          // Radios shorthand: a bare string is the option's label.
          normalizedOptions[key] = { label: { [defaultLanguage]: value } }
        } else {
          normalizedOptions[key] = normalizeOption(value)
        }
      }
      result.options = normalizedOptions
    }

    return result
  }

  const bundles: Record<string, any> = {}
  const fragments: Record<string, any> = {}

  for (const definition of definitions) {
    if (!definition) {
      continue
    }
    if (isBlock(definition)) {
      const bundle = definition.bundle
      bundles[bundle] = defu(bundles[bundle] || {}, definition.options || {})

      const globalOptionKeys: string[] = definition.globalOptions || []
      globalOptionKeys.forEach((name) => {
        if (globalOptions[name]) {
          bundles[bundle][name] = globalOptions[name]
        }
      })
    } else if (isFragment(definition)) {
      // A default as a string is the same in every language: it stays one.
      const texts: Record<string, any> = {}
      for (const [key, text] of Object.entries(definition.texts || {})) {
        texts[key] = {
          role: text.markup ? 'markup' : 'plain',
          ...(text.label !== undefined
            ? { label: normalizeDefinitionString(text.label) }
            : {}),
          required: !!text.required,
          default: text.default,
        }
      }
      fragments[definition.name] = { texts }
    }
  }

  for (const bundle of Object.keys(bundles)) {
    const options = bundles[bundle]
    for (const key of Object.keys(options)) {
      options[key] = normalizeOption(options[key])
    }
  }

  // Fragments by name, so that the file only changes with the definitions.
  // Their texts keep the definition's order: Drupal's form shows them so.
  return {
    version: OPTIONS_SCHEMA_VERSION,
    bundles: sortObjectKeys(bundles),
    fragments: Object.fromEntries(
      Object.keys(fragments)
        .sort()
        .map((name) => [name, fragments[name]]),
    ),
  }
}

export default withHelper((helper) => {
  let fileName = 'options-schema.json'
  const outputPath = helper.options.schemaOptionsPath
  if (outputPath) {
    const resolved = resolveAlias(outputPath)
    fileName = helper.resolvers.src.resolve(resolved)
  }

  return defineFileTemplate(fileName, (ctx) => {
    const schema = buildOptionsSchema(
      [...ctx.blocks.files.values()].map((file) => file.definition),
      {
        globalOptions: ctx.helper.options.globalOptions || {},
        defaultLanguage: ctx.helper.options.defaultLanguage || 'en',
      },
    )
    return JSON.stringify(schema, null, 2)
  })
})
