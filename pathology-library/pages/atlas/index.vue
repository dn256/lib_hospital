<script setup lang="ts">
import { currentPathologyOutlinesUrl } from '~/utils/atlasSourceLinks'
import { organTileStyle } from '~/utils/organTiles'
import { computed, onMounted, ref, watch } from 'vue'
import {
  matchesPathologySearch,
  morphologyCodeForms,
  pathologyAliasExpansions,
  pathologyRelatedQueries,
  pathologySearchScore,
} from '~/utils/pathologySearch'
import { withOtherWords } from '~/utils/vietnameseWording'
import { whoSectionVi } from '~/utils/whoSections'
import type { AtlasImage } from '~/composables/useIntegratedAtlasData'

definePageMeta({
  layout: 'library',
  middleware: 'auth',
})

const route = useRoute()
const router = useRouter()
const embedded = computed(() => route.query.embed === '1')
const { isEditor } = usePermissions()
const { tr, english } = useLibraryLanguage()
const {
  loaded,
  catalogsLoaded,
  loading,
  error,
  atlas,
  images: atlasImages,
  whoCatalog,
  webPathologyCatalog,
  medicalVi,
  searchAssistant,
  loadCases: loadAtlasData,
  loadCatalogs,
} = useIntegratedAtlasData()
const {
  backendAvailable,
  imageOverrides,
  customCases,
  load: loadAtlasStorage,
  uploadImage,
  saveImageOverride,
  removeImageOverride,
  saveCustomCase,
  removeCustomCase,
} = useAtlasStorage()

const allowedViews = ['atlas', 'morphology', 'who', 'images']
const activeView = ref('atlas')
const query = ref('')
const selectedOrgan = ref('all')
const selectedSite = ref('all')
const selectedPattern = ref('all')
const caseLimit = ref(36)
const selectedCase = ref<any | null>(null)
const caseDialogOpen = ref(false)
const failedImages = ref<Set<string>>(new Set())

const morphologyQuery = ref('')
const morphologyOrgan = ref('all')
const selectedClueIds = ref<string[]>([])

const whoQuery = ref('')
const whoVolume = ref('all')
const whoSection = ref('all')
const whoAtlasFilter = ref<'all' | 'with' | 'without'>('all')
const whoLimit = ref(48)
const imageQuery = ref('')
const imageOrgan = ref('all')
const imageLimit = ref(48)

const imageDialogOpen = ref(false)
const imageTarget = ref<any | null>(null)
const imageFile = ref<File | null>(null)
const imagePublicConfirmed = ref(false)
const imageSaveError = ref('')
const imageSaving = ref(false)
const imageForm = ref({ imageUrl: '', sourceUrl: '', sourceLabel: '', isShared: false })

const customDialogOpen = ref(false)
const customImageFile = ref<File | null>(null)
const customImagePublicConfirmed = ref(false)
const customSaveError = ref('')
const customSaving = ref(false)
const customForm = ref({
  chapter: 'thyroid',
  diagnosisVi: '',
  diagnosisEn: '',
  imageUrl: '',
  sourceUrl: '',
  sourceLabel: '',
  microVi: '',
  microEn: '',
  memoryVi: '',
  memoryEn: '',
  pitfallVi: '',
  pitfallEn: '',
  markers: '',
  icdoCode: '',
  whoUrl: '',
  pathologyOutlinesUrl: '',
  isShared: false,
})

const snackbar = ref({ show: false, text: '', color: 'success' })
const notify = (text: string, color = 'success') => {
  snackbar.value = { show: true, text, color }
}

const normalize = (value: unknown) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .toLowerCase()
  .trim()

const containsSearchTerms = (value: unknown, queryValue: unknown) => matchesPathologySearch(value, queryValue)

const splitLines = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
const splitMarkers = (value: string) => value.split(/[,;\n]/).map((line) => line.trim()).filter(Boolean)

const chapters = computed<any[]>(() => atlas.value?.chapters || [])
const patterns = computed<any[]>(() => atlas.value?.patterns || [])

const transformedCustomCases = computed(() => customCases.value.map((row: any) => ({
  id: `custom-${row.id}`,
  customId: row.id,
  custom: true,
  ownerId: row.user_id,
  chapter: row.chapter,
  diagnosis: row.diagnosis_vi,
  english: row.diagnosis_en || '',
  imageUrl: row.image_url || '',
  sourceUrl: row.source_url || '',
  source: row.source_label || 'Ảnh do người dùng cung cấp',
  imageVerified: Boolean(row.image_url && row.source_url),
  imageKind: 'Ảnh bổ sung',
  imageNote: 'Ảnh do người dùng bổ sung; cần kiểm tra trang nguồn trước khi sử dụng để học.',
  micro: row.microscopic_features_vi || [],
  report: [],
  memory: row.memory_point_vi || '',
  pitfall: row.pitfall_vi || '',
  markers: row.markers || [],
  icdo: row.icdo_code ? { code: row.icdo_code, version: 'ICD-O', verified: false } : null,
  learningEn: {
    micro: row.microscopic_features_en || [],
    report: [],
    memory: row.memory_point_en || '',
    pitfall: row.pitfall_en || '',
  },
  customWhoUrl: row.who_url || '',
  customPathologyOutlinesUrl: row.pathology_outlines_url || '',
  isShared: row.is_shared,
})))

const allCases = computed<any[]>(() => [
  ...(atlas.value?.cases || []),
  ...transformedCustomCases.value,
])

const chapterFor = (id: string) => chapters.value.find((chapter) => chapter.id === id) || chapters.value[0] || {}
const chapterCount = (id: string) => id === 'all'
  ? allCases.value.length
  : allCases.value.filter((item) => item.chapter === id).length

const chapterTiles = computed(() => chapters.value.map((chapter) => ({
  id: chapter.id,
  title: tr(chapter.name),
  ...organTileStyle(chapter.id),
  count: `${chapterCount(chapter.id)} ${tr('hồ sơ')}`,
})))
/** Sites or groups within the chosen organ that have entries. */
const organSites = computed(() => {
  const inOrgan = allCases.value.filter((item) => item.chapter === selectedOrgan.value)
  return ((atlas.value?.sites?.[selectedOrgan.value] || []) as [string, string][])
    .map(([id, name]) => ({ id, name, count: inOrgan.filter((item) => item.site === id).length }))
    .filter((site) => site.count > 0)
})
const siteNameFor = (item: any) => (atlas.value?.sites?.[item?.chapter] || []).find((site: [string, string]) => site[0] === item?.site)?.[1] || ''
watch(selectedOrgan, () => { selectedSite.value = 'all' })
const chooseOrgan = async (id: string | number) => {
  selectedOrgan.value = String(id)
  await nextTick()
  document.getElementById('atlas-results')?.scrollIntoView({ block: 'start' })
}
const viewHeaders: Record<string, { title: string; highlight: string; description: string }> = {
  atlas: { title: 'Atlas', highlight: 'giải phẫu bệnh', description: 'Mỗi hồ sơ gồm ảnh vi thể, điểm ghi nhớ, bẫy chẩn đoán và dấu ấn, song ngữ Việt – Anh.' },
  morphology: { title: 'Tìm theo', highlight: 'hình thái', description: 'Dùng khi chưa biết tên bệnh. Kết quả là gợi ý chẩn đoán phân biệt, không phải kết luận.' },
  who: { title: 'Phân loại', highlight: 'WHO', description: 'Mục lục WHO Classification of Tumours Online. Mỗi mục mở đúng trang nguồn, giữ nguyên tên tiếng Anh chính thức.' },
  images: { title: 'Kho ảnh', highlight: 'WebPathology', description: 'Mục lục ảnh của WebPathology. Ảnh mở trên trang nguồn, Atlas không sao chép ảnh có bản quyền.' },
}
const viewHeader = computed(() => viewHeaders[activeView.value]!)
const atlasStats = computed(() => loaded.value ? [
  { value: allCases.value.length, label: tr('Hồ sơ Atlas') },
  { value: imageCount.value, label: tr('Ảnh vi thể') },
  ...(catalogsLoaded.value ? [{ value: whoEntries.value.length, label: tr('Mục WHO') }] : []),
] : [])
const activeChapter = computed(() => chapterFor(selectedOrgan.value))


const caseSearchText = (item: any) => withOtherWords([
  item.diagnosis,
  item.english,
  chapterFor(item.chapter).name,
  siteNameFor(item),
  atlas.value?.whoLinks?.[item.id]?.entityEn,
  ...(item.micro || []),
  ...(item.learningEn?.micro || []),
  item.memory,
  item.learningEn?.memory,
  item.pitfall,
  ...(item.markers || []),
  ...morphologyCodeForms(item.icdo?.code),
].join(' ')).join(' ')

const caseSearchScore = (item: any, queryValue: unknown) => {
  const rawQuery = String(queryValue || '').trim()
  const normalizedQuery = normalize(rawQuery)
  if (!rawQuery) return 0

  const searchText = caseSearchText(item)
  const diagnosisText = normalize([...withOtherWords(item.diagnosis || ''), item.english || ''].join(' '))
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean)

  if (!containsSearchTerms(searchText, rawQuery)) return -1

  let score = tokens.length
  if (normalize(searchText).includes(normalizedQuery)) score += 4
  if (diagnosisText.includes(normalizedQuery)) score += 12
  return score
}

const filteredCases = computed(() => {
  const rawQuery = query.value
  const matches = allCases.value.filter((item) => {
    if (selectedOrgan.value !== 'all' && item.chapter !== selectedOrgan.value) return false
    if (selectedSite.value !== 'all' && item.site !== selectedSite.value) return false
    if (selectedPattern.value !== 'all' && !(item.pattern || []).includes(selectedPattern.value)) return false
    return !rawQuery || caseSearchScore(item, rawQuery) >= 0
  })

  if (!rawQuery) return matches
  return matches.sort((a, b) => caseSearchScore(b, rawQuery) - caseSearchScore(a, rawQuery))
})

const visibleCases = computed(() => filteredCases.value.slice(0, caseLimit.value))

/** Every image of a case: the one chosen by the library first, then the openly licensed ones. */
const galleryFor = (item: any): AtlasImage[] => {
  if (!item) return []
  const override = imageOverrides.value[item.id]
  const url = override?.image_url || item.imageUrl
  const chosen: AtlasImage[] = url
    ? [{ thumb: url, full: url, page: override?.source_url || item.sourceUrl || '', author: override?.source_label || item.source || '' }]
    : []
  return [...chosen, ...(atlasImages.value[item.id] || [])].filter(image => !failedImages.value.has(image.thumb))
}
const imageFor = (item: any) => galleryFor(item)[0]?.thumb || ''
const imageCount = computed(() => Object.values(atlasImages.value).reduce((sum, list) => sum + list.length, 0))

/** Inflammation and infection entries have no page in the WHO tumour classification. */
const isTumourEntry = (item: any) => item?.classification?.edition !== 'Not applicable'
const whoUrlFor = (item: any) => item?.customWhoUrl
  || atlas.value?.whoLinks?.[item?.id]?.url
  || (isTumourEntry(item) ? item?.classification?.url || chapterFor(item?.chapter).who : '')
  || ''

const pathologyUrlFor = (item: any) => item?.customPathologyOutlinesUrl
  || currentPathologyOutlinesUrl(item?.id, atlas.value?.pathologyOutlinesLinks?.[item?.id] || chapterFor(item?.chapter).po)

const markImageFailed = (url: string) => {
  failedImages.value = new Set([...failedImages.value, url])
}

const openCase = (item: any) => {
  selectedCase.value = item
  caseDialogOpen.value = true
}

const groupedMorphologyClues = computed(() => {
  const groups = new Map<string, any[]>()
  for (const clue of searchAssistant.value?.morphologyClues || []) {
    const group = clue.group || 'Khác'
    groups.set(group, [...(groups.get(group) || []), clue])
  }
  return [...groups.entries()].map(([group, clues]) => ({ group, clues }))
})

const caseById = computed(() => new Map(allCases.value.map((item) => [item.id, item])))
const inOtherWords = (values: string[] = []) => values.flatMap((value) => withOtherWords(value))
/** The morphology search also finds descriptions typed in other Vietnamese words. */
const morphologyCases = computed(() => allCases.value.map((item) => ({
  ...item,
  searchTerms: [...(item.searchTerms || []), ...withOtherWords(item.diagnosis || '').slice(1)],
  micro: inOtherWords(item.micro),
  report: inOtherWords(item.report),
  memory: withOtherWords(item.memory || ''),
  pitfall: withOtherWords(item.pitfall || ''),
})))

const morphologyResults = computed(() => {
  if (!searchAssistant.value?.rankCases) return []
  if (!morphologyQuery.value && morphologyOrgan.value === 'all' && selectedClueIds.value.length === 0) return []
  return searchAssistant.value.rankCases(morphologyCases.value, {
    query: morphologyQuery.value,
    morphologyQuery: morphologyQuery.value,
    clueIds: selectedClueIds.value,
    organ: morphologyOrgan.value,
    chapterNameFor: (id: string) => chapterFor(id).name || id,
  }).slice(0, 36).map((result: any) => ({ ...result, item: caseById.value.get(result.item.id) || result.item }))
})

const translationCache = new Map<string, string>()
const translationCorrections: Record<string, string> = {
  'solitary tracheobronchial papilloma': 'U nhú đơn độc khí - phế quản',
  'ectopic thyroid and parathyroid tissues': 'Mô tuyến giáp và tuyến cận giáp lạc chỗ',
  'non-small cell carcinoma nos': 'Ung thư biểu mô không tế bào nhỏ, không định loại khác (NOS)',
  'salivary gland-type carcinomas': 'Các ung thư biểu mô týp tuyến nước bọt',
  'carcinoid/neuroendocrine tumours of the lung': 'Các u carcinoid và u thần kinh nội tiết của phổi',
  'carcinoid/neuroendocrine tumors of the lung': 'Các u carcinoid và u thần kinh nội tiết của phổi',
  'lactating adenoma': 'U tuyến tiết sữa',
  'nipple adenoma': 'U tuyến núm vú',
  'adenocarcinoma of the lung': 'Ung thư biểu mô tuyến của phổi',
  'small cell lung carcinoma': 'Ung thư biểu mô tế bào nhỏ của phổi',
  'non-invasive follicular thyroid neoplasm with papillary-like nuclear features': 'Tân sinh tuyến giáp dạng nang không xâm nhập với đặc điểm nhân dạng nhú (NIFTP)',
}
const translate = (value: string) => {
  if (!value) return ''
  if (translationCache.has(value)) return translationCache.get(value) as string
  const translated = translationCorrections[value.toLowerCase().trim()]
    || whoSectionVi(value)
    || medicalVi.value?.translateDetailed?.(value)?.text
    || value
  translationCache.set(value, translated)
  return translated
}

const searchWordingCache = new Map<string, string>()
/** Wording for searches: also finds names that are shown in English only, and names typed in other Vietnamese words. */
const searchTranslation = (value: string) => {
  if (!value) return ''
  let wording = searchWordingCache.get(value)
  if (wording === undefined) {
    const partial = medicalVi.value?.translateDetailed?.(value)?.searchText || ''
    wording = [...withOtherWords(translate(value)).slice(1), ...(partial ? withOtherWords(partial) : [])].join(' ')
    searchWordingCache.set(value, wording)
  }
  return wording
}
/** The WHO entry of a case, with the volume and section it is listed under. */
const whoEntryFor = (item: any) => {
  const link = atlas.value?.whoLinks?.[item?.id]
  return link?.sectionEn ? { ...link, sectionVi: english.value ? link.sectionEn : translate(link.sectionEn) } : null
}
const isTranslated = (value: string) => translate(value).toLowerCase() !== String(value || '').toLowerCase()

const whoVolumes = computed<any[]>(() => whoCatalog.value?.volumes || [])
const whoEntries = computed<any[]>(() => whoCatalog.value?.entries || [])
/** Atlas entries of each WHO entry. The sixth-edition indexes are matched by name. */
const atlasByWho = computed(() => {
  const linked = new Map<string, any[]>()
  const add = (key: string, item: any) => linked.set(key, [...(linked.get(key) || []), item])
  for (const item of allCases.value) {
    const link = atlas.value?.whoLinks?.[item.id]
    if (!link) continue
    add(`${link.bookId}/${link.chapterId}`, item)
    add(`${link.bookId}|${normalize(link.entityEn)}`, item)
  }
  return linked
})
const EARLIER_EDITION: Record<number, number> = { 72: 31, 84: 32 }
const atlasForWho = (entry: any): any[] => atlasByWho.value.get(`${entry.bookId}/${entry.chapterId}`)
  || atlasByWho.value.get(`${EARLIER_EDITION[entry.bookId]}|${normalize(entry.nameEn)}`)
  || []
const whoSections = computed(() => whoVolume.value === 'all' ? [] : [...new Set<string>(whoEntries.value
  .filter((entry) => entry.volumeId === whoVolume.value && entry.entryType === 'diagnosis')
  .map((entry) => entry.sectionEn))])
watch(whoVolume, () => { whoSection.value = 'all' })
const whoAliasExpansions = computed(() => pathologyAliasExpansions(whoQuery.value))
const whoMatches = computed(() => {
  const fieldsFor = (entry: any) => [
    entry.nameEn,
    translate(entry.nameEn),
    searchTranslation(entry.nameEn),
    entry.sectionEn,
    translate(entry.sectionEn),
    searchTranslation(entry.sectionEn),
    entry.groupEn,
    translate(entry.groupEn),
    searchTranslation(entry.groupEn),
  ]

  return whoEntries.value
    .filter((entry) => {
      if (whoVolume.value !== 'all' && entry.volumeId !== whoVolume.value) return false
      if (whoSection.value !== 'all' && entry.sectionEn !== whoSection.value) return false
      if (!whoQuery.value) return entry.entryType === 'diagnosis'
      return matchesPathologySearch(fieldsFor(entry), whoQuery.value)
    })
    .sort((a, b) => whoQuery.value
      ? pathologySearchScore(fieldsFor(b), whoQuery.value) - pathologySearchScore(fieldsFor(a), whoQuery.value)
      : 0)
})
const whoCovered = computed(() => whoMatches.value.filter((entry) => atlasForWho(entry).length))
const whoFiltered = computed(() => whoAtlasFilter.value === 'all'
  ? whoMatches.value
  : whoAtlasFilter.value === 'with' ? whoCovered.value : whoMatches.value.filter((entry) => !atlasForWho(entry).length))
const visibleWhoEntries = computed(() => whoFiltered.value.slice(0, whoLimit.value))
const volumeFor = (id: string) => whoVolumes.value.find((volume) => volume.id === id)

const webEntries = computed<any[]>(() => webPathologyCatalog.value?.entries || [])
const webOrgans = computed<any[]>(() => webPathologyCatalog.value?.organs || [])
const webAliasExpansions = computed(() => pathologyAliasExpansions(imageQuery.value))
const webRelatedSearches = computed(() => pathologyRelatedQueries(imageQuery.value))
const webFieldsFor = (entry: any) => [
  entry.titleEn,
  translate(entry.titleEn),
  searchTranslation(entry.titleEn),
  ...(entry.trailEn || []),
  ...(entry.trailEn || []).map(translate),
  ...(entry.trailEn || []).map(searchTranslation),
  entry.organ,
  translate(entry.organ),
]
const webExactFiltered = computed(() => {
  return webEntries.value
    .filter((entry) => {
      if (imageOrgan.value !== 'all' && entry.organ !== imageOrgan.value) return false
      return matchesPathologySearch(webFieldsFor(entry), imageQuery.value)
    })
    .sort((a, b) => imageQuery.value
      ? pathologySearchScore(webFieldsFor(b), imageQuery.value) - pathologySearchScore(webFieldsFor(a), imageQuery.value)
      : 0)
})
const webRelatedFiltered = computed(() => {
  if (!imageQuery.value || webExactFiltered.value.length || !webRelatedSearches.value.length) return []

  const scoreFor = (entry: any) => Math.max(
    ...webRelatedSearches.value.map((relatedQuery) => pathologySearchScore(webFieldsFor(entry), relatedQuery)),
  )

  return webEntries.value
    .filter((entry) => {
      if (imageOrgan.value !== 'all' && entry.organ !== imageOrgan.value) return false
      return webRelatedSearches.value.some((relatedQuery) => matchesPathologySearch(webFieldsFor(entry), relatedQuery))
    })
    .sort((a, b) => scoreFor(b) - scoreFor(a))
})
const webUsingRelated = computed(() => Boolean(imageQuery.value && !webExactFiltered.value.length && webRelatedFiltered.value.length))
const webFiltered = computed(() => webUsingRelated.value ? webRelatedFiltered.value : webExactFiltered.value)
const visibleWebEntries = computed(() => webFiltered.value.slice(0, imageLimit.value))

const openImageManager = (item: any) => {
  const override = imageOverrides.value[item.id]
  imageTarget.value = item
  imageFile.value = null
  imagePublicConfirmed.value = false
  imageSaveError.value = ''
  imageForm.value = {
    imageUrl: override?.image_url || item.imageUrl || '',
    sourceUrl: override?.source_url || item.sourceUrl || '',
    sourceLabel: override?.source_label || item.source || '',
    isShared: Boolean(override?.is_shared),
  }
  imageDialogOpen.value = true
}

const saveManagedImage = async () => {
  if (!imageTarget.value) return
  imageSaveError.value = ''
  imageSaving.value = true
  try {
    let imageUrl = imageForm.value.imageUrl.trim()
    if (!/^https?:\/\//i.test(imageForm.value.sourceUrl.trim())) throw new Error('Cần nhập URL trang nguồn của ảnh.')
    if (imageFile.value) {
      if (!imagePublicConfirmed.value) throw new Error('Cần xác nhận ảnh đã khử định danh và được phép công khai.')
      imageUrl = await uploadImage(imageTarget.value.id, imageFile.value)
    }
    if (!/^https?:\/\//i.test(imageUrl)) throw new Error('Ảnh cần có URL hợp lệ hoặc tệp tải lên.')
    await saveImageOverride({
      case_id: imageTarget.value.id,
      image_url: imageUrl,
      source_url: imageForm.value.sourceUrl.trim(),
      source_label: imageForm.value.sourceLabel.trim() || 'Nguồn ảnh do người dùng cung cấp',
      is_shared: isEditor.value && imageForm.value.isShared,
    })
    failedImages.value = new Set([...failedImages.value].filter((id) => id !== imageTarget.value.id))
    imageDialogOpen.value = false
    notify(backendAvailable.value ? 'Đã lưu ảnh vào Atlas.' : 'Đã lưu ảnh tạm trên thiết bị này.', backendAvailable.value ? 'success' : 'warning')
  } catch (saveError: any) {
    imageSaveError.value = saveError?.message || 'Không thể lưu ảnh.'
  } finally {
    imageSaving.value = false
  }
}

const restoreImage = async () => {
  if (!imageTarget.value) return
  try {
    await removeImageOverride(imageTarget.value.id)
    imageDialogOpen.value = false
    notify('Đã khôi phục ảnh gốc của hồ sơ.')
  } catch (restoreError: any) {
    imageSaveError.value = restoreError?.message || 'Không thể khôi phục ảnh.'
  }
}

const resetCustomForm = () => {
  customImageFile.value = null
  customImagePublicConfirmed.value = false
  customSaveError.value = ''
  customForm.value = {
    chapter: selectedOrgan.value !== 'all' ? selectedOrgan.value : 'thyroid',
    diagnosisVi: '', diagnosisEn: '', imageUrl: '', sourceUrl: '', sourceLabel: '',
    microVi: '', microEn: '', memoryVi: '', memoryEn: '', pitfallVi: '', pitfallEn: '',
    markers: '', icdoCode: '', whoUrl: '', pathologyOutlinesUrl: '', isShared: false,
  }
}

const openCustomCaseDialog = () => {
  resetCustomForm()
  customDialogOpen.value = true
}

const saveNewCustomCase = async () => {
  customSaveError.value = ''
  if (!customForm.value.diagnosisVi.trim()) {
    customSaveError.value = 'Cần nhập tên chẩn đoán tiếng Việt.'
    return
  }
  customSaving.value = true
  try {
    let imageUrl = customForm.value.imageUrl.trim()
    if ((imageUrl || customImageFile.value) && !/^https?:\/\//i.test(customForm.value.sourceUrl.trim())) {
      throw new Error('Ảnh phải có URL trang nguồn hợp lệ để đối chiếu.')
    }
    if (customImageFile.value) {
      if (!customImagePublicConfirmed.value) throw new Error('Cần xác nhận ảnh đã khử định danh và được phép công khai.')
      imageUrl = await uploadImage(`custom-${Date.now()}`, customImageFile.value)
    }
    await saveCustomCase({
      chapter: customForm.value.chapter,
      diagnosis_vi: customForm.value.diagnosisVi.trim(),
      diagnosis_en: customForm.value.diagnosisEn.trim() || null,
      image_url: imageUrl || null,
      source_url: customForm.value.sourceUrl.trim() || null,
      source_label: customForm.value.sourceLabel.trim() || null,
      microscopic_features_vi: splitLines(customForm.value.microVi),
      microscopic_features_en: splitLines(customForm.value.microEn),
      memory_point_vi: customForm.value.memoryVi.trim() || null,
      memory_point_en: customForm.value.memoryEn.trim() || null,
      pitfall_vi: customForm.value.pitfallVi.trim() || null,
      pitfall_en: customForm.value.pitfallEn.trim() || null,
      markers: splitMarkers(customForm.value.markers),
      icdo_code: customForm.value.icdoCode.trim() || null,
      who_url: customForm.value.whoUrl.trim() || null,
      pathology_outlines_url: customForm.value.pathologyOutlinesUrl.trim() || null,
      is_shared: isEditor.value && customForm.value.isShared,
    })
    customDialogOpen.value = false
    notify(backendAvailable.value ? 'Đã thêm hồ sơ vào Atlas.' : 'Đã lưu hồ sơ tạm trên thiết bị này.', backendAvailable.value ? 'success' : 'warning')
  } catch (saveError: any) {
    customSaveError.value = saveError?.message || 'Không thể thêm hồ sơ.'
  } finally {
    customSaving.value = false
  }
}

const deleteCustomCase = async (item: any) => {
  if (!item?.customId || !window.confirm(`Xóa hồ sơ “${item.diagnosis}”?`)) return
  try {
    await removeCustomCase(item.customId)
    caseDialogOpen.value = false
    notify('Đã xóa hồ sơ tự thêm.')
  } catch (deleteError: any) {
    notify(deleteError?.message || 'Không thể xóa hồ sơ.', 'error')
  }
}

watch(() => route.query.view, (value) => {
  const next = typeof value === 'string' && allowedViews.includes(value) ? value : 'atlas'
  activeView.value = next
}, { immediate: true })

const needsCatalogs = computed(() => activeView.value === 'who' || activeView.value === 'images')
const catalogError = ref(false)
const showCatalogs = async () => {
  catalogError.value = false
  try { await loadCatalogs() } catch { catalogError.value = true }
}
watch(needsCatalogs, (needed) => { if (needed) showCatalogs() }, { immediate: true })

const changeView = async (value: string) => {
  const { view: _view, q: _query, volume: _volume, entry: _entry, ...query } = route.query
  await router.replace({ query: value === 'atlas' ? query : { ...query, view: value } })
}

// Links from cases and from the combined search open a view with the term filled in.
watch(() => [route.query.q, route.query.volume, route.query.view], ([term, volume, view]) => {
  const q = typeof term === 'string' ? term : ''
  whoQuery.value = q
  if (view === 'images') imageQuery.value = q
  if (!view || view === 'atlas') query.value = q
  whoVolume.value = typeof volume === 'string' ? volume : 'all'
}, { immediate: true })

watch(() => [route.query.entry, loaded.value] as const, ([entry, ready]) => {
  if (typeof entry !== 'string' || !ready) return
  const item = allCases.value.find(item => item.id === entry)
  if (item) openCase(item)
}, { immediate: true })

watch([query, selectedOrgan, selectedSite, selectedPattern], () => { caseLimit.value = 36 })
watch([whoQuery, whoVolume, whoSection, whoAtlasFilter], () => { whoLimit.value = 48 })
watch([imageQuery, imageOrgan], () => { imageLimit.value = 48 })

onMounted(async () => {
  try {
    await Promise.all([loadAtlasData(), loadAtlasStorage()])
    // The indexes come after the cases, so the images are not held back by them.
    if (!needsCatalogs.value) window.setTimeout(() => { loadCatalogs().catch(console.error) }, 2500)
  } catch (mountError) {
    console.error(mountError)
  }
})
</script>

<template>
  <div class="atlas-page" :class="{ embedded }">
    <PageHeader :title="tr(viewHeader.title)" :highlight="tr(viewHeader.highlight)" :description="tr(viewHeader.description)" :stats="atlasStats">
      <template #actions>
        <v-btn v-if="activeView === 'atlas'" color="white" variant="outlined" prepend-icon="mdi-plus" @click="openCustomCaseDialog">{{ tr('Thêm hồ sơ') }}</v-btn>
      </template>
      <template #tabs>
        <v-tabs :model-value="activeView" class="view-tabs" color="accent" show-arrows :aria-label="tr('Các phần của Atlas')" @update:model-value="changeView">
          <v-tab value="atlas">{{ tr('Theo cơ quan') }}</v-tab>
          <v-tab value="morphology">{{ tr('Theo hình thái') }}</v-tab>
          <v-tab value="who">{{ tr('Phân loại WHO') }}</v-tab>
          <v-tab value="images">{{ tr('Kho ảnh') }}</v-tab>
        </v-tabs>
      </template>
    </PageHeader>
    <p v-if="loaded && !backendAvailable" class="atlas-status" role="status">
      <v-icon size="18">mdi-cloud-alert-outline</v-icon>
      {{ tr('Chưa kết nối được kho lưu trữ. Ảnh và hồ sơ bạn thêm chỉ lưu trên thiết bị này.') }}
    </p>

    <div v-if="loading && !loaded" class="page-panel state-panel">
      <v-progress-circular indeterminate color="primary" size="38" />
      <strong>{{ tr('Đang nạp kho dữ liệu giải phẫu bệnh…') }}</strong>
    </div>
    <div v-else-if="error" class="page-panel state-panel error-state">
      <v-icon size="38">mdi-alert-circle-outline</v-icon><strong>{{ error }}</strong>
      <v-btn color="primary" @click="loadAtlasData">{{ tr('Tải lại') }}</v-btn>
    </div>

    <template v-else-if="loaded">
      <section v-show="activeView === 'atlas'">
        <div class="organ-picker">
          <v-text-field v-model="query" class="hero-field" variant="solo" rounded="pill" prepend-inner-icon="mdi-magnify" :aria-label="tr('Tên bệnh, dấu ấn hoặc mã ICD-O')" :placeholder="tr('Tên bệnh, dấu ấn hoặc mã ICD-O')" hide-details clearable />
          <OrganTiles :items="chapterTiles" :active="selectedOrgan" :label="tr('Cơ quan')" compact @select="chooseOrgan" />
        </div>
        <div id="atlas-results" class="page-panel content-view">
        <div v-if="organSites.length" class="filter-row" role="group" :aria-label="tr('Vị trí, nhóm')">
          <span class="filter-name">{{ tr('Vị trí, nhóm') }}</span>
          <div class="pattern-filter">
            <button type="button" :class="{ active: selectedSite === 'all' }" :aria-pressed="selectedSite === 'all'" @click="selectedSite = 'all'">{{ tr('Tất cả') }}</button>
            <button v-for="site in organSites" :key="site.id" type="button" :class="{ active: selectedSite === site.id }" :aria-pressed="selectedSite === site.id" @click="selectedSite = site.id">
              {{ tr(site.name) }} <span class="filter-count">{{ site.count }}</span>
            </button>
          </div>
        </div>
        <div class="filter-row" role="group" :aria-label="tr('Hình thái')">
          <span class="filter-name">{{ tr('Hình thái') }}</span>
          <div class="pattern-filter">
            <button v-for="pattern in patterns" :key="pattern[0]" type="button" :class="{ active: selectedPattern === pattern[0] }" :aria-pressed="selectedPattern === pattern[0]" @click="selectedPattern = pattern[0]">
              {{ tr(pattern[1]) }}
            </button>
          </div>
        </div>

        <div class="atlas-results">
          <header class="results-heading">
            <h2>{{ tr(activeChapter.name || 'Tất cả cơ quan') }}</h2>
            <span>{{ filteredCases.length }} {{ tr('hồ sơ') }}</span>
            <p v-if="activeChapter.intro">{{ tr(activeChapter.intro) }}</p>
          </header>
          <TransitionGroup name="atlas-list" tag="div" class="case-grid">
            <AtlasCaseCard
              v-for="(item, index) in visibleCases"
              :key="item.id"
              :item="item"
              :chapter="chapterFor(item.chapter)"
              :image-url="imageFor(item)"
              :image-count="galleryFor(item).length"
              :style="{ '--card-index': index % 12 }"
              @select="openCase"
              @image-error="markImageFailed"
            />
          </TransitionGroup>
          <div v-if="visibleCases.length === 0" class="empty-results"><v-icon size="38">mdi-magnify-close</v-icon><strong>{{ tr('Không tìm thấy hồ sơ phù hợp') }}</strong><span>{{ tr('Thử tên tiếng Việt, tiếng Anh, cơ quan hoặc marker khác.') }}</span></div>
          <div v-if="visibleCases.length < filteredCases.length" class="load-more"><v-btn variant="outlined" color="primary" @click="caseLimit += 36">{{ tr('Hiển thị thêm') }}</v-btn></div>
        </div>
        </div>
      </section>

      <section v-show="activeView === 'morphology'" class="page-panel content-view morphology-view">
        <div class="morphology-form">
          <v-select v-model="morphologyOrgan" :items="chapters" :item-title="(item: any) => tr(item.name)" item-value="id" :label="tr('Cơ quan')" density="comfortable" hide-details />
          <v-text-field v-model="morphologyQuery" :label="tr('Hình thái đang thấy')" :placeholder="tr('VD: tế bào nhỏ, nuclear molding, tạo tuyến…')" prepend-inner-icon="mdi-magnify" hide-details clearable />
          <v-btn variant="outlined" prepend-icon="mdi-refresh" @click="morphologyQuery=''; morphologyOrgan='all'; selectedClueIds=[]">{{ tr('Xóa lựa chọn') }}</v-btn>
        </div>
        <div class="clue-groups">
          <section v-for="group in groupedMorphologyClues" :key="group.group">
            <h3>{{ group.group }}</h3>
            <div><button v-for="clue in group.clues" :key="clue.id" type="button" :class="{ active: selectedClueIds.includes(clue.id) }" @click="selectedClueIds = selectedClueIds.includes(clue.id) ? selectedClueIds.filter(id => id !== clue.id) : [...selectedClueIds, clue.id]">{{ clue.label }}</button></div>
          </section>
        </div>
        <header class="results-heading"><h2>{{ tr('Gợi ý chẩn đoán phân biệt') }}</h2><span>{{ morphologyResults.length }} {{ tr('hồ sơ') }}</span></header>
        <div v-if="morphologyResults.length" class="case-grid">
          <AtlasCaseCard v-for="result in morphologyResults" :key="result.item.id" :item="result.item" :chapter="chapterFor(result.item.chapter)" :image-url="imageFor(result.item)" :image-count="galleryFor(result.item).length" @select="openCase" @image-error="markImageFailed" />
        </div>
        <div v-else class="empty-results"><v-icon size="38">mdi-shape-outline</v-icon><strong>{{ tr('Chọn cơ quan, hình thái hoặc nhập mô tả') }}</strong><span>{{ tr('Công cụ hỗ trợ tìm khi chưa nhớ chính xác tên chẩn đoán.') }}</span></div>
      </section>

      <div v-if="needsCatalogs && !catalogsLoaded" class="page-panel state-panel" role="status">
        <template v-if="catalogError"><strong>{{ tr('Không tải được mục lục.') }}</strong><v-btn color="primary" @click="showCatalogs">{{ tr('Tải lại') }}</v-btn></template>
        <template v-else><v-progress-circular indeterminate color="primary" size="38" /><strong>{{ tr('Đang nạp mục lục…') }}</strong></template>
      </div>

      <section v-if="activeView === 'who' && catalogsLoaded" class="page-panel content-view">
        <div class="view-filter with-select">
          <v-text-field v-model="whoQuery" prepend-inner-icon="mdi-magnify" :label="tr('Tên bệnh hoặc từ viết tắt')" :placeholder="tr('Tiếng Việt hoặc tiếng Anh')" hide-details clearable />
          <v-select v-model="whoVolume" :items="[{ id: 'all', nameVi: tr('Tất cả quyển WHO') }, ...whoVolumes]" item-title="nameVi" :label="tr('Quyển WHO')" item-value="id" hide-details />
          <v-select v-if="whoSections.length > 1" v-model="whoSection" class="who-section" :items="[{ id: 'all', name: tr('Tất cả các phần') }, ...whoSections.map(section => ({ id: section, name: translate(section) }))]" item-title="name" item-value="id" :label="tr('Phần trong quyển')" hide-details />
        </div>
        <div class="filter-row who-atlas" role="group" :aria-label="tr('Hồ sơ Atlas')">
          <span class="filter-name">{{ tr('Hồ sơ Atlas') }}</span>
          <div class="pattern-filter">
            <button type="button" :class="{ active: whoAtlasFilter === 'all' }" :aria-pressed="whoAtlasFilter === 'all'" @click="whoAtlasFilter = 'all'">{{ tr('Tất cả') }} <span class="filter-count">{{ whoMatches.length.toLocaleString('vi-VN') }}</span></button>
            <button type="button" :class="{ active: whoAtlasFilter === 'with' }" :aria-pressed="whoAtlasFilter === 'with'" @click="whoAtlasFilter = 'with'">{{ tr('Đã có hồ sơ') }} <span class="filter-count">{{ whoCovered.length.toLocaleString('vi-VN') }}</span></button>
            <button type="button" :class="{ active: whoAtlasFilter === 'without' }" :aria-pressed="whoAtlasFilter === 'without'" @click="whoAtlasFilter = 'without'">{{ tr('Chưa có hồ sơ') }} <span class="filter-count">{{ (whoMatches.length - whoCovered.length).toLocaleString('vi-VN') }}</span></button>
          </div>
        </div>
        <p v-if="whoVolume === 'all' || whoVolume === 'book-72'" class="who-source-note">
          {{ tr('IARC đã xuất bản sách U hệ tiêu hóa ấn bản 6. Các mục GI6 dưới đây dùng chỉ mục thu thập từ bản trực tuyến beta.') }}
          <a href="https://publications.iarc.who.int/662" target="_blank" rel="noopener noreferrer">{{ tr('Xem ấn bản đã xuất bản') }}</a>
        </p>
        <div v-if="whoAliasExpansions.length" class="search-interpretation">
          <v-icon size="18">mdi-check-decagram-outline</v-icon>
          <span>{{ tr('Đã nhận diện') }} <strong>{{ whoQuery.trim().toUpperCase() }}</strong>:</span>
          <b>{{ whoAliasExpansions[0] }}</b>
        </div>
        <header class="results-heading"><h2>{{ whoVolume === 'all' ? tr('Tất cả quyển WHO') : volumeFor(whoVolume)?.nameVi }}</h2><span>{{ whoFiltered.length.toLocaleString('vi-VN') }} {{ tr('mục') }}</span></header>
        <div class="source-grid">
          <article v-for="entry in visibleWhoEntries" :key="`${entry.bookId}-${entry.chapterId}`" class="source-card">
            <div class="source-card-top">
              <span>{{ volumeFor(entry.volumeId)?.nameVi }}</span>
              <small v-if="volumeFor(entry.volumeId)?.revision === 'Beta'">{{ tr('Chỉ mục bản beta') }}</small>
            </div>
            <h3>{{ translate(entry.nameEn) }}</h3><p v-if="isTranslated(entry.nameEn)" class="source-english">{{ entry.nameEn }}</p>
            <p>{{ translate(entry.sectionEn) }}</p>
            <ul v-if="atlasForWho(entry).length" class="who-cases" :aria-label="tr('Hồ sơ Atlas')">
              <li v-for="item in atlasForWho(entry)" :key="item.id">
                <button type="button" @click="openCase(item)">
                  <img v-if="imageFor(item)" :src="imageFor(item)" alt="" loading="lazy" @error="markImageFailed(imageFor(item))">
                  <span>{{ item.diagnosis }}</span>
                </button>
              </li>
            </ul>
            <a :href="entry.url" target="_blank" rel="noopener noreferrer">{{ tr('Mở đúng mục WHO') }} <v-icon size="15">mdi-open-in-new</v-icon></a>
          </article>
        </div>
        <div v-if="whoQuery && visibleWhoEntries.length === 0" class="empty-results"><v-icon size="38">mdi-book-search-outline</v-icon><strong>{{ tr('Không tìm thấy mục WHO khớp với từ khóa') }}</strong><span>{{ tr('Kho không tự tạo chẩn đoán khi danh mục WHO chính thức không có mục tương ứng.') }}</span></div>
        <div v-if="visibleWhoEntries.length < whoFiltered.length" class="load-more"><v-btn variant="outlined" color="primary" @click="whoLimit += 48">{{ tr('Hiển thị thêm') }}</v-btn></div>
      </section>

      <section v-if="activeView === 'images' && catalogsLoaded" class="page-panel content-view">
        <div class="view-filter with-select">
          <v-text-field v-model="imageQuery" prepend-inner-icon="mdi-magnify" :label="tr('Tên bệnh hoặc từ viết tắt')" :placeholder="tr('Tiếng Việt hoặc tiếng Anh')" hide-details clearable />
          <v-select v-model="imageOrgan" :items="[{ id: 'all', name: tr('Tất cả cơ quan') }, ...webOrgans.map((organ: any) => ({ id: organ.id || organ.organ || organ, name: translate(organ.nameEn || organ.name || organ.id || organ) }))]" item-title="name" item-value="id" :label="tr('Cơ quan')" hide-details />
        </div>
        <div v-if="webAliasExpansions.length" class="search-interpretation">
          <v-icon size="18">mdi-check-decagram-outline</v-icon>
          <span>{{ tr('Đã nhận diện') }} <strong>{{ imageQuery.trim().toUpperCase() }}</strong>:</span>
          <b>{{ webAliasExpansions[0] }}</b>
        </div>
        <div v-if="webUsingRelated" class="source-notice">
          <v-icon size="20">mdi-image-filter-center-focus-strong-outline</v-icon>
          <div><strong>{{ tr('WebPathology chưa có gallery đúng tên “') }}{{ imageQuery.trim() }}”.</strong><span>{{ tr('Đang hiển thị các gallery liên quan để đối chiếu hình thái; đây không phải ảnh đại diện trực tiếp cho chẩn đoán.') }}</span></div>
        </div>
        <header class="results-heading"><h2>{{ webUsingRelated ? tr('Bộ ảnh liên quan') : imageOrgan === 'all' ? tr('Tất cả cơ quan') : translate(imageOrgan) }}</h2><span>{{ webFiltered.length.toLocaleString('vi-VN') }} {{ tr('mục') }}</span></header>
        <div class="source-grid">
          <article v-for="entry in visibleWebEntries" :key="entry.url" class="source-card image-source-card">
            <div class="source-card-top"><span>{{ translate(entry.organ) }}</span><small>{{ webUsingRelated ? tr('Liên quan') : '' }}</small></div>
            <h3>{{ translate(entry.titleEn) }}</h3><p v-if="isTranslated(entry.titleEn)" class="source-english">{{ entry.titleEn }}</p>
            <p>{{ (entry.trailEn || []).map(translate).join(' › ') }}</p>
            <a :href="entry.url" target="_blank" rel="noopener noreferrer">{{ tr('Mở gallery nguồn') }} <v-icon size="15">mdi-open-in-new</v-icon></a>
          </article>
        </div>
        <div v-if="imageQuery && visibleWebEntries.length === 0" class="empty-results"><v-icon size="38">mdi-image-search-outline</v-icon><strong>{{ tr('Chưa có gallery khớp hoặc đủ gần trong WebPathology') }}</strong><span>{{ tr('Atlas không gán ảnh của bệnh khác chỉ để lấp kết quả trống.') }}</span></div>
        <div v-if="visibleWebEntries.length < webFiltered.length" class="load-more"><v-btn variant="outlined" color="primary" @click="imageLimit += 48">{{ tr('Hiển thị thêm') }}</v-btn></div>
      </section>
    </template>

    <AtlasCaseDialog
      v-model="caseDialogOpen"
      :item="selectedCase"
      :chapter="selectedCase ? chapterFor(selectedCase.chapter) : null"
      :images="galleryFor(selectedCase)"
      :site-name="siteNameFor(selectedCase)"
      :who-url="whoUrlFor(selectedCase)"
      :who-entry="whoEntryFor(selectedCase)"
      :pathology-outlines-url="pathologyUrlFor(selectedCase)"
      :can-edit="isEditor"
      @manage-image="openImageManager"
      @delete-custom="deleteCustomCase"
      @image-error="markImageFailed"
    />

    <v-dialog v-model="imageDialogOpen" max-width="650">
      <v-card class="editor-dialog">
        <v-card-title>{{ tr('Quản lý ảnh ·') }} {{ imageTarget?.diagnosis }}</v-card-title>
        <v-card-text>
          <v-file-input v-model="imageFile" :label="tr('Tải tệp ảnh lên kho công khai')" accept="image/jpeg,image/png,image/webp,image/gif" prepend-icon="mdi-camera" show-size clearable @update:model-value="imagePublicConfirmed = false" />
          <v-alert v-if="imageFile" type="warning" variant="tonal" density="compact">{{ tr('Ai có liên kết đều có thể mở tệp ảnh, kể cả khi hồ sơ Atlas đặt riêng tư.') }}</v-alert>
          <v-checkbox v-if="imageFile" v-model="imagePublicConfirmed" :label="tr('Ảnh đã khử định danh và được phép công khai')" hide-details />
          <div class="field-divider"><span>{{ tr('hoặc dùng URL ảnh') }}</span></div>
          <v-text-field v-model="imageForm.imageUrl" :label="tr('URL ảnh')" placeholder="https://…" />
          <v-text-field v-model="imageForm.sourceUrl" :label="tr('URL trang nguồn *')" :placeholder="tr('Trang mô tả ảnh hoặc tệp gốc')" />
          <v-text-field v-model="imageForm.sourceLabel" :label="tr('Tên nguồn')" :placeholder="tr('Wikimedia Commons, nguồn nội bộ…')" />
          <v-checkbox v-if="isEditor" v-model="imageForm.isShared" :label="tr('Chia sẻ ảnh này cho mọi người dùng Atlas')" hide-details />
          <v-alert v-if="imageSaveError" type="error" variant="tonal" role="alert">{{ imageSaveError }}</v-alert>
          <p class="dialog-note">{{ tr('Không tải ảnh có thông tin định danh người bệnh. Chỉ dùng ảnh bạn có quyền sử dụng và luôn lưu trang nguồn.') }}</p>
        </v-card-text>
        <v-card-actions><v-btn variant="text" color="error" @click="restoreImage">{{ tr('Khôi phục ảnh gốc') }}</v-btn><v-spacer /><v-btn variant="text" @click="imageDialogOpen=false">{{ tr('Hủy') }}</v-btn><v-btn color="primary" :loading="imageSaving" @click="saveManagedImage">{{ tr('Lưu ảnh') }}</v-btn></v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="customDialogOpen" max-width="960" :fullscreen="$vuetify.display.smAndDown">
      <v-card class="editor-dialog custom-dialog">
        <v-card-title>{{ tr('Thêm hồ sơ Atlas') }}</v-card-title>
        <v-card-text>
          <div class="custom-form-grid">
            <v-select v-model="customForm.chapter" :items="chapters.filter((item: any) => item.id !== 'all')" :item-title="(item: any) => tr(item.name)" item-value="id" :label="tr('Cơ quan *')" />
            <v-text-field v-model="customForm.icdoCode" label="ICD-O" placeholder="VD: 8140/3" />
            <v-text-field v-model="customForm.diagnosisVi" :label="tr('Chẩn đoán tiếng Việt *')" />
            <v-text-field v-model="customForm.diagnosisEn" label="Official English term" />
            <v-textarea v-model="customForm.microVi" :label="tr('Đặc điểm vi thể tiếng Việt')" rows="4" :placeholder="tr('Mỗi đặc điểm một dòng')" />
            <v-textarea v-model="customForm.microEn" label="Microscopic features in English" rows="4" placeholder="One feature per line" />
            <v-textarea v-model="customForm.memoryVi" :label="tr('Điểm ghi nhớ tiếng Việt')" rows="2" />
            <v-textarea v-model="customForm.memoryEn" label="Memory point in English" rows="2" />
            <v-textarea v-model="customForm.pitfallVi" :label="tr('Bẫy chẩn đoán tiếng Việt')" rows="2" />
            <v-textarea v-model="customForm.pitfallEn" label="Diagnostic pitfall in English" rows="2" />
            <v-text-field v-model="customForm.markers" label="HMMD / marker" placeholder="TTF-1, Napsin A, p40…" class="span-two" />
            <v-file-input v-model="customImageFile" :label="tr('Tải tệp ảnh lên kho công khai')" accept="image/jpeg,image/png,image/webp,image/gif" show-size @update:model-value="customImagePublicConfirmed = false" />
            <div v-if="customImageFile" class="span-two">
              <v-alert type="warning" variant="tonal" density="compact">{{ tr('Ai có liên kết đều có thể mở tệp ảnh, kể cả khi hồ sơ Atlas đặt riêng tư.') }}</v-alert>
              <v-checkbox v-model="customImagePublicConfirmed" :label="tr('Ảnh đã khử định danh và được phép công khai')" hide-details />
            </div>
            <v-text-field v-model="customForm.imageUrl" :label="tr('Hoặc URL ảnh')" />
            <v-text-field v-model="customForm.sourceUrl" :label="tr('URL trang nguồn của ảnh')" />
            <v-text-field v-model="customForm.sourceLabel" :label="tr('Tên nguồn ảnh')" />
            <v-text-field v-model="customForm.whoUrl" :label="tr('URL đúng thực thể WHO')" />
            <v-text-field v-model="customForm.pathologyOutlinesUrl" :label="tr('URL đúng chủ đề PathologyOutlines')" />
            <v-checkbox v-if="isEditor" v-model="customForm.isShared" :label="tr('Chia sẻ hồ sơ cho mọi người dùng')" class="span-two" />
          </div>
          <v-alert v-if="customSaveError" type="error" variant="tonal" role="alert">{{ customSaveError }}</v-alert>
          <p class="dialog-note">{{ tr('Hồ sơ tự thêm cần được người có chuyên môn kiểm tra trước khi chia sẻ. Không dùng chức năng này làm báo cáo chẩn đoán chính thức.') }}</p>
        </v-card-text>
        <v-card-actions><v-spacer /><v-btn variant="text" @click="customDialogOpen=false">{{ tr('Hủy') }}</v-btn><v-btn color="primary" :loading="customSaving" @click="saveNewCustomCase">{{ tr('Lưu hồ sơ') }}</v-btn></v-card-actions>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" location="bottom right">{{ snackbar.text }}<template #actions><v-btn variant="text" @click="snackbar.show=false">{{ tr('Đóng') }}</v-btn></template></v-snackbar>
  </div>
</template>

<style scoped>
.atlas-page { min-height: 100%; }
small { font-size: .8rem; }
.atlas-status { margin: 0; padding: 10px var(--page-gutter); display: flex; align-items: center; justify-content: center; gap: 8px; color: #6b4a00; background: #fdf0c8; font-size: .9rem; }
.state-panel { min-height: 420px; display: grid; place-content: center; justify-items: center; gap: 14px; color: #385568; }.error-state { color: #a13b3f; }

.content-view { min-height: 520px; }
.organ-picker { width: min(var(--page-width), 100%); margin: 0 auto; padding: 0 var(--page-gutter) 32px; }
.hero-field { max-width: 620px; margin-bottom: 24px; }
.view-filter { max-width: 860px; margin-bottom: 18px; }
.view-filter.with-select { max-width: none; display: grid; grid-template-columns: minmax(300px, 1.6fr) minmax(240px, 1fr); gap: 12px; }
.view-filter :deep(.v-field), .morphology-form :deep(.v-field) { background: #fff; }
.morphology-form { display: grid; grid-template-columns: minmax(200px, .5fr) minmax(300px, 1fr) auto; align-items: center; gap: 12px; }

.filter-row { padding: 12px 0; display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 12px; }
.filter-name { padding-top: 7px; color: var(--ink-muted); font-size: .95rem; }
.pattern-filter, .clue-groups section > div { display: flex; flex-wrap: wrap; gap: 7px; }
.pattern-filter button, .clue-groups button { min-height: 36px; padding: 5px 11px; display: inline-flex; align-items: center; gap: 7px; color: var(--ink); background: #fff; border: 1px solid #c3d3da; border-radius: 5px; font: 500 .9rem var(--font-body); cursor: pointer; }
.pattern-filter button:hover, .clue-groups button:hover { border-color: #17455c; }
.pattern-filter button.active, .clue-groups button.active { color: #fff; background: #17455c; border-color: #17455c; }

.filter-count { opacity: .72; font-size: .82rem; font-variant-numeric: tabular-nums; }
.filter-row + .filter-row { padding-top: 0; }
.view-filter .who-section { grid-column: 1 / -1; }
.filter-row.who-atlas { padding-top: 0; grid-template-columns: 104px minmax(0, 1fr); }
.who-cases { order: 2; margin: 12px 0 0; padding: 0; display: grid; gap: 6px; list-style: none; }
.who-cases button { width: 100%; padding: 4px 10px 4px 4px; display: flex; align-items: center; gap: 10px; color: var(--ink); background: #f1f6f7; border: 1px solid transparent; border-radius: 5px; font: 500 .9rem/1.35 var(--font-body); text-align: left; cursor: pointer; }
.who-cases button:hover { border-color: #17455c; }
.who-cases img { flex: none; width: 48px; height: 36px; object-fit: cover; border-radius: 3px; }
.results-heading { margin: 14px 0 16px; padding-top: 18px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; border-top: 1px solid var(--line); }
.results-heading h2 { margin: 0; font-size: 1.5rem; }
.results-heading span { color: var(--ink-muted); font-size: .95rem; }
.results-heading p { width: 100%; max-width: 80ch; margin: 0; color: var(--ink-muted); font-size: .95rem; line-height: 1.55; }
.case-grid { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; }.atlas-list-enter-active, .atlas-list-leave-active, .atlas-list-move { transition: opacity .25s ease, transform .25s ease; }.atlas-list-enter-from, .atlas-list-leave-to { opacity: 0; }.atlas-list-leave-active { position: absolute; }
.load-more { padding: 25px 0 5px; display: flex; justify-content: center; }
.empty-results { min-height: 220px; display: grid; place-content: center; justify-items: center; gap: 8px; color: var(--ink-muted); text-align: center; }.empty-results strong { color: var(--ink); }.empty-results span { font-size: .95rem; }

.clue-groups { margin-top: 20px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px 40px; }
.clue-groups h3 { margin: 0 0 9px; color: var(--ink); font: 600 1rem var(--font-body); letter-spacing: 0; }

.who-source-note { max-width: 170ch; margin: 0 0 12px; color: var(--ink-muted); font-size: .9rem; }
.who-source-note a { color: #0b5f73; text-decoration: underline; }
.search-interpretation, .source-notice { margin-bottom: 14px; padding: 10px 14px; display: flex; align-items: center; gap: 8px; color: #244e61; background: #dff1ee; border-radius: 6px; font-size: .9rem; line-height: 1.5; }.search-interpretation b { overflow: hidden; color: #0f5b57; text-overflow: ellipsis; white-space: nowrap; }
.source-notice { align-items: flex-start; color: #684f18; background: #fdf0c8; }.source-notice > div { display: flex; flex-direction: column; gap: 2px; }
.source-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); gap: 14px; }
.source-card { min-width: 0; padding: 18px; display: flex; flex-direction: column; background: #fff; border: 1px solid var(--line); border-radius: 8px; }
.source-card-top { order: 1; margin-top: 10px; display: flex; justify-content: space-between; gap: 12px; color: var(--ink-muted); font-size: .85rem; }
.source-card h3 { margin: 0; color: var(--ink); font: 600 1.05rem/1.4 var(--font-body); letter-spacing: 0; }
.source-card p { margin: 4px 0 0; color: var(--ink-muted); font-size: .9rem; line-height: 1.5; }
.source-card .source-english { margin-top: 2px; color: #3b5a69; font-style: italic; }
.source-card a { order: 2; margin-top: auto; padding-top: 12px; display: inline-flex; align-items: center; gap: 6px; color: #0b5f73; font-size: .95rem; font-weight: 600; }.source-card a:hover { text-decoration: underline; text-underline-offset: 3px; }
.editor-dialog :deep(.v-card-title) { color: #fff; background: #173b4e; font: 700 1.1rem var(--font-body); }.editor-dialog :deep(.v-card-text) { padding-top: 22px; }.field-divider { margin: 4px 0 18px; display: flex; align-items: center; gap: 10px; color: #5d6a71; font-size: .75rem; }.field-divider::before, .field-divider::after { content:''; flex:1; height:1px; background:#d9e2e6; }.dialog-note { padding: 10px 12px; color: #586770; background: #eef3f5; border-left: 3px solid #d4af37; font-size: .75rem; line-height: 1.5; }.custom-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; }.span-two { grid-column: 1/-1; }

@media (max-width: 1240px) { .case-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 960px) {
  .case-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .morphology-form, .clue-groups { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .filter-row, .filter-row.who-atlas { grid-template-columns: minmax(0, 1fr); gap: 4px; }
  .pattern-filter { margin-inline: calc(-1 * var(--page-gutter)); padding: 2px var(--page-gutter) 6px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .pattern-filter button { flex: none; }
  .case-grid, .custom-form-grid, .view-filter.with-select { grid-template-columns: 1fr; }
  .span-two { grid-column: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .atlas-list-enter-active, .atlas-list-leave-active, .atlas-list-move { transition: none; }
}
</style>
