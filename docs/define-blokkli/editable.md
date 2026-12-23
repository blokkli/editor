# Editable and Droppable Fields

You can make text fields directly editable within blökkli. Currently there are
two ways to do that: Editable fields and droppable areas.

For a block's own controls (a slider's arrows, a tab), see
[Clickable Elements](/define-blokkli/clickable).

## Editable Fields

Using the `v-blokkli-editable` directive you can annotate a DOM element that
contains a specific field value:

```vue [Title.vue]
<template>
  <h2 v-blokkli-editable:field_title>{{ title }}</h2>
</template>

<script lang="ts" setup>
defineBlokkli({
  bundle: 'title',
})

defineProps<{
  title: string
}>()
</script>
```

The name of the field is passed as the only argument to the directive (in the
above example: `field_title`). For this feature to work, both the
[updateFieldValue](/adapter/updateFieldValue) and
[getEditableFieldConfig](/adapter/getEditableFieldConfig) adapter methods must
be implemented.

blökkli will check the returned field configs from the `getEditableFieldConfig`
method to find a config that matches the current context. This tells blökkli
wether the field is required or if it defines a max length.

The directive also takes an object with the field's name as its value. A
fragment's texts are such objects:

```vue
<h2 v-blokkli-editable="texts.title">{{ texts.title.value }}</h2>
```

See [Fragments](/define-blokkli/fragments#texts-that-editors-change).

### The Same Field in Several Places

A block can show a field more than once, for example a title in the heading and
in a table of contents, or in a version for small screens and one for large
ones. Use the directive (or [`<BlokkliEditable>`](/components/BlokkliEditable))
on every element that shows it:

```vue
<h2 v-blokkli-editable:field_title class="hidden md:block">{{ title }}</h2>
<h3 v-blokkli-editable:field_title class="md:hidden">{{ title }}</h3>
```

Editors can click any of them. While they type, every place shows the change,
and a suggestion of the agent is marked in all of them. When the field is opened
in another way, for example with a command, the editor appears at the first
place that is displayed.

Every place shows the field's full text while it's edited, also one that
otherwise shows a part of it.

## Droppable Fields

Using the `v-blokkli-droppable` directive you can annotate a DOM element to be a
**drag and drop target** for things like images from the media library or
content items from the search.

It works similar to editable fields, you define the name of the field as the
argument to the directive. blökkli will try to find a matching config returned
by the [getDroppableFieldConfig](/adapter/getDroppableFieldConfig) adapter
method to decide whether the item being dragged can be dropped on that area.

```vue [Image.vue]
<template>
  <div v-blokkli-droppable:field_image>
    <img :src="imgSrc" />
  </div>
</template>

<script lang="ts" setup>
defineBlokkli({
  bundle: 'image',
})

defineProps<{
  imgSrc: string
}>()
</script>
```

A field that is shown in several places, for example an image for small screens
and one for large ones, can have the directive on each of them. Editors can drop
on any place that is displayed, and it changes the field once. A double click on
a field with several values opens its dialog at the place that was clicked.
