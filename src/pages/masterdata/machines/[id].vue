<script setup>
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { listOptions } from '../../../api/lookups'
import { createMasterdataApi } from '../../../api/masterdata'
import MasterdataForm from '../../../components/MasterdataForm.vue'
import { MASTERDATA_CONFIG } from '../../../config/masterdata'
import { useAuthStore } from '../../../stores/auth'
import { useSelectedMachineStore } from '../../../stores/selectedMachine'

definePage({ meta: { permission: 'masterdata:read' } })

const route = useRoute()
const auth = useAuthStore()
const selection = useSelectedMachineStore()
const config = MASTERDATA_CONFIG.machines
const api = createMasterdataApi(config.resource, config.fields.map(field => field.key))
const editor = useTemplateRef('editor')
const machine = ref(null)
const itemOptions = ref([])
const error = ref(null)
const loading = ref(true)
const allowedItems = computed(() => itemOptions.value.filter(option => machine.value?.itemIds?.includes(option.value)))

function applyMachine(value) {
  machine.value = value
  selection.machine = { id: value.id, code: value.code, name: value.name }
}

watch(() => route.params.id, async (id, _, onCleanup) => {
  let active = true
  onCleanup(() => { active = false })
  machine.value = null
  loading.value = true
  error.value = null
  try {
    const [result, options] = await Promise.all([
      api.get(id),
      listOptions('/items', row => `${row.partNumber} · ${row.partName}`, { activeOnly: false })
    ])
    if (!active) return
    itemOptions.value = options
    applyMachine(result)
  } catch (err) {
    if (active) error.value = err
  } finally {
    if (active) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <UDashboardPanel id="masterdata-machine-detail">
    <template #header>
      <UDashboardNavbar :title="machine ? `${machine.code} · ${machine.name}` : 'Detail mesin'">
        <template #leading>
          <UButton
            to="/masterdata/machines"
            icon="i-lucide-arrow-left"
            label="Mesin"
            variant="ghost"
          />
        </template>
        <template #right>
          <UButton
            v-if="machine && auth.can('masterdata:write')"
            label="Ubah"
            icon="i-lucide-pencil"
            @click="editor?.openEdit(machine)"
          />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UAlert
        v-if="error"
        color="error"
        title="Detail mesin gagal dimuat"
        :description="error.message"
      />
      <USkeleton v-else-if="loading" class="h-36 w-full" />
      <template v-else-if="machine">
        <UCard>
          <dl class="grid gap-3 sm:grid-cols-2">
            <div>
              <dt class="text-muted">
                Lini produksi
              </dt>
              <dd>{{ machine.line }}</dd>
            </div>
            <div>
              <dt class="text-muted">
                Status
              </dt>
              <dd>{{ machine.isActive ? 'Aktif' : 'Nonaktif' }}</dd>
            </div>
          </dl>
        </UCard>
        <UCard>
          <template #header>
            <h2 class="font-semibold">
              Item yang dapat diproduksi
            </h2>
          </template>
          <ul v-if="allowedItems.length" class="space-y-2">
            <li v-for="option in allowedItems" :key="option.value">
              {{ option.label }}
            </li>
          </ul>
          <p v-else class="text-muted">
            Belum ada item yang ditetapkan untuk mesin ini.
          </p>
        </UCard>
        <UButton
          to="/latihan/counter"
          label="Buka latihan penghitung"
          variant="outline"
          class="self-start"
        />
      </template>
    </template>
  </UDashboardPanel>

  <MasterdataForm
    ref="editor"
    :config="config"
    :lookup-options="{ itemIds: itemOptions }"
    @saved="applyMachine"
  />
</template>
