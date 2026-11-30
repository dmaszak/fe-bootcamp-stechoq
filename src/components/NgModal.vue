<script setup>
/*
 * Input NG (P07): jenis defect, jumlah, catatan.
 *
 * NG TIDAK lewat antrean socket, tetapi REST, karena aturan "total NG tidak
 * melebihi actual" harus diputuskan seketika di depan operator. Saat ditolak
 * (misalnya 422 NG_EXCEEDS_ACTUAL), modal tetap terbuka dengan isiannya, dan
 * pesan server ditampilkan apa adanya (hanya server yang tahu actual terbaru).
 * Isian baru dikosongkan saat modal dibuka untuk catatan berikutnya.
 *
 * Contoh:
 *   <NgModal v-model:open="ngOpen" :session-id="session.id" :defects="defects" @saved="res => (ng = res.ngTotal)" />
 */
import { reactive, ref, watch } from 'vue'
import * as shiftSessionsApi from '../api/shiftSessions'

const open = defineModel('open', { type: Boolean, default: false })

const props = defineProps({
  sessionId: { type: Number, required: true },
  // [{ id, code, name }] dari masterdata defect aktif
  defects: { type: Array, default: () => [] },
  // Untuk keterangan di layar saja; batas sebenarnya diperiksa BE
  actual: { type: Number, default: null },
  ng: { type: Number, default: null }
})

const emit = defineEmits(['saved'])

const state = reactive({ defectId: null, qty: 1, note: '' })
const saving = ref(false)
const errorMsg = ref('')

watch(open, (isOpen) => {
  if (isOpen) Object.assign(state, { defectId: null, qty: 1, note: '' })
  errorMsg.value = ''
})

async function save() {
  saving.value = true
  errorMsg.value = ''
  try {
    const saved = await shiftSessionsApi.reportDefect(props.sessionId, { ...state, note: state.note || null })
    emit('saved', saved)
    open.value = false // hanya di jalur berhasil
  } catch (error) {
    // Interceptor api/client.js sudah mengubah error menjadi ApiError.
    // 422 NG_EXCEEDS_ACTUAL membawa sisa maksimal di pesannya.
    errorMsg.value = error.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Input NG" :description="actual !== null ? `Actual ${actual} pcs · NG tercatat ${ng ?? 0} pcs` : undefined">
    <template #body>
      <div class="space-y-4">
        <UAlert
          v-if="errorMsg"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="errorMsg"
        />

        <p v-if="!defects.length" class="text-muted">
          Belum ada jenis defect aktif di masterdata.
        </p>
        <div class="grid grid-cols-2 gap-2">
          <UButton
            v-for="defect in defects"
            :key="defect.id"
            :label="defect.name"
            size="xl"
            block
            class="h-16 text-lg"
            :variant="state.defectId === defect.id ? 'solid' : 'soft'"
            :icon="state.defectId === defect.id ? 'i-lucide-check' : undefined"
            @click="state.defectId = defect.id"
          />
        </div>

        <UFormField label="Jumlah (pcs)">
          <UInputNumber
            v-model="state.qty"
            :min="1"
            size="xl"
            class="w-48"
          />
        </UFormField>
        <UFormField label="Catatan (opsional)">
          <UInput
            v-model="state.note"
            size="xl"
            class="w-full"
            :maxlength="500"
          />
        </UFormField>
      </div>
    </template>

    <template #footer>
      <UButton
        label="Simpan NG"
        icon="i-lucide-save"
        size="xl"
        block
        class="h-16 text-xl"
        :disabled="!state.defectId || !(state.qty >= 1)"
        :loading="saving"
        @click="save"
      />
    </template>
  </UModal>
</template>
