<template>
  <section
    class="flex flex-col gap-6"
    :class="[
      spacing,
      { hidden: !items.length && !isEditing },
      hasContainer && (isCards ? 'container-wide' : 'container-content'),
    ]"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <!-- Without a title of its own a visitor reads the source's. The editor
           shows that as a placeholder, which is no text: the heading's name
           says it there, for the editor's checks. -->
      <h2
        v-blokkli-editable:field_title
        :data-placeholder="source.title"
        :aria-label="isEditing && !title ? source.title : undefined"
        class="editable-placeholder font-serif text-h2"
      >
        {{ isEditing ? title : title || source.title }}
      </h2>
      <ArrowLink :to="allUrl">{{ source.all }}</ArrowLink>
    </div>
    <div
      v-if="items.length"
      :class="
        isCards
          ? 'grid gap-x-grid gap-y-10 md:grid-cols-3'
          : 'border-t border-ink'
      "
    >
      <NodeTeaser
        v-for="item in items"
        :key="item.url?.path"
        :node="item"
        :display="isCards ? 'card' : 'list'"
      />
    </div>
    <p v-else class="bg-surface p-4 text-muted">{{ source.empty }}</p>
  </section>
</template>

<script lang="ts" setup>
import type {
  NodeTeaserFragment,
  ParagraphTeaserListFragment,
} from '#graphql-operations'

// The latest news items, the next events or the current official
// publications, as many as its option says. The title replaces the source's
// default. The link to
// all of them leads to the source's overview page (pages/news.vue etc.). Cards
// only at full width, directly on an editorial page; a list everywhere else.
defineProps<ParagraphTeaserListFragment>()

// Before the await: the editor needs the definition during setup.
const block = defineBlokkli({
  bundle: 'teaser_list',
  globalOptions: ['bkVisibleLanguages'],
  options: {
    source: {
      type: 'radios',
      label: { en: 'Content', de: 'Inhalt', fr: 'Contenu' },
      default: 'news',
      options: {
        news: {
          label: { en: 'News', de: 'News', fr: 'Actualités' },
          description: {
            en: 'The latest news.',
            de: 'Die neusten News.',
            fr: 'Les dernières actualités.',
          },
        },
        events: {
          label: { en: 'Events', de: 'Veranstaltungen', fr: 'Événements' },
          description: {
            en: 'The next events.',
            de: 'Die nächsten Veranstaltungen.',
            fr: 'Les prochains événements.',
          },
        },
        publications: {
          label: {
            en: 'Official publications',
            de: 'Amtliche Publikationen',
            fr: 'Publications officielles',
          },
          description: {
            en: 'The current official publications.',
            de: 'Die aktuellen amtlichen Publikationen.',
            fr: 'Les publications officielles en cours.',
          },
        },
      },
    },
    count: {
      type: 'number',
      label: {
        en: 'Number of items',
        de: 'Anzahl Einträge',
        fr: 'Nombre d’éléments',
      },
      default: 3,
      min: 1,
      max: 12,
    },
  },
  editor: {
    icon: 'bk_mdi_dynamic_feed',
    editTitle: (el) => el.querySelector('h2')?.textContent,
  },
})
const { options, parentType, provider } = block
const spacing = useBlockSpacing(block)
const hasContainer = useHasContainer(block)

const { $texts } = useEasyTexts()
const language = useLanguage()
const router = useRouter()

const isEditing = import.meta.blokkliEditing

// Publications have no image: always a list.
const isCards = computed(
  () =>
    !parentType.value &&
    provider.value?.bundle === 'editorial' &&
    options.value.source !== 'publications',
)

// The overview page's route has the source's name, in the page's language.
const allUrl = computed(
  () => router.resolve({ name: options.value.source }).href,
)

const source = computed(() => {
  switch (options.value.source) {
    case 'events':
      return {
        title: $texts('teaser_list.events', 'Events'),
        all: $texts('teaser_list.events_all', 'All events'),
        empty: $texts('teaser_list.events_empty', 'No upcoming events.'),
      }
    case 'publications':
      return {
        title: $texts('teaser_list.publications', 'Official publications'),
        all: $texts('teaser_list.publications_all', 'All publications'),
        empty: $texts(
          'teaser_list.publications_empty',
          'No current publications.',
        ),
      }
  }
  return {
    title: $texts('teaser_list.news', 'News'),
    all: $texts('teaser_list.news_all', 'All news'),
    empty: $texts('teaser_list.news_empty', 'No news.'),
  }
})

// Today in UTC, as the date fields store it: the same on the server and in the
// browser, and cacheable for a day.
const today = new Date().toISOString().slice(0, 10)

const variables = computed(() => ({
  ...nodeListVariables(options.value.source, {
    language: language.value,
    today,
  }),
  limit: options.value.count,
}))

const { data } = await useAsyncGraphqlQuery('nodeList', variables)

const items = computed(() =>
  (data.value?.data.entityQuery.items ?? []).filter(
    (v): v is NodeTeaserFragment => !!v && '__typename' in v,
  ),
)
</script>
