<script setup>
import { reactive, ref, useTemplateRef } from 'vue'
import { z } from 'zod'
import * as abnormalitiesApi from '../../api/abnormalities'
import { ALL, useCrudList } from '../../composables/useCrudList'
import { useAuthStore } from '../../stores/auth'
import { setFormErrors } from '../../utils/formErrors'

definePage({ meta: { permission: 'masterdata:read' } })

const auth = useAuthStore()
const toast = useToast()

function toastError(error, title) {
  toast.add({
    title: title ?? error.message,
    description: title ? error.message : undefined,
    color: 'error',
    icon: 'i-lucide-circle-alert'
  })
}

// ---------------------------------------------------------------------------
// 1. Daftar
// ---------------------------------------------------------------------------

const { rows, meta, loading, error, reload, page, search, filters } = useCrudList(
  abnormalitiesApi.list,
  { filters: { active: ALL } }
)

const statusOptions = [
  { label: 'Semua status', value: ALL },
  { label: 'Aktif', value: 'true' },
  { label: 'Nonaktif', value: 'false' }
]

const columns = [
  { accessorKey: 'code', header: 'Kode' },
  { accessorKey: 'name', header: 'Nama Gangguan' },
  { accessorKey: 'isActive', header: 'Status' },
  { id: 'actions', header: '' }
]

// ---------------------------------------------------------------------------
// 2. Toggle status aktif
// ---------------------------------------------------------------------------

const togglingId = ref(null)

async function toggleActive(abnormality, isActive) {
  togglingId.value = abnormality.id
  try {
    const updated = await abnormalitiesApi.setActive(abnormality.id, isActive)
    rows.value = rows.value.map(row => (row.id === updated.id ? updated : row))
    toast.add({
      title: isActive ? `Abnormality ${abnormality.code} diaktifkan` : `Abnormality ${abnormality.code} dinonaktifkan`,
      color: 'success',
      icon: 'i-lucide-check'
    })
  } catch (err) {
    toastError(err, `Abnormality ${abnormality.code} gagal diubah`)
  } finally {
    togglingId.value = null
  }
}

// ---------------------------------------------------------------------------
// 3. Form tambah dan ubah
// ---------------------------------------------------------------------------

const schema = z.object({
  code: z.string().trim().min(1, 'Kode kendala wajib diisi').max(20, 'Maksimal 20 karakter'),
  name: z.string().trim().min(1, 'Nama kendala wajib diisi')
})

function emptyAbnormality() {
  return { code: '', name: '' }
}

const form = useTemplateRef('form')
const modalOpen = ref(false)
const editingId = ref(null)
const state = reactive(emptyAbnormality())
const saving = ref(false)

function openCreate() {
  editingId.value = null
  Object.assign(state, emptyAbnormality())
  modalOpen.value = true
}

function openEdit(abnormality) {
  editingId.value = abnormality.id
  Object.assign(state, {
    code: abnormality.code,
    name: abnormality.name
  })
  modalOpen.value = true
}

async function onSubmit(event) {
  saving.value = true

  try {
    if (editingId.value === null) {
      await abnormalitiesApi.create(event.data)
      toast.add({ title: 'Abnormality berhasil ditambahkan', color: 'success', icon: 'i-lucide-check' })
    } else {
      await abnormalitiesApi.update(editingId.value, event.data)
      toast.add({ title: 'Abnormality berhasil diperbarui', color: 'success', icon: 'i-lucide-check' })
    }
    modalOpen.value = false
    reload()
  } catch (err) {
    if (!setFormErrors(form.value, err)) toastError(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="abnormalities">
    <template #header>
      <UDashboardNavbar title="Abnormality">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <UButton
            v-if="auth.can('masterdata:write')"
            icon="i-lucide-plus"
            label="Tambah abnormality"
            @click="openCreate"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Cari kode atau nama gangguan…"
            class="w-full sm:w-64"
          />
          <USelect
            v-model="filters.active"
            :items="statusOptions"
            class="w-40"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Daftar abnormality gagal dimuat"
        :description="error.message"
        :actions="[{ label: 'Coba lagi', icon: 'i-lucide-refresh-cw', color: 'error', variant: 'outline', onClick: reload }]"
      />

      <UTable
        v-else
        :data="rows"
        :columns="columns"
        :loading="loading"
        class="shrink-0"
      >
        <template #code-cell="{ row }">
          <span class="font-medium font-mono">{{ row.original.code }}</span>
        </template>

        <template #isActive-cell="{ row }">
          <USwitch
            v-if="auth.can('masterdata:write')"
            :model-value="row.original.isActive"
            :label="row.original.isActive ? 'Aktif' : 'Nonaktif'"
            :loading="togglingId === row.original.id"
            :disabled="togglingId === row.original.id"
            @update:model-value="value => toggleActive(row.original, value)"
          />
          <UBadge
            v-else
            :label="row.original.isActive ? 'Aktif' : 'Nonaktif'"
            :color="row.original.isActive ? 'success' : 'neutral'"
            variant="subtle"
          />
        </template>

        <template #actions-cell="{ row }">
          <UButton
            v-if="auth.can('masterdata:write')"
            icon="i-lucide-pencil"
            color="neutral"
            variant="ghost"
            :aria-label="`Ubah abnormality ${row.original.code}`"
            @click="openEdit(row.original)"
          />
        </template>

        <template #empty>
          <UEmpty
            icon="i-lucide-triangle-alert"
            :title="search || filters.active !== ALL ? 'Tidak ada abnormality yang cocok' : 'Belum ada abnormality'"
            :description="search || filters.active !== ALL ? 'Ubah kata kunci atau filter status.' : 'Daftar kendala yang ditambahkan akan tampil di sini.'"
            variant="naked"
          />
        </template>
      </UTable>

      <div v-if="!error" class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-default pt-4">
        <p class="text-sm text-muted">
          Total {{ meta.total }} abnormality
        </p>
        <UPagination
          v-model:page="page"
          :total="meta.total"
          :items-per-page="meta.limit"
        />
      </div>
    </template>
  </UDashboardPanel>

  <UModal
    v-model:open="modalOpen"
    :title="editingId === null ? 'Tambah abnormality' : 'Ubah abnormality'"
    description="Masukkan kode dan deskripsi kendala / gangguan yang terjadi pada lini produksi."
  >
    <template #body>
      <UForm
        ref="form"
        :schema="schema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Kode Abnormality" name="code" required>
          <UInput v-model="state.code" placeholder="Contoh: AB-05" class="w-full font-mono" />
        </UFormField>

        <UFormField label="Nama Gangguan / Kendala" name="name" required>
          <UInput v-model="state.name" placeholder="Contoh: Tekanan Hidrolik Turun" class="w-full" />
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

