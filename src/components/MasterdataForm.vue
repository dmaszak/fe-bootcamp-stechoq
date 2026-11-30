<script setup>
import { computed, reactive, ref, useTemplateRef } from 'vue'
import { z } from 'zod'
import { createMasterdataApi } from '../api/masterdata'
import { CONFLICT_FIELDS } from '../config/masterdata'
import { setFormErrors } from '../utils/formErrors'

const props = defineProps({
  config: { type: Object, required: true },
  lookupOptions: { type: Object, required: true }
})
const emit = defineEmits(['saved'])
const toast = useToast()
const fields = props.config.fields
const api = createMasterdataApi(props.config.resource, fields.map(field => field.key))
const form = useTemplateRef('form')
const modalOpen = ref(false)
const editingId = ref(null)
const saving = ref(false)

const schema = computed(() => z.object(Object.fromEntries(fields.map((field) => {
  let fieldSchema
  if (field.options) {
    fieldSchema = z.enum(field.options, { error: `Pilih ${field.label.toLowerCase()}` })
  } else if (field.type === 'number') {
    fieldSchema = z.number({ error: `${field.label} wajib diisi` }).positive(`${field.label} harus lebih besar dari 0`)
    if (field.integer) fieldSchema = fieldSchema.int('Harus bilangan bulat')
  } else if (field.type === 'select') {
    fieldSchema = z.number({ error: `${field.label} wajib dipilih` }).int()
  } else if (field.type === 'multi-select') {
    fieldSchema = z.array(z.number().int())
  } else if (field.type === 'password') {
    fieldSchema = editingId.value === null
      ? z.string().min(8, 'Kata sandi minimal 8 karakter')
      : z.string().refine(value => !value || value.length >= 8, 'Kata sandi minimal 8 karakter')
  } else {
    fieldSchema = z.string().trim()
    if (!field.optional) fieldSchema = fieldSchema.min(1, `${field.label} wajib diisi`)
    if (field.pattern) fieldSchema = fieldSchema.regex(field.pattern, `Format ${field.label.toLowerCase()} tidak valid`)
  }
  return [field.key, fieldSchema]
}))))


function defaultValue(field) {
  if (field.type === 'number') return 1
  if (field.type === 'multi-select') return []
  if (field.type === 'select') return null
  return ''
}

const state = reactive(Object.fromEntries(fields.map(field => [field.key, defaultValue(field)])))
const modalTitle = computed(() => `${editingId.value === null ? 'Tambah' : 'Ubah'} ${props.config.singular}`)


function openCreate() {
  editingId.value = null
  for (const field of fields) {
    state[field.key] = defaultValue(field)
  }
  modalOpen.value = true
}

function openEdit(row) {
  editingId.value = row.id
  for (const field of fields) {
    state[field.key] = field.type === 'password' ? '' : (row[field.key] ?? defaultValue(field))
  }
  modalOpen.value = true
}

async function onSubmit(event) {
  saving.value = true
  try {
    if (editingId.value === null) {
      const created = await api.create(event.data)
      emit('saved', created)
      toast.add({ title: `${props.config.title} ditambahkan`, color: 'success', icon: 'i-lucide-check' })
    } else {
      const updated = await api.update(editingId.value, event.data)
      emit('saved', updated)
      toast.add({ title: `${props.config.title} diperbarui`, color: 'success', icon: 'i-lucide-check' })
    }
    modalOpen.value = false
  } catch (err) {
    if (!setFormErrors(form.value, err, CONFLICT_FIELDS)) toast.add({ title: err.message, color: 'error' })
  } finally {
    saving.value = false
  }
}

defineExpose({ openCreate, openEdit })
</script>

<template>
  <UModal v-model:open="modalOpen" :title="modalTitle">
    <template #body>
      <UForm
        ref="form"
        :schema="schema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField
          v-for="field in fields"
          :key="field.key"
          :label="field.label"
          :name="field.key"
          :required="!field.optional && field.type !== 'multi-select' && (field.type !== 'password' || editingId === null)"
        >
          <UInput
            v-if="!field.type || ['email', 'password'].includes(field.type)"
            v-model="state[field.key]"
            :type="field.type ?? 'text'"
            :placeholder="field.placeholder"
            :disabled="field.readonlyOnEdit && editingId !== null"
            class="w-full"
          />
          <UInputNumber
            v-else-if="field.type === 'number'"
            v-model="state[field.key]"
            :min="field.integer ? 1 : 0.01"
            :step="field.integer ? 1 : 0.1"
            class="w-full"
          />
          <USelect
            v-else-if="field.type === 'select'"
            v-model="state[field.key]"
            :items="field.options ?? lookupOptions[field.key] ?? []"
            value-key="value"
            :placeholder="`Pilih ${field.label.toLowerCase()}`"
            class="w-full"
          />
          <USelectMenu
            v-else-if="field.type === 'multi-select'"
            v-model="state[field.key]"
            :items="lookupOptions[field.key] ?? []"
            value-key="value"
            multiple
            :placeholder="`Pilih ${field.label.toLowerCase()}`"
            class="w-full"
          />
        </UFormField>

        <div class="flex justify-end gap-2">
          <UButton
            label="Batal"
            color="neutral"
            variant="outline"
            @click="modalOpen = false"
          />
          <UButton type="submit" label="Simpan" :loading="saving" />
        </div>
      </UForm>
    </template>
  </UModal>
</template>
