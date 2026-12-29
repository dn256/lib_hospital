/** One row of lib_hospital.hmmd_cases, named the way the page reads it. */
const toCase = (row: any) => ({
  id: row.id,
  caseCode: row.case_code,
  organ: row.organ,
  specimenSite: row.specimen_site,
  nameVi: row.title || row.conclusion,
  nameEn: row.clinical_diagnosis,
  diagnosisText: row.clinical_diagnosis,
  conclusionText: row.conclusion,
  notesText: row.notes,
  positive: row.positive,
  negative: row.negative,
  positiveDisplay: row.positive_display,
  negativeDisplay: row.negative_display,
  icd10Suggested: row.icd10,
  icd10SuggestedName: row.icd10_name,
  organMappingConfidence: row.organ_confidence,
})

export const useHmmdData = () => {
  const dataset = useState<any>('hmmd-dataset', () => null)
  const loading = useState('hmmd-loading', () => false)
  const error = useState<string | null>('hmmd-error', () => null)

  const load = async () => {
    if (dataset.value || loading.value) return
    loading.value = true
    error.value = null

    try {
      const supabase = useSupabaseClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) throw new Error('Phiên đăng nhập không còn hiệu lực.')

      const { data, error: loadError } = await supabase.rpc('get_hmmd_cases')
      if (loadError?.code === '42501') {
        throw new Error('Tài khoản này chưa được duyệt xem ca hóa mô. Hãy nhờ quản trị viên bật quyền trong trang Người dùng.')
      }
      if (loadError) {
        console.error('Error loading HMMD cases:', loadError)
        throw new Error('Không thể tải kho HMMD.')
      }

      dataset.value = { cases: (data || []).map(toCase) }
    } catch (loadError: any) {
      error.value = loadError?.message || 'Không thể tải kho HMMD.'
      throw loadError
    } finally {
      loading.value = false
    }
  }

  return { dataset, loading, error, load }
}
