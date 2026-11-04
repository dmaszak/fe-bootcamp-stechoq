<script setup>
import { reactive, ref, useTemplateRef } from 'vue'
import { z } from 'zod'
import * as itemsApi from '../../api/items'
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
  itemsApi.list,
  { filters: { active: ALL } }
)

const statusOptions = [
  { label: 'Semua status', value: ALL },
  { label: 'Aktif', value: 'true' },
  { label: 'Nonaktif', value: 'false' }
]

const columns = [
  { accessorKey: 'partNumber', header: 'Nomor Part' },
  { accessorKey: 'partName', header: 'Nama Part' },
  { accessorKey: 'plannedCtSec', header: 'Cycle Time Rencana' },
  { accessorKey: 'isActive', header: 'Status' },
  { id: 'actions', header: '' }
]

// ---------------------------------------------------------------------------
// 2. Toggle status aktif
// ---------------------------------------------------------------------------

const togglingId = ref(null)

async function toggleActive(item, isActive) {
  togglingId.value = item.id
  try {
    const updated = await itemsApi.setActive(item.id, isActive)
    rows.value = rows.value.map(row => (row.id === updated.id ? updated : row))
    toast.add({
      title: isActive ? `Item ${item.partNumber} diaktifkan` : `Item ${item.partNumber} dinonaktifkan`,
      color: 'success',
      icon: 'i-lucide-check'
    })
  } catch (err) {
    toastError(err, `Item ${item.partNumber} gagal diubah`)
  } finally {
    togglingId.value = null
  }
}

// ---------------------------------------------------------------------------
// 3. Form tambah dan ubah
// ---------------------------------------------------------------------------

const schema = z.object({
  partNumber: z.string().trim().min(1, 'Nomor part wajib diisi').max(50, 'Maksimal 50 karakter'),
  partName: z.string().trim().min(1, 'Nama part wajib diisi'),
  plannedCtSec: z.number({ error: 'Cycle time wajib diisi' }).int('Harus bilangan bulat').min(1, 'Cycle time minimal 1 detik')
})

function emptyItem() {
  return { partNumber: '', partName: '', plannedCtSec: 30 }
}

const form = useTemplateRef('form')
const modalOpen = ref(false)
const editingId = ref(null)
const state = reactive(emptyItem())
const saving = ref(false)

function openCreate() {
  editingId.value = null
  Object.assign(state, emptyItem())
  modalOpen.value = true
}

function openEdit(item) {
  editingId.value = item.id
  Object.assign(state, {
    partNumber: item.partNumber,
    partName: item.partName,
    plannedCtSec: Number(item.plannedCtSec)
  })
  modalOpen.value = true
}

async function onSubmit(event) {
  saving.value = true

  try {
    if (editingId.value === null) {
      await itemsApi.create(event.data)
      toast.add({ title: 'Item berhasil ditambahkan', color: 'success', icon: 'i-lucide-check' })
    } else {
      await itemsApi.update(editingId.value, event.data)
      toast.add({ title: 'Item berhasil diperbarui', color: 'success', icon: 'i-lucide-check' })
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
  <UDashboardPanel id="items">
    <template #header>
      <UDashboardNavbar title="Item / Part">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <UButton
            v-if="auth.can('masterdata:write')"
            icon="i-lucide-plus"
            label="Tambah item"
            @click="openCreate"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Cari nomor atau nama part…"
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
        title="Daftar item gagal dimuat"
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
        <template #partNumber-cell="{ row }">
          <span class="font-medium font-mono">{{ row.original.partNumber }}</span>
        </template>

        <template #plannedCtSec-cell="{ row }">
          <span class="tabular-nums font-mono">{{ row.original.plannedCtSec }} detik</span>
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
            :aria-label="`Ubah item ${row.original.partNumber}`"
            @click="openEdit(row.original)"
          />
        </template>

        <template #empty>
          <UEmpty
            icon="i-lucide-package"
            :title="search || filters.active !== ALL ? 'Tidak ada item yang cocok' : 'Belum ada item'"
            :description="search || filters.active !== ALL ? 'Ubah kata kunci atau filter status.' : 'Item yang ditambahkan akan tampil di sini.'"
            variant="naked"
          />
        </template>
      </UTable>

      <div v-if="!error" class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-default pt-4">
        <p class="text-sm text-muted">
          Total {{ meta.total }} item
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
    :title="editingId === null ? 'Tambah item' : 'Ubah item'"
    description="Masukkan nomor part, nama part, dan estimasi waktu siklus (cycle time) standar."
  >
    <template #body>
      <UForm
        ref="form"
        :schema="schema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Nomor Part" name="partNumber" required>
          <UInput v-model="state.partNumber" placeholder="Contoh: P-005" class="w-full font-mono" />
        </UFormField>

        <UFormField label="Nama Part" name="partName" required>
          <UInput v-model="state.partName" placeholder="Contoh: Bracket Cover" class="w-full" />
        </UFormField>

        <UFormField label="Cycle Time Rencana (detik)" name="plannedCtSec" required>
          <UInputNumber
            v-model="state.plannedCtSec"
            :min="1"
            :step="1"
            class="w-40"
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

