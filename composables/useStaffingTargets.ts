export const useStaffingTargets = () => {
  const targets = ref<any[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  const fetchTargets = async () => {
    loading.value = true
    error.value = null
    try {
      targets.value = await $fetch<any[]>('/api/staffing-targets')
      return targets.value
    } catch (e: any) {
      error.value = e.data?.message ?? e.message
      return []
    } finally {
      loading.value = false
    }
  }

  return {
    targets,
    loading,
    error,
    fetchTargets,
  }
}
