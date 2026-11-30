import { ref } from 'vue'
import { defineStore } from 'pinia'

export const useSelectedMachineStore = defineStore('selectedMachine', () => {
  const machine = ref(null)
  return { machine }
})
