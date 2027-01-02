import { defineEditorComponent } from '#blokkli/editor/composables'
import Checkboxes from './index.vue'

const fruits = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry' },
  { value: 'durian', label: 'Durian' },
]

export default defineEditorComponent({
  id: 'form-checkboxes',
  label: 'Checkboxes',
  category: 'Form',
  component: Checkboxes,
  description:
    'Multi-value checkbox group. `v-model` binds an array of selected option values.',
  variants: [
    {
      label: 'Default',
      props: {
        id: 'fruits',
        label: 'Favorite fruits',
        description: 'Pick all that apply.',
        options: fruits,
        modelValue: ['apple', 'cherry'],
      },
    },
    {
      label: 'Options with a description',
      description:
        'An option may say what it means below its label. Not every option needs to.',
      props: {
        id: 'fruits-described',
        label: 'Favorite fruits',
        options: [
          {
            value: 'apple',
            label: 'Apple',
            description: 'Crisp and a little sour. Keeps for weeks.',
          },
          {
            value: 'banana',
            label: 'Banana',
            description: 'Sweet, and best when its skin has brown spots.',
          },
          { value: 'cherry', label: 'Cherry' },
        ],
        modelValue: ['apple'],
      },
    },
    {
      label: 'Inline',
      description: 'Options laid out horizontally.',
      props: {
        id: 'fruits-inline',
        label: 'Favorite fruits',
        options: fruits,
        modelValue: [],
        inline: true,
      },
    },
    {
      label: 'Required & disabled',
      props: {
        id: 'fruits-disabled',
        label: 'Locked selection',
        options: fruits,
        modelValue: ['banana'],
        required: true,
        disabled: true,
      },
    },
  ],
})
