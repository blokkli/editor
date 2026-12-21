<template>
  <!-- One conversation at the narrowest and at a usual sidebar's width. -->
  <div class="flex flex-wrap items-start justify-center gap-30">
    <div
      v-for="width in widths"
      :key="width"
      class="max-w-full rounded border border-mono-300 bg-white p-10"
      :class="width"
    >
      <template v-for="item in items" :key="item.id">
        <ConversationItem
          v-if="item.type !== 'notice' || look === 'box'"
          :item
          :tool-details
        />

        <!-- A line: a rule with the icon, the text below it. -->
        <div
          v-else-if="look === 'line'"
          class="my-15 text-sm"
          :class="
            texts[item.notice].marker ? 'text-mono-600' : 'text-yellow-dark'
          "
        >
          <div class="flex items-center gap-10">
            <span
              class="h-1 flex-1"
              :class="
                texts[item.notice].marker ? 'bg-mono-300' : 'bg-yellow-normal'
              "
            />
            <Icon :name="texts[item.notice].icon" class="size-18 shrink-0" />
            <span
              class="h-1 flex-1"
              :class="
                texts[item.notice].marker ? 'bg-mono-300' : 'bg-yellow-normal'
              "
            />
          </div>
          <p class="mt-5 px-10 text-center text-pretty">
            {{ texts[item.notice].text }}
          </p>
        </div>

        <!-- The editor's InfoBox, as it is. -->
        <InfoBox
          v-else
          small
          class="my-15"
          :color="texts[item.notice].marker ? 'mono' : 'yellow'"
          :icon="texts[item.notice].icon"
          :text="texts[item.notice].text"
        />
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { BlokkliIcon } from '#blokkli-build/icons'
import { Icon } from '#blokkli/editor/components'
import { tw } from '#blokkli/helpers/tw'
import InfoBox from '#blokkli/editor/components/InfoBox/index.vue'
import ConversationItem from '#blokkli/agent/app/components/Conversation/Item/index.vue'
import type {
  ConversationItem as Item,
  ConversationNotice,
} from '#blokkli/agent/app/types'

/**
 * TEMPORARY: three looks for the conversation's notices, to pick one from.
 * `box` is the component as it is (`Conversation/Item/Notice`); the other
 * two are drawn here. Delete this example once the look is decided.
 */
defineProps<{ look: 'box' | 'line' | 'infobox' }>()

// Class names in a script are only renamed inside `tw()`.
const widths = [tw('w-[280px]'), tw('w-[400px]')]
const toolDetails = new Map<string, unknown>()

const texts: Record<
  ConversationNotice,
  { text: string; icon: BlokkliIcon; marker?: boolean }
> = {
  conversation_summarised: {
    text: 'The conversation got long, so the assistant continues from a summary of it. Messages above this line can no longer be retried or edited.',
    icon: 'bk_mdi_summarize',
    marker: true,
  },
  connection_lost: {
    text: 'The connection was lost. The conversation continues from where it was last saved.',
    icon: 'bk_mdi_cloud_off',
  },
  calls_cut_off: {
    text: 'The assistant stopped: its response was too long twice in a row. Asking for smaller steps can help.',
    icon: 'bk_mdi_stop_circle',
  },
  calls_failed: {
    text: 'The assistant stopped: several attempts in a row failed.',
    icon: 'bk_mdi_stop_circle',
  },
  reply_cut_off: {
    text: 'This reply was cut off: it reached the length limit.',
    icon: 'bk_mdi_content_cut',
  },
}

let count = 0
const base = () => ({ id: `candidate-${++count}`, timestamp: 0 })
const user = (content: string): Item => ({ ...base(), type: 'user', content })
const assistant = (content: string): Item => ({
  ...base(),
  type: 'assistant',
  content,
})
const tool = (label: string, status: 'success' | 'error'): Item => ({
  ...base(),
  type: 'tool',
  callId: `call-${count}`,
  tool: 'story_tool',
  label,
  status,
})
const notice = (name: ConversationNotice): Item => ({
  ...base(),
  type: 'notice',
  notice: name,
})

// Every notice once, each where it would stand.
const items: Item[] = [
  user('Add a section about the opening hours.'),
  tool('Added 2 paragraphs', 'success'),
  assistant('Done: a title and a table, below the intro.'),
  notice('conversation_summarised'),
  user('Write out the whole council report.'),
  assistant(
    'Here is the report. The town closed the year with a surplus of 1.2 million francs, mostly from higher tax income. The council proposes to use it for the',
  ),
  notice('reply_cut_off'),
  user('Move the gallery above the intro.'),
  assistant('I’ll move it.'),
  tool('Move paragraphs', 'error'),
  tool('Move paragraphs', 'error'),
  notice('calls_failed'),
  user('Build a landing page for the summer festival.'),
  assistant('I’ll build it as one composition.'),
  notice('calls_cut_off'),
  user('Try it in three parts.'),
  notice('connection_lost'),
]
</script>
