<template>
  <div class="flex flex-col h-full p-20 gap-10">
    <p class="text-sm text-mono-700">{{ status }}</p>
    <div v-if="canCompile" class="flex items-center gap-10">
      <button
        type="button"
        class="bk-button bk-scheme-accent bk-is-small"
        :disabled="isCompiling"
        @click="compile"
      >
        {{ $t('compositionCompileAgain', 'Compile again') }}
      </button>
    </div>
    <ul v-if="errors.length" class="text-sm text-red-normal">
      <li v-for="(error, index) in errors" :key="index">{{ error }}</li>
    </ul>
    <pre
      class="flex-1 overflow-auto whitespace-pre-wrap font-mono text-sm p-10 border border-mono-300 rounded"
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
import {
  COMPOSITION_COMPILE_ROUTE,
  type CompositionCompileResponse,
  type StoredComposition,
} from '../shared/format'
import {
  asStoredComposition,
  verifyComposition,
  type CompositionPublicKey,
  type VerifyOutcome,
} from '../shared/verify'

// The composition's source, read-only: compositions change through the agent.
// For one whose signature doesn't verify (or whose key was revoked), who may
// write compositions compiles it again from its source. The overlay saves the
// value on every close, so getData() returns the new one, else the stored one.
const props = defineProps<{
  data: StoredComposition | null
  uuid: string
  optionKey: string
}>()

const { $t, adapter, permissions } = useBlokkli()

const config = useRuntimeConfig().public.blokkli?.composition as
  | { publicKeys?: CompositionPublicKey[]; revokedKeys?: string[] }
  | undefined

const value = ref<StoredComposition | null>(asStoredComposition(props.data))
const outcome = ref<VerifyOutcome | null>(null)
const isCompiling = ref(false)
const errors = ref<string[]>([])

/** The source is part of what's signed: readable whatever the outcome. */
const source = computed(() => {
  if (!value.value) return ''
  try {
    const compiled = JSON.parse(value.value.compiled) as { source?: unknown }
    return typeof compiled.source === 'string' ? compiled.source : ''
  } catch {
    return ''
  }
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

const canCompile = computed(
  () =>
    !!source.value &&
    !!adapter.getAuthToken &&
    permissions.hasPermission('write_compositions') &&
    (outcome.value === 'invalid' || outcome.value === 'revoked'),
)

/** Compiles the stored source again: the paragraphs it places stay as they are. */
async function compile() {
  isCompiling.value = true
  errors.value = []
  try {
    const authToken = await adapter.getAuthToken?.('composition')
    if (!authToken) {
      errors.value = [
        $t(
          'compositionCompileNoToken',
          "You can't compile compositions: you may not write them.",
        ),
      ]
      return
    }
    const result = await $fetch<CompositionCompileResponse>(
      COMPOSITION_COMPILE_ROUTE,
      { method: 'POST', body: { authToken, source: source.value } },
    )
    if (result.success) {
      value.value = result.value
      await verify()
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

onMounted(verify)

defineExpose({
  getData(): StoredComposition | null {
    return value.value ?? props.data
  },
})
</script>
