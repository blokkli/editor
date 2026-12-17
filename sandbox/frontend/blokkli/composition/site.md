## This site

### An example

The texts beside it:
`{ "eyebrow": "Summer 2026", "title": "Swim in the Aare this summer", "lead": "Four new bathing spots, supervised every weekend." }`

The paragraphs' values beside it:
`{ "spots": { "contentFields": { "field_link": "entity:node/12", "field_title": "Find a bathing spot" } }, "hero-image": { "contentFields": { "field_media": { "entityType": "media", "entityId": "42" } } } }`

```vue
<template>
  <div class="hero on-dark">
    <div class="copy">
      <p class="eyebrow">{{ texts.eyebrow }}</p>
      <h2 class="title">{{ texts.title }}</h2>
      <p class="lead">{{ texts.lead }}</p>
      <ParagraphLink key="spots" class="button is-on-dark" />
    </div>
    <ParagraphImage key="hero-image" class="media" />
  </div>
</template>

<style>
.hero {
  display: grid;
  gap: var(--space-md);
  padding: var(--space-lg) var(--space-sm);
  background: var(--color-primary);
  color: var(--color-white);
}
.media {
  aspect-ratio: 4 / 3;
}
@container (min-width: 64rem) {
  .hero {
    grid-template-columns: 1fr 1fr;
    align-items: end;
  }
}
.title {
  font-family: var(--font-serif);
  font-size: var(--text-h1);
  line-height: var(--text-h1--line-height);
}
</style>
```

### Headings

The page's title is its `<h1>`, in the site's header above every section. Start
your headings at `<h2>`, and don't repeat the title.

The exception: the page's option "Header" is "None" (**get_page_structure**
shows it as `<PageOption name="header" value="none">`) and yours is the page's
first section. Then the header is gone, and your section writes the title as its
`<h1>`. If a brief puts the title into your section while the header is on,
don't repeat it: ask the editor to switch the header off.

### Its base styles

- **Elements start bare:** no margins and padding, headings in the surrounding
  font size and weight, lists without bullets, buttons without background or
  border, borders `0 solid` (only a width is needed), images as blocks. Text is
  ink, in the sans font, at the body size: set these only where yours differ.
  Don't reset any of this again. The elements of a markup text (`v-html`) start
  bare too: `rich-text` on its container gives them the site's look.
- **Your rules win over the site's classes:** theirs are in a cascade layer, so
  any rule of yours that reaches an element with `button` or `link` changes it.
  `.hero a { color: … }` recolours a `button` inside: select your own classes.
- **Focus rings are the site's:** every link and button gets an outline on
  `:focus-visible`. Don't draw your own. On a dark or coloured ground, give the
  element with the ground `on-dark`: its focus rings turn white.
- **Its place on the page:** the site puts the section in the page's content
  column and spaces it from the sections around it: no outer margin, and no
  padding for that. Padding is for a section with its own ground (a coloured
  box). The section has no columns of its own: draw your grid, with
  `--space-grid` as the page's column gap if it should line up.
