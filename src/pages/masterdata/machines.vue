<script setup>
import { reactive, ref, useTemplateRef } from 'vue'
import { z } from 'zod'
import * as machinesApi from '../../api/machines'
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
  machinesApi.list,
  { filters: { active: ALL } }
)

const statusOptions = [
  { label: 'Semua status', value: ALL },
  { label: 'Aktif', value: 'true' },
  { label: 'Nonaktif', value: 'false' }
]

const columns = [
  { accessorKey: 'code', header: 'Kode' },
  { accessorKey: 'name', header: 'Nama Mesin' },
  { accessorKey: 'line', header: 'Lini Produksi' },
  { accessorKey: 'isActive', header: 'Status' },
  { id: 'actions', header: '' }
]

// ---------------------------------------------------------------------------
// 2. Toggle status aktif
// ---------------------------------------------------------------------------

const togglingId = ref(null)

async function toggleActive(machine, isActive) {
  togglingId.value = machine.id
  try {
    const updated = await machinesApi.setActive(machine.id, isActive)
    rows.value = rows.value.map(row => (row.id === updated.id ? updated : row))
    toast.add({
      title: isActive ? `Mesin ${machine.code} diaktifkan` : `Mesin ${machine.code} dinonaktifkan`,
      color: 'success',
      icon: 'i-lucide-check'
    })
  } catch (err) {
    toastError(err, `Mesin ${machine.code} gagal diubah`)
  } finally {
    togglingId.value = null
  }
}

// ---------------------------------------------------------------------------
// 3. Form tambah dan ubah
// ---------------------------------------------------------------------------

const schema = z.object({
  code: z.string().trim().min(1, 'Kode mesin wajib diisi').max(20, 'Maksimal 20 karakter'),
  name: z.string().trim().min(1, 'Nama mesin wajib diisi'),
  line: z.string().trim().min(1, 'Lini produksi wajib diisi')
})

function emptyMachine() {
  return { code: '', name: '', line: '' }
}

const form = useTemplateRef('form')
const modalOpen = ref(false)
const editingId = ref(null)
const state = reactive(emptyMachine())
const saving = ref(false)

function openCreate() {
  editingId.value = null
  Object.assign(state, emptyMachine())
  modalOpen.value = true
}

function openEdit(machine) {
  editingId.value = machine.id
  Object.assign(state, {
    code: machine.code,
    name: machine.name,
    line: machine.line
  })
  modalOpen.value = true
}

async function onSubmit(event) {
  saving.value = true

  try {
    if (editingId.value === null) {
      await machinesApi.create(event.data)
      toast.add({ title: 'Mesin berhasil ditambahkan', color: 'success', icon: 'i-lucide-check' })
    } else {
      await machinesApi.update(editingId.value, event.data)
      toast.add({ title: 'Mesin berhasil diperbarui', color: 'success', icon: 'i-lucide-check' })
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
  <UDashboardPanel id="machines">
    <template #header>
      <UDashboardNavbar title="Mesin">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <UButton
            v-if="auth.can('masterdata:write')"
            icon="i-lucide-plus"
            label="Tambah mesin"
            @click="openCreate"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Cari kode atau nama mesin…"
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
        title="Daftar mesin gagal dimuat"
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
            :aria-label="`Ubah mesin ${row.original.code}`"
            @click="openEdit(row.original)"
          />
        </template>

        <template #empty>
          <UEmpty
            icon="i-lucide-cog"
            :title="search || filters.active !== ALL ? 'Tidak ada mesin yang cocok' : 'Belum ada mesin'"
            :description="search || filters.active !== ALL ? 'Ubah kata kunci atau filter status.' : 'Mesin yang ditambahkan akan tampil di sini.'"
            variant="naked"
          />
        </template>
      </UTable>

      <div v-if="!error" class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-default pt-4">
        <p class="text-sm text-muted">
          Total {{ meta.total }} mesin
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
    :title="editingId === null ? 'Tambah mesin' : 'Ubah mesin'"
    description="Masukkan informasi mesin dan penempatan lini produksinya."
  >
    <template #body>
      <UForm
        ref="form"
        :schema="schema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Kode Mesin" name="code" required>
          <UInput v-model="state.code" placeholder="Contoh: MC-04" class="w-full font-mono" />
        </UFormField>

        <UFormField label="Nama Mesin" name="name" required>
          <UInput v-model="state.name" placeholder="Contoh: Press 04" class="w-full" />
        </UFormField>

        <UFormField label="Lini Produksi" name="line" required>
          <UInput v-model="state.line" placeholder="Contoh: Line A" class="w-full" />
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

