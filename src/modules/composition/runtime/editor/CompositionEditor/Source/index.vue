<template>
  <div class="flex flex-col gap-10">
    <p class="text-sm text-mono-700">{{ status }}</p>
    <p v-if="sourceNotice" class="text-sm text-red-normal">
      {{ sourceNotice }}
    </p>
    <p
      v-if="isUnmeasured && canCompile"
      class="text-sm text-mono-700"
      data-test="composition-unmeasured"
    >
      {{
        $t(
          'compositionSourceUnmeasured',
          "Its images aren't measured yet, so they load at the composition's full width. Compiling it again measures them.",
        )
      }}
    </p>
    <div v-if="canCompile" class="flex items-center gap-10">
      <button
        type="button"
        class="bk-button bk-scheme-accent bk-is-small"
        :disabled="isCompiling"
        data-test="composition-compile"
        @click="compile"
      >
        {{ $t('compositionCompileAgain', 'Compile again') }}
      </button>
    </div>
    <ul v-if="errors.length" class="text-sm text-red-normal">
      <li v-for="(error, index) in errors" :key="index">{{ error }}</li>
    </ul>
    <pre
      class="overflow-auto whitespace-pre-wrap font-mono text-sm p-10 border border-mono-300 rounded"
      >{{ source }}</pre
    >
  </div>
</template>

<script lang="ts" setup>
import {
  computed,
  onMounted,
  ref,
  useBlokkli,
  useRuntimeConfig,
} from '#imports'
import { nodesInOrder } from '../../../shared/format'
import type { StoredComposition } from '../../../shared/format'
import { compileSource } from '../../../helpers/compile'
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

// The composition's source, read-only: compositions change through the agent.
// The backend stores it beside the signed output, which pages load without it:
// it's loaded here, and shown only if it belongs to the output (its scopeOf is
// the output's scope). For one whose signature doesn't verify (or whose key was
// revoked), or whose images aren't measured, who may write compositions
// compiles it again from its source, and the new value is stored at once.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

const app = useBlokkli()
const { $t, adapter, permissions, state } = app

const config = useRuntimeConfig().public.blokkli?.composition as
  | { publicKeys?: CompositionPublicKey[]; revokedKeys?: string[] }
  | undefined

const value = ref<StoredComposition | null>(asStoredComposition(props.data))
const outcome = ref<VerifyOutcome | null>(null)
const isCompiling = ref(false)
const errors = ref<string[]>([])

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
    case 'loading':
      return ''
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

const status = computed(() => {
  switch (outcome.value) {
    case 'verified':
      return $t(
        'compositionSourceVerified',
        'The source of this composition. It changes through the assistant.',
      )
    case 'revoked':
      return $t(
        'compositionSourceRevoked',
        'Signed with a revoked key: shown without its styles until it is compiled again.',
      )
    case 'invalid':
      return $t(
        'compositionSourceInvalid',
        "Its signature doesn't verify, so it isn't shown until it is compiled again.",
      )
    case 'unsupported':
      return $t(
        'compositionSourceUnsupported',
        'This browser can only check signatures on an https address.',
      )
  }
  return value.value
    ? ''
    : $t('compositionSourceEmpty', 'This composition is empty.')
})

/**
 * A verified composition with images but no measurement of this output: one
 * the CLI compiled (the bakes), or a write that couldn't measure. Only one in
 * a field of the entity being edited is measured.
 */
const isUnmeasured = computed(() => {
  if (outcome.value !== 'verified' || !value.value) return false
  const compiled = readCompiled(value.value.compiled)
  if (!compiled || compiled === 'newer' || !placeOf(app, props.uuid)) {
    return false
  }
  const keys = nodesInOrder(compiled.tree).flatMap((node) =>
    node.kind === 'child' ? [node.key] : [],
  )
  return (
    imageKeysOf(app, compiled.tree).length > 0 &&
    !readMeasured(value.value.measured, value.value.signature, keys)
  )
})

const canCompile = computed(
  () =>
    sourceState.value === 'paired' &&
    !!source.value &&
    !!adapter.getAuthToken &&
    permissions.hasPermission('write_compositions') &&
    (outcome.value === 'invalid' ||
      outcome.value === 'revoked' ||
      isUnmeasured.value),
)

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

onMounted(() => Promise.all([verify(), loadSource()]))
</script>
