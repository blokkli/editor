# getTextsFieldConfig()

This method should return the fields that hold texts by key, such as the texts
of compositions and fragments.

It's expected to return an array of `TextsFieldConfig` objects.

A field of texts stores one text per key. The editor edits each text as a field
of its own, named `<field>:<key>` (`field_texts:title`): inline, in the
translation tools and through the agent, like any other text field. Mutations
receive that name, e.g. in [adapter.updateFieldValue].

Which keys a block has comes from the block itself, not from its bundle: every
block of the bundle shares the field, but each may have different texts. A
bundle has at most one field of texts.

## Markup texts

A text is plain or markup: a composition's `v-html="texts.intro"` refers to a
markup text, HTML that the backend filters before it renders it. The editor
edits a markup text in a frame, like a field of type `frame`, so the adapter
needs [adapter.buildEditableFrameUrl], which receives the name `<field>:<key>`.

Set `markup` on a field whose markup texts the backend accepts (in Drupal: the
field has a text format). On a field without it, the editor shows a markup text
but doesn't open it.

## Example

::: code-group

```typescript [~/app/blokkli.editAdapter.ts]
import { defineBlokkliEditAdapter } from '#blokkli/editor/adapter'

export default defineBlokkliEditAdapter((ctx) => {
  return {
    getTextsFieldConfig: () => {
      return Promise.resolve([
        {
          // The name of the field.
          name: 'field_texts',

          // The entity type and bundle that have the field.
          entityType: 'block',
          entityBundle: 'composition',

          // The label of the field.
          label: 'Texts',

          // The maximum number of characters of a text.
          maxLength: 20000,

          // Optional: the field takes markup texts, edited in a frame.
          markup: true,

          // Optional: the user may not change the field's texts.
          readOnly: false,
        },
      ])
    },
  }
})
```

:::
