<template>
  <PanelSection :title="$t('compositionState', 'State')">
    <PanelItem
      v-for="row in rows"
      :key="row.id"
      :title="row.title"
      :description="row.description"
      :icon="row.icon"
      :theme="row.theme"
      :data-test="'composition-' + row.id"
      :data-test-state="row.state"
    />
    <div v-if="errors.length" class="p-panel-gap">
      <InfoBox color="red" icon="bk_mdi_error" small>
        <ul>
          <li v-for="(error, index) in errors" :key="index">{{ error }}</li>
        </ul>
      </InfoBox>
    </div>
    <template #actions>
      <PanelAction
        :title="$t('compositionCompileAgain', 'Compile again')"
        icon="bk_mdi_refresh"
        :disabled="!canCompile || isCompiling"
        data-test="composition-compile"
        @click="compile"
      />
      <PanelAction
        :title="$t('compositionCopySource', 'Copy source')"
        icon="bk_mdi_content_copy"
        :disabled="sourceState !== 'paired'"
        @click="ui.copyTextToClipboard(source)"
      />
    </template>
  </PanelSection>
  <PanelSection
    :title="$t('compositionSource', 'Source')"
    :help="
      $t(
        'compositionSourceVerified',
        'The source of this composition. It changes through the assistant.',
      )
    "
  >
    <pre
      v-if="sourceState === 'paired'"
      class="font-mono text-sm p-panel-gap whitespace-pre-wrap break-words"
      data-test="composition-source"
      >{{ source }}</pre
    >
    <div v-else-if="sourceNotice" class="p-panel-gap">
      <InfoBox :text="sourceNotice" color="red" icon="bk_mdi_error" small />
    </div>
  </PanelSection>
</template>

<script lang="ts" setup>
import {
  computed,
  onMounted,
  ref,
  useBlokkli,
  useRuntimeConfig,
} from '#imports'
import type { BlokkliIcon } from '#blokkli-build/icons'
import { InfoBox } from '#blokkli/editor/components'
import PanelSection from '#blokkli/editor/components/Panel/Section/index.vue'
import PanelItem from '#blokkli/editor/components/Panel/Item/index.vue'
import PanelAction from '#blokkli/editor/components/Panel/Action/index.vue'
import { emitMessage } from '#blokkli/editor/events'
import { nodesInOrder } from '../../../shared/format'
import type { StoredComposition } from '../../../shared/format'
import { compileSource, hasCompileToken } from '../../../helpers/compile'
import { imageKeysOf, measureCompiledAgain, placeOf } from '../../measure'
import { readCompiled } from '../../../shared/convert'
import { readMeasured } from '../../../shared/measured'
import { scopeOf } from '../../../shared/scope'
import {
  asStoredComposition,
  verifyComposition,
  type CompositionPublicKey,
  type VerifyOutcome,
} from '../../../shared/verify'

// A composition's state for who may write compositions: whether its
// signature verifies and its images are measured, and its source, read-only:
// compositions change through the agent. The backend stores the source beside
// the signed output, which pages load without it: it's loaded here, and shown
// only if it belongs to the output (its scopeOf is the output's scope).
// "Compile again" compiles it anew with the current definitions, site classes
// and key, measures its images, and stores the new value at once.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

type Row = {
  id: 'signature' | 'images'
  /** For the tests: the outcome, or whether the images are measured. */
  state: string
  title: string
  description?: string
  icon: BlokkliIcon
  theme: 'mono' | 'lime' | 'yellow' | 'orange' | 'red'
}

const app = useBlokkli()
const { $t, adapter, permissions, state, ui } = app

const config = useRuntimeConfig().public.blokkli?.composition as
  | { publicKeys?: CompositionPublicKey[]; revokedKeys?: string[] }
  | undefined

const value = ref<StoredComposition | null>(asStoredComposition(props.data))
const outcome = ref<VerifyOutcome | null>(null)
const isCompiling = ref(false)
const errors = ref<string[]>([])
const hasToken = ref(false)

/** The stored source, once loaded and paired with the output. */
const source = ref('')
const sourceState = ref<'loading' | 'paired' | 'unpaired' | 'unavailable'>(
  'loading',
)

async function loadSource() {
  const compiled = value.value ? readCompiled(value.value.compiled) : null
  if (!compiled || compiled === 'newer' || !adapter.getCompositionSource) {
    sourceState.value = 'unavailable'
    return
  }
  try {
    const loaded = await adapter.getCompositionSource(props.uuid)
    if (loaded !== null && scopeOf(loaded) === compiled.scope) {
      source.value = loaded
      sourceState.value = 'paired'
    } else {
      sourceState.value = 'unpaired'
    }
  } catch {
    sourceState.value = 'unavailable'
  }
}

const sourceNotice = computed(() => {
  if (!value.value) return ''
  switch (sourceState.value) {
    case 'unpaired':
      return $t(
        'compositionSourceUnpaired',
        "The stored source doesn't belong to what the page shows. Ask the assistant to write the composition anew.",
      )
    case 'unavailable':
      return $t(
        'compositionSourceUnavailable',
        "The composition's source couldn't be loaded.",
      )
  }
  return ''
})

async function verify() {
  outcome.value = value.value
    ? await verifyComposition(
        value.value,
        config?.publicKeys ?? [],
        config?.revokedKeys ?? [],
      )
    : null
}

const signature = computed<Row | null>(() => {
  if (!value.value) {
    return {
      id: 'signature',
      state: 'empty',
      title: $t('compositionEmpty', 'Empty'),
      description: $t(
        'compositionEmptyDescription',
        'Ask the assistant to design one.',
      ),
      icon: 'bk_mdi_info-fill',
      theme: 'mono',
    }
  }
  switch (outcome.value) {
    case 'verified':
      return {
        id: 'signature',
        state: 'verified',
        title: $t('compositionSignatureVerified', 'Signature verified'),
        icon: 'bk_mdi_verified',
        theme: 'lime',
      }
    case 'revoked':
      return {
        id: 'signature',
        state: 'revoked',
        title: $t('compositionSignatureRevoked', 'Signed with a revoked key'),
        description: $t(
          'compositionSignatureRevokedDescription',
          "Shown without its styles until it's compiled again.",
        ),
        icon: 'bk_mdi_warning',
        theme: 'orange',
      }
    case 'invalid':
      return {
        id: 'signature',
        state: 'invalid',
        title: $t('compositionSignatureInvalid', "Signature doesn't verify"),
        description: $t(
          'compositionSignatureInvalidDescription',
          "Not shown until it's compiled again.",
        ),
        icon: 'bk_mdi_error',
        theme: 'red',
      }
    case 'unsupported':
      return {
        id: 'signature',
        state: 'unsupported',
        title: $t('compositionSignatureUnchecked', 'Signature not checked'),
        description: $t(
          'compositionSourceUnsupported',
          'This browser can only check signatures on an https address.',
        ),
        icon: 'bk_mdi_lock',
        theme: 'mono',
      }
  }
  return null
})

/**
 * Whether its images are measured: only a verified composition with images,
 * and only one in a field of the entity being edited is measured.
 */
const images = computed<Row | null>(() => {
  if (outcome.value !== 'verified' || !value.value) return null
  const compiled = readCompiled(value.value.compiled)
  if (!compiled || compiled === 'newer') return null
  if (!imageKeysOf(app, compiled.tree).length) return null
  const title = $t('compositionImagesUnmeasured', 'Images not measured')
  if (!placeOf(app, props.uuid)) {
    return {
      id: 'images',
      state: 'nested',
      title,
      description: $t(
        'compositionImagesNested',
        "Inside another block, they load at the composition's full width.",
      ),
      icon: 'bk_mdi_image',
      theme: 'mono',
    }
  }
  const keys = nodesInOrder(compiled.tree).flatMap((node) =>
    node.kind === 'child' ? [node.key] : [],
  )
  if (readMeasured(value.value.measured, value.value.signature, keys)) {
    return {
      id: 'images',
      state: 'measured',
      title: $t('compositionImagesMeasured', 'Images measured'),
      description: $t(
        'compositionImagesMeasuredDescription',
        "They load at the width they're shown at.",
      ),
      icon: 'bk_mdi_image',
      theme: 'lime',
    }
  }
  return {
    id: 'images',
    state: 'unmeasured',
    title,
    description: $t(
      'compositionImagesUnmeasuredDescription',
      "They load at the composition's full width until it's compiled again.",
    ),
    icon: 'bk_mdi_image',
    theme: 'yellow',
  }
})

const rows = computed(() =>
  [signature.value, images.value].filter((row): row is Row => !!row),
)

const canCompile = computed(
  () =>
    sourceState.value === 'paired' &&
    !!source.value &&
    hasToken.value &&
    permissions.hasPermission('write_compositions'),
)

async function checkToken() {
  hasToken.value = await hasCompileToken(adapter).catch(() => false)
}

/** Compiles the stored source again: the paragraphs it places stay as they are. */
async function compile() {
  isCompiling.value = true
  errors.value = []
  try {
    const result = await compileSource(adapter, source.value)
    if (!result) {
      errors.value = [
        $t(
          'compositionCompileNoToken',
          "You can't compile compositions: you may not write them.",
        ),
      ]
      return
    }
    if (result.success && result.source !== source.value) {
      // A compiler that removes more from it now: the stored source would no
      // longer belong to the new output. Only a whole write keeps them paired.
      errors.value = [
        $t(
          'compositionCompileChangesSource',
          'Compiled again, its source would change: ask the assistant to write the composition anew.',
        ),
      ]
    } else if (result.success) {
      // A write: its images are measured anew. Without a measurement, they
      // load at the frame's width.
      const measured = await measureCompiledAgain(app, props.uuid, result)
      const compiled = measured ? { ...result.value, measured } : result.value
      const stored = await state.mutateWithLoadingState(
        () =>
          adapter.updateOptions!([
            {
              uuid: props.uuid,
              key: props.optionKey,
              value: JSON.stringify(compiled),
            },
          ]),
        $t('complexOptionsSaveError', 'The data could not be saved.'),
      )
      if (stored) {
        value.value = compiled
        await verify()
        emitMessage(
          $t('compositionCompiled', 'The composition was compiled again.'),
          'success',
        )
      }
    } else {
      errors.value = result.errors.map((e) =>
        e.line ? `${e.line}: ${e.message}` : e.message,
      )
    }
  } catch {
    errors.value = [
      $t('compositionCompileFailed', 'The composition could not be compiled.'),
    ]
  } finally {
    isCompiling.value = false
  }
}

onMounted(() => Promise.all([verify(), loadSource(), checkToken()]))
</script>
