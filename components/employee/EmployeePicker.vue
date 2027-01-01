<!-- Who the Employee Overview is about: one person back or on, or any part of a name. -->
<template>
  <div class="relative flex min-w-0 gap-2" @keydown.esc="close">
    <button v-if="modelValue" type="button" class="btn-line px-3" :disabled="!before" @click="before && choose(before)">‹ Previous</button>
    <div class="min-w-0 flex-1 sm:w-52 sm:flex-none">
      <label class="sr-only" :for="`${id}-find`">Find a person</label>
      <input
        :id="`${id}-find`" v-model="typed" class="field" placeholder="Find a person" autocomplete="off"
        role="combobox" aria-autocomplete="list" :aria-expanded="open" :aria-controls="`${id}-list`" :aria-activedescendant="lit ? `${id}-${lit.id}` : undefined"
        @focus="show" @click="show" @input="show" @blur="close" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="lit && choose(lit)"
      />
    </div>
    <button v-if="modelValue" type="button" class="btn-line px-3" :disabled="!after" @click="after && choose(after)">Next ›</button>
    <div v-if="open" class="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border border-gray-300 bg-white py-1 shadow-lg" @mousedown.prevent>
      <ul :id="`${id}-list`" role="listbox" aria-label="People">
        <li
          v-for="(p, i) in shown" :id="`${id}-${p.id}`" :key="p.id" role="option" :aria-selected="p.id === modelValue"
          class="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 text-sm text-gray-900 sm:min-h-[36px]" :class="i === at ? 'bg-blue-50' : 'hover:bg-gray-50'"
          @click="choose(p)"
        ><span class="min-w-0 break-words" :class="p.id === modelValue ? 'font-semibold' : ''">{{ nameOf(p) }}</span><span v-if="p.is_active === false" class="flex-none text-gray-600">Inactive</span></li>
      </ul>
      <p v-if="!shown.length" class="px-3 py-2 text-sm text-gray-600" role="status">Nobody here is called "{{ typed.trim() }}".</p>
    </div>
  </div>
</template>

<script setup lang="ts">
interface Person { id: string; first_name: string; last_name: string; is_active?: boolean }
const props = defineProps<{ people: Person[]; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [id: string] }>()

const id = useId()
const nameOf = (p: Person) => `${p.last_name}, ${p.first_name}`
// The people who left come after everyone who is here.
const all = computed(() => [...props.people].sort((a, b) => Number(a.is_active === false) - Number(b.is_active === false) || nameOf(a).localeCompare(nameOf(b))))
const place = computed(() => all.value.findIndex((p) => p.id === props.modelValue))
const before = computed(() => (place.value > 0 ? all.value[place.value - 1] : undefined))
const after = computed(() => (place.value >= 0 ? all.value[place.value + 1] : undefined))

const typed = ref('')
const open = ref(false)
const at = ref(0)
/** Every word typed is in the name, so "riley c" finds Carter, Riley. */
const shown = computed(() => {
  const words = typed.value.toLowerCase().split(/[\s,]+/).filter(Boolean)
  return all.value.filter((p) => words.every((w) => nameOf(p).toLowerCase().includes(w)))
})
/** The one Enter picks. */
const lit = computed(() => (open.value ? shown.value[at.value] : undefined))
watch(typed, () => { at.value = 0 })
const show = () => { open.value = true }
const close = () => { open.value = false; typed.value = '' }
const move = (by: number) => {
  if (!open.value) return show()
  at.value = Math.min(Math.max(at.value + by, 0), shown.value.length - 1)
  nextTick(() => document.getElementById(`${id}-${shown.value[at.value]?.id}`)?.scrollIntoView({ block: 'nearest' }))
}
const choose = (p: Person) => { emit('update:modelValue', p.id); close() }
</script>
