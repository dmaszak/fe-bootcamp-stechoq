<script setup>
import { computed, ref, watch } from 'vue'
import { useSelectedMachineStore } from '../../stores/selectedMachine'

definePage({ meta: { permission: 'masterdata:read' } })

const selection = useSelectedMachineStore()
const toast = useToast()
const target = 20
const output = ref(0)
const title = computed(() => {
  const machine = selection.machine
  return machine ? `${machine.code} · ${machine.name}` : 'Penghitung produksi'
})
const reached = computed(() => output.value >= target)
watch(reached, (value) => {
  if (value) toast.add({ title: 'Target tercapai', color: 'success' })
})
</script>

<template>
  <UDashboardPanel id="latihan-counter">
    <template #header>
      <UDashboardNavbar title="Latihan penghitung produksi">
        <template #leading>
          <UButton
            to="/masterdata/machines"
            icon="i-lucide-arrow-left"
            label="Mesin"
            variant="ghost"
          />
        </template>
      </UDashboardNavbar>
    </template>
    <template #body>
      <UCard class="max-w-md">
        <template #header>
          <h2 class="font-semibold">
            {{ title }}
          </h2>
        </template>
        <p class="text-3xl font-semibold tabular-nums">
          {{ output }} <span class="text-base text-muted">/ {{ target }}</span>
        </p>
        <UProgress :model-value="Math.min(output, target)" :max="target" class="mt-4" />
        <template #footer>
          <div class="flex gap-2">
            <UButton label="Tambah output" @click="output++" />
            <UButton
              label="Reset"
              color="neutral"
              variant="outline"
              @click="output = 0"
            />
          </div>
        </template>
      </UCard>
    </template>
  </UDashboardPanel>
</template>
