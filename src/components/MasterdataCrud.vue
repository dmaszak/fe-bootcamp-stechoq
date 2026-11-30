<script setup>
import { onMounted, reactive, ref, useTemplateRef } from 'vue'
import { createMasterdataApi } from '../api/masterdata'
import { listOptions } from '../api/lookups'
import { ALL, useCrudList } from '../composables/useCrudList'
import { useAuthStore } from '../stores/auth'
import MasterdataForm from './MasterdataForm.vue'

const props = defineProps({
  config: {
    type: Object,
    required: true
  }
})

const auth = useAuthStore()
const toast = useToast()
const fields = props.config.fields
const api = createMasterdataApi(props.config.resource, fields.map(field => field.key))
const { rows, meta, loading, error, reload, page, search, filters } = useCrudList(
  api.list,
  { filters: { active: ALL, ...(props.config.roleFilter ? { roleId: ALL } : {}) } }
)

const statusOptions = [
  { label: 'Semua status', value: ALL },
  { label: 'Aktif', value: 'true' },
  { label: 'Nonaktif', value: 'false' }
]
const columns = [
  ...fields
    .filter(field => field.table !== false)
    .map(field => ({ accessorKey: field.key, header: field.label })),
  { accessorKey: 'isActive', header: 'Status' },
  { id: 'actions', header: '' }
]
const lookupOptions = reactive({})
const lookupError = ref(null)
const editor = useTemplateRef('editor')
const togglingId = ref(null)
function toastError(err, title) {
  toast.add({
    title: title ?? err.message,
    description: title ? err.message : undefined,
    color: 'error',
    icon: 'i-lucide-circle-alert'
  })
}

onMounted(async () => {
  const lookups = fields.filter(field => field.lookup)
  try {
    await Promise.all(lookups.map(async (field) => {
      const label = row => row.code ?? row.partNumber ?? row.name
      lookupOptions[field.key] = await listOptions(field.lookup, label, { activeOnly: false })
    }))
  } catch (err) {
    lookupError.value = err
  }
})

async function toggleActive(row, isActive) {
  togglingId.value = row.id
  try {
    await api.setActive(row.id, isActive)
    toast.add({
      title: `${props.config.title} ${row.name ?? row.partName} ${isActive ? 'diaktifkan' : 'dinonaktifkan'}`,
      color: 'success',
      icon: 'i-lucide-check'
    })
    await reload()
  } catch (err) {
    toastError(err, `${props.config.title} gagal diubah`)
  } finally {
    togglingId.value = null
  }
}

function selectedLabel(key, value) {
  return lookupOptions[key]?.find(option => option.value === value)?.label ?? '-'
}

function selectedLabels(key, values) {
  return (values ?? []).map(value => selectedLabel(key, value)).join(', ') || '-'
}
</script>

<template>
  <UDashboardPanel :id="`masterdata-${config.resource.slice(1)}`">
    <template #header>
      <UDashboardNavbar :title="config.title">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <UButton
            v-if="auth.can('masterdata:write')"
            icon="i-lucide-plus"
            :label="`Tambah ${config.singular}`"
            @click="editor?.openCreate()"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            :placeholder="`Cari ${config.title.toLowerCase()}…`"
            class="w-full sm:w-64"
          />
          <USelect v-model="filters.active" :items="statusOptions" class="w-40" />
          <USelect
            v-if="config.roleFilter"
            v-model="filters.roleId"
            :items="[{ label: 'Semua peran', value: ALL }, ...(lookupOptions.roleId ?? []).map(option => ({ ...option, value: String(option.value) }))]"
            value-key="value"
            class="w-40"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UAlert
        v-if="config.notice"
        color="info"
        variant="subtle"
        icon="i-lucide-info"
        :description="config.notice"
      />
      <UAlert
        v-if="lookupError"
        color="error"
        variant="subtle"
        title="Pilihan form gagal dimuat"
        :description="lookupError.message"
      />
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="`${config.title} gagal dimuat`"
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
        <template #line-header="{ column }">
          <UButton
            label="Lini produksi"
            color="neutral"
            variant="ghost"
            :icon="{ asc: 'i-lucide-arrow-up', desc: 'i-lucide-arrow-down' }[column.getIsSorted()] ?? 'i-lucide-arrow-up-down'"
            @click="column.getToggleSortingHandler()?.($event)"
          />
        </template>
        <template #code-cell="{ row }">
          <ULink
            v-if="config.resource === '/machines'"
            :to="`/masterdata/machines/${row.original.id}`"
            class="font-medium underline"
          >
            {{ row.original.code }}
          </ULink>
          <span v-else>{{ row.original.code }}</span>
        </template>
        <template #roleId-cell="{ row }">
          {{ selectedLabel('roleId', row.original.roleId) }}
        </template>
        <template #machineIds-cell="{ row }">
          {{ selectedLabels('machineIds', row.original.machineIds) }}
        </template>
        <template #itemIds-cell="{ row }">
          {{ selectedLabels('itemIds', row.original.itemIds) }}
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
            :aria-label="`Ubah ${config.singular} ${row.original.name ?? row.original.partName ?? row.original.email}`"
            @click="editor?.openEdit(row.original)"
          />
        </template>

        <template #empty>
          <UEmpty
            :icon="config.icon"
            :title="search || filters.active !== ALL ? `Tidak ada ${config.title.toLowerCase()} yang cocok` : `Belum ada ${config.title.toLowerCase()}`"
            description="Ubah kata kunci atau filter, atau tambahkan data baru."
            variant="naked"
          />
        </template>
      </UTable>

      <div v-if="!error" class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-default pt-4">
        <p class="text-sm text-muted">
          Total {{ meta.total }} {{ config.title.toLowerCase() }}
        </p>
        <UPagination v-model:page="page" :total="meta.total" :items-per-page="meta.limit" />
      </div>
    </template>
  </UDashboardPanel>

  <MasterdataForm
    ref="editor"
    :config="config"
    :lookup-options="lookupOptions"
    @saved="reload"
  />
</template>
