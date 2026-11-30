<script setup>
import MasterdataCrud from '../../components/MasterdataCrud.vue'
import { MASTERDATA_CONFIG } from '../../config/masterdata'

definePage({ meta: { permission: 'masterdata:read' } })

const config = MASTERDATA_CONFIG['production-setups']
</script>

<template>
  <MasterdataCrud :config="config" />
</template>
