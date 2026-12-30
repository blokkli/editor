<template>
  <div>
    <div v-if="label" class="bk-form-label">
      {{ label }}<span v-if="required" class="bk-required-indicator">*</span>
    </div>
    <div
      class="bk-checkboxes"
      :class="{
        'bk-is-inline': inline,
      }"
    >
      <label
        v-for="option in options"
        :key="option.value"
        class="bk-checkbox flex-wrap"
      >
        <input
          :checked="isChecked(option.value)"
          type="checkbox"
          :value="option.value"
          :required
          :disabled
          data-test="form-checkbox-input"
          @change="toggleValue(option.value)"
        />
        <span>{{ option.label }}</span>
        <span
          v-if="option.description"
          data-test="form-option-description"
          class="block w-full pb-5 pl-24 text-sm font-normal text-mono-600 text-pretty"
          >{{ option.description }}</span
        >
      </label>
    </div>
    <div v-if="description" class="bk-form-description">{{ description }}</div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  id: string
  label?: string
  options: { value: string; label: string; description?: string }[]
  required?: boolean
  disabled?: boolean
  description?: string
  inline?: boolean
}>()

const value = defineModel<string[]>({ default: () => [] })

function isChecked(optionValue: string): boolean {
  return value.value.includes(optionValue)
}

function toggleValue(optionValue: string) {
  if (value.value.includes(optionValue)) {
    value.value = value.value.filter((v) => v !== optionValue)
  } else {
    value.value = [...value.value, optionValue]
  }
}
</script>
