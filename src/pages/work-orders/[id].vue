<script setup>
/*
 * Detail work order: data WO, riwayat status dari BE, dan tombol aksi yang
 * sama dengan halaman daftar (availableActions + ReasonModal).
 *
 * Pola halaman detail P03: watch pada route.params dengan immediate: true,
 * sehingga berpindah dari /work-orders/1 ke /work-orders/2 memuat data baru.
 */
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import * as workOrdersApi from '../../api/workOrders'
import { useAuthStore } from '../../stores/auth'
import { WO_HISTORY_ACTIONS, availableActions, getWoStatus } from '../../config/workOrder'
import { formatDateOnly, formatWib } from '../../utils/date'
import { formatNumber } from '../../utils/format'
import ReasonModal from '../../components/ReasonModal.vue'

definePage({ meta: { permission: 'workorder:read' } })

const route = useRoute()
const auth = useAuthStore()
const toast = useToast()

const workOrder = ref(null)
const loading = ref(false)
const error = ref(null)

async function load(id) {
  loading.value = true
  error.value = null
  try {
    workOrder.value = await workOrdersApi.get(id)
  } catch (err) {
    workOrder.value = null
    error.value = err
  } finally {
    loading.value = false
  }
}

watch(() => route.params.id, (id) => {
  if (id) load(id)
}, { immediate: true })

const status = computed(() => getWoStatus(workOrder.value?.status))
const actions = computed(() => (workOrder.value ? availableActions(workOrder.value.status, auth.can) : []))

const fields = computed(() => {
  const wo = workOrder.value
  if (!wo) return []
  return [
    { label: 'Tanggal produksi', value: formatDateOnly(wo.productionDate, 'EEEE, dd MMMM yyyy') },
    { label: 'Shift', value: wo.shift ? `${wo.shift.name} (${wo.shift.startTime}–${wo.shift.endTime} WIB)` : '-' },
    { label: 'Mesin', value: wo.machine ? `${wo.machine.code} · ${wo.machine.name}` : '-' },
    { label: 'Part', value: wo.item ? `${wo.item.partNumber} · ${wo.item.partName}` : '-' },
    { label: 'Rencana', value: `${formatNumber(wo.plannedQty)} pcs` },
    { label: 'CT rencana', value: `${formatNumber(wo.plannedCtSec, { digits: 1 })} detik` },
    { label: 'Dandori rencana', value: `${formatNumber(wo.plannedDandoriMin ?? 0)} menit` },
    { label: 'Dibuat', value: formatWib(wo.createdAt) }
  ]
})

// Riwayat dari yang terbaru di atas; BE mengirim urut dari yang terlama
const history = computed(() => (workOrder.value?.history ?? []).toReversed())

// ---------------------------------------------------------------------------
// Aksi
// ---------------------------------------------------------------------------

const busy = ref(false)
const pendingAction = ref(null)
const reasonOpen = ref(false)

function onAction(action) {
  if (action.needsReason) {
    pendingAction.value = action
    reasonOpen.value = true
  } else {
    runAction(action)
  }
}

async function runAction(action, reason) {
  busy.value = true
  try {
    const updated = await workOrdersApi.runAction(workOrder.value.id, action.key, action.needsReason ? reason : undefined)
    reasonOpen.value = false
    toast.add({ title: `${updated.number}: ${getWoStatus(updated.status).label}`, color: 'success', icon: 'i-lucide-check' })
    // Respons aksi tidak membawa riwayat; muat ulang detail agar riwayat ikut bertambah
    await load(updated.id)
  } catch (err) {
    if (err.code === 'INVALID_TRANSITION') load(workOrder.value.id)
    toast.add({ title: 'Aksi ditolak', description: err.message, color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="work-order-detail">
    <template #header>
      <UDashboardNavbar :title="workOrder?.number ?? 'Work order'">
        <template #leading>
          <UDashboardSidebarCollapse />
          <UButton
            to="/work-orders"
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="ghost"
            aria-label="Kembali ke daftar work order"
          />
        </template>

        <template #right>
          <UButton
            v-for="action in actions"
            :key="action.key"
            :label="action.label"
            variant="soft"
            :color="action.needsReason ? 'error' : 'primary'"
            :disabled="busy"
            @click="onAction(action)"
          />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="error.code === 'NOT_FOUND' ? 'Work order tidak ditemukan' : 'Work order gagal dimuat'"
        :description="error.message"
        :actions="error.code === 'NOT_FOUND' ? [] : [{ label: 'Coba lagi', icon: 'i-lucide-refresh-cw', color: 'error', variant: 'outline', onClick: () => load(route.params.id) }]"
      />

      <div v-else-if="loading && !workOrder" class="flex flex-col gap-3">
        <USkeleton class="h-8 w-64" />
        <USkeleton class="h-40 w-full" />
      </div>

      <template v-else-if="workOrder">
        <div class="flex flex-wrap items-center gap-3">
          <UBadge
            :label="status.label"
            :color="status.color"
            variant="subtle"
            size="lg"
          />
          <span v-if="workOrder.statusReason" class="text-muted">
            Alasan: {{ workOrder.statusReason }}
          </span>
        </div>

        <UCard>
          <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div v-for="field in fields" :key="field.label">
              <dt class="text-sm text-muted">
                {{ field.label }}
              </dt>
              <dd class="font-medium text-highlighted">
                {{ field.value }}
              </dd>
            </div>
          </dl>
        </UCard>

        <UCard>
          <template #header>
            <h2 class="font-semibold text-highlighted">
              Riwayat status
            </h2>
          </template>

          <p v-if="!history.length" class="text-muted">
            Belum ada riwayat.
          </p>
          <ol v-else class="flex flex-col gap-4">
            <li v-for="entry in history" :key="entry.id" class="flex flex-col gap-1 border-s-2 border-default ps-4">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium text-highlighted">{{ WO_HISTORY_ACTIONS[entry.action] ?? entry.action }}</span>
                <span v-if="entry.fromStatus" class="text-sm text-muted">
                  {{ getWoStatus(entry.fromStatus).label }} → {{ getWoStatus(entry.toStatus).label }}
                </span>
                <UBadge
                  v-else
                  :label="getWoStatus(entry.toStatus).label"
                  :color="getWoStatus(entry.toStatus).color"
                  variant="subtle"
                  size="sm"
                />
              </div>
              <span class="text-sm text-muted">
                {{ formatWib(entry.createdAt) }} WIB · {{ entry.user?.name ?? 'Sistem' }}
              </span>
              <span v-if="entry.reason" class="text-sm">Alasan: {{ entry.reason }}</span>
            </li>
          </ol>
        </UCard>
      </template>
    </template>
  </UDashboardPanel>

  <ReasonModal
    v-model:open="reasonOpen"
    :title="`${pendingAction?.label ?? ''} ${workOrder?.number ?? ''}`"
    :loading="busy"
    @confirm="reason => runAction(pendingAction, reason)"
  />
</template>
