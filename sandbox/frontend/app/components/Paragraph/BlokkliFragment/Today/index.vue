<template>
  <section :aria-label="texts.label.value" class="container-wide">
    <div
      class="grid divide-y divide-line border-y border-t-ink border-b-line md:grid-cols-3 md:divide-x md:divide-y-0"
    >
      <div
        v-for="item in items"
        :key="item.key"
        class="flex flex-col gap-1 py-5 md:px-6 md:first:pl-0"
      >
        <h2
          v-blokkli-editable="item.label.handle"
          class="text-label text-muted uppercase"
        >
          {{ item.label.value }}
        </h2>
        <p class="flex items-center gap-2 font-semibold">
          <span v-if="item.open" class="size-2.5 shrink-0 bg-success" />
          <span>
            <span v-blokkli-editable="item.value.handle">{{
              item.value.value
            }}</span>
            <template v-if="item.detail"> · {{ item.detail }}</template>
          </span>
        </p>
        <SiteLink
          v-if="item.link"
          :to="item.link.to"
          class="self-start text-small text-primary underline hover:text-primary-dark"
        >
          <span v-blokkli-editable="item.link.label.handle">{{
            item.link.label.value
          }}</span>
        </SiteLink>
        <p
          v-else-if="item.note"
          v-blokkli-editable="item.note.handle"
          class="text-small text-muted"
        >
          {{ item.note.value }}
        </p>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import type { FragmentTextHandle } from '#blokkli/types/definitions'

// What's on today, for the home page only: whether the site config page's
// office is open today, the next household waste collection, and the config
// page's event (e.g. the next assembly).
// Before the await: the editor needs the definition during setup.
const { texts } = defineBlokkliFragment({
  name: 'today',
  label: { en: 'Today', de: 'Heute', fr: "Aujourd'hui" },
  description: {
    en: "An office's hours today, the next collection and an event, from the site config page.",
    de: 'Die heutigen Öffnungszeiten eines Amts, die nächste Abfuhr und eine Veranstaltung, von der Konfigurationsseite «Website».',
    fr: "Les horaires du jour d'un service, le prochain ramassage et un événement, tirés de la page de configuration « Site ».",
  },
  texts: {
    label: {
      label: {
        en: 'Name for screen readers',
        de: 'Name für Screenreader',
        fr: "Nom pour les lecteurs d'écran",
      },
      default: { en: 'Today', de: 'Heute', fr: "Aujourd'hui" },
    },
    open: {
      label: { en: 'Open', de: 'Geöffnet', fr: 'Ouvert' },
      default: {
        en: 'Open today',
        de: 'Heute geöffnet',
        fr: "Ouvert aujourd'hui",
      },
    },
    closed: {
      label: { en: 'Closed', de: 'Geschlossen', fr: 'Fermé' },
      default: {
        en: 'Closed today',
        de: 'Heute geschlossen',
        fr: "Fermé aujourd'hui",
      },
    },
    collection: {
      label: { en: 'Collection', de: 'Abfuhr', fr: 'Ramassage' },
      default: {
        en: 'Next collection',
        de: 'Nächste Abfuhr',
        fr: 'Prochain ramassage',
      },
    },
    household_waste: {
      label: { en: 'Waste', de: 'Abfall', fr: 'Déchets' },
      default: {
        en: 'Household waste',
        de: 'Kehricht',
        fr: 'Ordures ménagères',
      },
    },
    collection_note: {
      label: {
        en: 'Note on the collection',
        de: 'Hinweis zur Abfuhr',
        fr: 'Remarque sur le ramassage',
      },
      default: {
        en: 'Out on the street by 7:00',
        de: 'Bis 7.00 Uhr an den Strassenrand',
        fr: 'Au bord de la route avant 7 h',
      },
    },
    event_link: {
      label: {
        en: 'Link to the event',
        de: 'Link zur Veranstaltung',
        fr: "Lien vers l'événement",
      },
      default: { en: 'Details', de: 'Details', fr: 'Détails' },
    },
  },
  editor: {
    icon: 'bk_mdi_today',
    previewWidth: 800,
  },
})

// Household waste is collected every Tuesday (office_hours' numbering, 0 is
// Sunday), as the collection days page says.
const COLLECTION_DAY = 2

const { $texts } = useEasyTexts()
const language = useLanguage()

const { data } = await useAsyncGraphqlQuery('today')

// Today in the town's time zone, as a date at midnight UTC: getUTCDay() is
// its weekday.
function today(): Date {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Zurich',
  })
    .format(new Date())
    .split('-')
    .map(Number)
  return new Date(Date.UTC(year!, month! - 1, day))
}

// A day with its weekday, e.g. "Dienstag, 6. Oktober" or "mardi 6 octobre".
function formatDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALES[language.value], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(date)
}

// A text of an item: one of the fragment's texts, which editors change, or
// one from the site config page.
type Text = { value: string; handle?: FragmentTextHandle }

function fromHandle(handle: FragmentTextHandle): Text {
  return { value: handle.value, handle }
}

type Item = {
  key: string
  label: Text
  value: Text
  // After the value: the day of the collection.
  detail?: string
  open?: boolean
  note?: Text
  link?: { label: Text; to: string }
}

const officeItem = computed<Item | null>(() => {
  const office = data.value?.data.siteConfig?.office
  if (!office?.title) {
    return null
  }
  const weekday = today().getUTCDay()
  const hours = hoursOfDay(office.hours, weekday)
  if (hours.length) {
    return {
      key: 'office',
      label: { value: office.title },
      value: fromHandle(texts.open),
      open: true,
      note: {
        value: new Intl.ListFormat(LOCALES[language.value]).format(hours),
      },
    }
  }
  // The next day it's open, within a week.
  const next = [1, 2, 3, 4, 5, 6]
    .map((offset) => (weekday + offset) % 7)
    .find((day) => hoursOfDay(office.hours, day).length)
  return {
    key: 'office',
    label: { value: office.title },
    value: fromHandle(texts.closed),
    // A text with a placeholder: a site-wide one.
    note:
      next === undefined
        ? undefined
        : {
            value: $texts('today.open_again', 'Open again on @day', {
              '@day': weekdayName(next, language.value),
            }),
          },
  }
})

const collectionItem = computed<Item>(() => {
  const date = today()
  date.setUTCDate(
    date.getUTCDate() + ((COLLECTION_DAY - date.getUTCDay() + 7) % 7),
  )
  return {
    key: 'collection',
    label: fromHandle(texts.collection),
    value: fromHandle(texts.household_waste),
    detail: formatDay(date, 'UTC'),
    note: fromHandle(texts.collection_note),
  }
})

const eventItem = computed<Item | null>(() => {
  const event = data.value?.data.siteConfig?.event
  if (!event?.title || !event.date?.start || !event.url?.path) {
    return null
  }
  return {
    key: 'event',
    label: { value: event.title },
    value: { value: formatDay(new Date(event.date.start), 'Europe/Zurich') },
    link: {
      label: fromHandle(texts.event_link),
      to: event.url.path,
    },
  }
})

const items = computed(() =>
  [officeItem.value, collectionItem.value, eventItem.value].filter(
    (item): item is Item => !!item,
  ),
)
</script>
