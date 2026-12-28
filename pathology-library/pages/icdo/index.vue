<script setup lang="ts">
import { organTileStyle } from '~/utils/organTiles'
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import {
  normalizePathologySearch,
  pathologyAliasExpansions,
  pathologySearchScore,
} from '~/utils/pathologySearch'
import { icdoSearchText, icdoTranslationLabel, translateIcdoTerm } from '~/utils/icdoVietnamese'

definePageMeta({ layout: 'library', middleware: 'auth' })

type SourceTerm = { type: string; term: string }
type ChangeItem = { type: string; Term?: string; 'ICDO3.2'?: string; 'Term 3.2'?: string; 'Change type'?: string }
type MorphologyEntry = {
  code: string
  legacyCode: string
  extension: string
  behaviour: string
  preferred: string
  terms: SourceTerm[]
  codeReferences: string[]
  seeAlso: string[]
  notes: string[]
  includes: string[]
  excludes: string[]
  otherText: string[]
  changes: ChangeItem[]
}
type TopographyEntry = {
  code: string
  preferred: string
  terms: SourceTerm[]
  hierarchy: Array<{ code: string; term: string }>
  optional: boolean
  notes: string[]
  codeReferences: string[]
  includes: string[]
  excludes: string[]
  otherText: string[]
  changes: ChangeItem[]
}
type Catalog = {
  meta: Record<string, any>
  behaviours: Record<string, { vi: string; en: string }>
  morphology: MorphologyEntry[]
  topography: TopographyEntry[]
  optionalTopography: TopographyEntry[]
  deletedMorphologyCodes: Array<Record<string, string>>
}

type MorphologySearchItem = { entry: MorphologyEntry; fields: string[] }
type TopographySearchItem = { entry: TopographyEntry; fields: string[] }

const catalog = shallowRef<Catalog | null>(null)
const morphologyIndex = shallowRef<MorphologySearchItem[]>([])
const standardTopographyIndex = shallowRef<TopographySearchItem[]>([])
const optionalTopographyIndex = shallowRef<TopographySearchItem[]>([])
const loading = ref(true)
const loadError = ref('')
const morphologyQuery = ref('')
const topographyQuery = ref('')
const deferredMorphologyQuery = ref('')
const deferredTopographyQuery = ref('')
const behaviourFilter = ref('all')
const includeOptionalTopography = ref(false)
const morphologyLimit = ref(36)
const topographyLimit = ref(24)
const selectedMorphology = ref<MorphologyEntry | null>(null)
const selectedTopography = ref<TopographyEntry | null>(null)
const morphologyInputRef = ref<HTMLInputElement | null>(null)
const copied = ref(false)
let morphologyTimer: number | undefined
let topographyTimer: number | undefined

const { english, tr } = useLibraryLanguage()
const translationFor = (value: string) => translateIcdoTerm(value)
const translatedText = (value: string) => translationFor(value).text
const sourceOnlyLabel = 'Chưa có tên tiếng Việt đã kiểm duyệt'
// Without a reviewed Vietnamese name, show the official name instead of a guess.
const nameFor = (value: string) => english.value ? value : translatedText(value) || value
const nameNote = (value: string) => {
  const vietnamese = translatedText(value)
  if (!vietnamese) return tr(sourceOnlyLabel)
  return english.value ? vietnamese : value
}
const behaviourName = (item?: { vi: string; en: string } | null) => (english.value ? item?.en : item?.vi) || ''

const codeQueryMatches = (entry: MorphologyEntry, query: string) => {
  const compactQuery = query.toUpperCase().replace(/[^A-Z0-9/]/g, '')
  if (!compactQuery) return false
  return entry.code.replace(/[^A-Z0-9/]/g, '').includes(compactQuery)
    || entry.legacyCode.replace(/[^A-Z0-9/]/g, '').includes(compactQuery)
}

const morphologyFields = (entry: MorphologyEntry) => [
  entry.code,
  entry.legacyCode,
  entry.preferred,
  icdoSearchText(entry.preferred),
  ...entry.terms.flatMap(term => [term.term, icdoSearchText(term.term)]),
]

const topographyFields = (entry: TopographyEntry) => [
  entry.code,
  entry.preferred,
  icdoSearchText(entry.preferred),
  ...entry.terms.flatMap(term => [term.term, icdoSearchText(term.term)]),
  ...entry.hierarchy.flatMap(item => [item.term, icdoSearchText(item.term)]),
]

const topographySearchScore = (fields: string[], query: string) => {
  const normalizedQuery = normalizePathologySearch(query)
  if (!normalizedQuery) return 0

  const normalizedFields = fields.map(normalizePathologySearch).filter(Boolean)
  if (normalizedFields.some(field => field.includes(normalizedQuery))) return 160

  const words = normalizedFields.flatMap(field => field.split(/[^a-z0-9+/-]+/).filter(Boolean))
  const usedIndexes = new Set<number>()
  let score = 0

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    let index = words.findIndex((word, wordIndex) => !usedIndexes.has(wordIndex) && word === token)
    if (index >= 0) score += 50
    else {
      index = words.findIndex((word, wordIndex) => !usedIndexes.has(wordIndex) && token.length >= 2 && word.startsWith(token))
      if (index < 0) return -1
      score += 30
    }
    usedIndexes.add(index)
  }

  return score
}

const FEATURED_TERMS = [
  'adenocarcinoma, nos',
  'squamous cell carcinoma, nos',
  'basal cell carcinoma, nos',
  'hepatocellular carcinoma, nos',
  'renal cell carcinoma, nos',
  'urothelial carcinoma, nos',
  'papillary thyroid carcinoma, nos',
  'small cell carcinoma, nos',
  'gastrointestinal stromal tumour',
  'diffuse large b-cell lymphoma, nos',
  'glioblastoma, nos',
  'melanoma, nos',
]

const featuredMorphology = computed(() => {
  if (!catalog.value) return []
  return FEATURED_TERMS
    .map(term => catalog.value?.morphology.find(entry => entry.preferred.toLowerCase() === term))
    .filter(Boolean) as MorphologyEntry[]
})

const matchingMorphologyResults = computed(() => {
  if (!catalog.value) return []
  const query = deferredMorphologyQuery.value.trim()
  if (!query) {
    const filteredEntries = morphologyIndex.value
      .map(item => item.entry)
      .filter(entry => behaviourFilter.value === 'all' || entry.behaviour === behaviourFilter.value)
    const featuredEntries = featuredMorphology.value
      .filter(entry => behaviourFilter.value === 'all' || entry.behaviour === behaviourFilter.value)
    const featuredCodes = new Set(featuredEntries.map(entry => entry.code))
    return [...featuredEntries, ...filteredEntries.filter(entry => !featuredCodes.has(entry.code))]
  }
  return morphologyIndex.value
    .filter(({ entry }) => behaviourFilter.value === 'all' || entry.behaviour === behaviourFilter.value)
    .map(({ entry, fields }) => {
      const exactCode = codeQueryMatches(entry, query)
      return { entry, score: exactCode ? 1000 : pathologySearchScore(fields, query) }
    })
    .filter(item => item.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(item => item.entry)
})
const morphologyResults = computed(() => matchingMorphologyResults.value.slice(0, morphologyLimit.value))
const morphologyResultCount = computed(() => matchingMorphologyResults.value.length)

const allTopographyIndex = computed(() => {
  return includeOptionalTopography.value
    ? [...standardTopographyIndex.value, ...optionalTopographyIndex.value]
    : standardTopographyIndex.value
})

const FEATURED_SITES = ['C34.9', 'C50.9', 'C16.9', 'C18.9', 'C22.0', 'C25.9', 'C61.9', 'C64.9', 'C73.9', 'C54.1', 'C56.9', 'C44.9']
// Common sites. A tile fills the site search with the category code.
const commonSites: [string, string, string][] = [
  ['C16', 'Dạ dày', 'stomach'], ['C18', 'Đại tràng', 'colon'], ['C22', 'Gan', 'liver'], ['C25', 'Tụy', 'hpb'], ['C34', 'Phổi', 'lung'],
  ['C44', 'Da', 'skin'], ['C49', 'Mô mềm', 'soft'], ['C50', 'Vú', 'breast'], ['C53', 'Cổ tử cung', 'gyn'], ['C56', 'Buồng trứng', 'gyn'],
  ['C61', 'Tuyến tiền liệt', 'gu'], ['C64', 'Thận', 'kidney'], ['C67', 'Bàng quang', 'urinary_male'], ['C71', 'Não', 'cns'], ['C73', 'Tuyến giáp', 'thyroid'], ['C77', 'Hạch', 'heme'],
]
const siteTiles = computed(() => commonSites.map(([code, name, organ]) => ({ id: code, title: tr(name), ...organTileStyle(organ), count: code })))
const chooseSite = async (code: string | number) => {
  topographyQuery.value = String(code)
  await nextTick()
  document.querySelector('.topography-panel')?.scrollIntoView({ block: 'start' })
}
const headerStats = computed(() => catalog.value ? [
  { value: catalog.value.topography.length, label: tr('Mã vị trí') },
  { value: catalog.value.morphology.length, label: tr('Mã hình thái') },
] : [])

const topographyResults = computed(() => {
  const query = deferredTopographyQuery.value.trim()
  if (!query) {
    return FEATURED_SITES
      .map(code => allTopographyIndex.value.find(item => item.entry.code === code)?.entry)
      .filter(Boolean)
      .slice(0, topographyLimit.value) as TopographyEntry[]
  }
  const normalized = normalizePathologySearch(query)
  return allTopographyIndex.value
    .map(({ entry, fields }) => {
      const exactCode = normalizePathologySearch(entry.code).includes(normalized)
      return { entry, score: exactCode ? 1000 : topographySearchScore(fields, query) }
    })
    .filter(item => item.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(item => item.entry)
    .slice(0, topographyLimit.value)
})

const behaviourItems = computed(() => [
  { value: 'all', label: tr('Tất cả hành vi') },
  ...Object.entries(catalog.value?.behaviours || {}).map(([value, item]) => ({ value, label: `/${value} · ${behaviourName(item)}` })),
])
const morphologyAliases = computed(() => pathologyAliasExpansions(deferredMorphologyQuery.value))
const combinedCode = computed(() => {
  if (!selectedTopography.value && !selectedMorphology.value) return ''
  return [selectedTopography.value?.code, selectedMorphology.value?.code].filter(Boolean).join(' · ')
})
const selectedBehaviour = computed(() => selectedMorphology.value
  ? catalog.value?.behaviours?.[selectedMorphology.value.behaviour]
  : null)

const setMorphology = (entry: MorphologyEntry) => {
  selectedMorphology.value = entry
}
const toggleTopography = (entry: TopographyEntry) => {
  const isSelected = selectedTopography.value?.code === entry.code
    && selectedTopography.value?.optional === entry.optional
  selectedTopography.value = isSelected ? null : entry
}
const clearTopography = () => {
  selectedTopography.value = null
  topographyQuery.value = ''
  deferredTopographyQuery.value = ''
}
const clearMorphology = () => {
  selectedMorphology.value = null
}
const clearSelections = () => {
  clearTopography()
  clearMorphology()
}
const continueToMorphology = () => {
  morphologyInputRef.value?.scrollIntoView({ block: 'center' })
  window.requestAnimationFrame(() => morphologyInputRef.value?.focus({ preventScroll: true }))
}
const copyCombinedCode = async () => {
  if (!combinedCode.value) return
  await navigator.clipboard.writeText(combinedCode.value)
  copied.value = true
  window.setTimeout(() => { copied.value = false }, 1600)
}
const changeBadges = (entry: MorphologyEntry | TopographyEntry) => [...new Set(entry.changes.map(change => change.type))]
const changeLabel = (value: string) => ({
  'new-four-digit': 'Mã hình thái mới',
  'new-five-digit': 'Mã chi tiết mới',
  'code-change': 'Đổi mã',
  'behaviour-change': 'Đổi mã hành vi',
  'new-term': 'Thuật ngữ mới',
  'term-change': 'Đổi thuật ngữ',
  'new-code': 'Mã vị trí mới',
  'new-optional-code': 'Mã tùy chọn mới',
  'new-optional-term': 'Thuật ngữ tùy chọn mới',
  'optional-term-change': 'Đổi thuật ngữ tùy chọn',
}[value] || value)

watch(morphologyQuery, (value) => {
  if (morphologyTimer) window.clearTimeout(morphologyTimer)
  morphologyLimit.value = 36
  if (!value.trim()) {
    deferredMorphologyQuery.value = ''
    return
  }
  morphologyTimer = window.setTimeout(() => {
    deferredMorphologyQuery.value = value
  }, 160)
})

watch(topographyQuery, (value) => {
  if (topographyTimer) window.clearTimeout(topographyTimer)
  topographyLimit.value = 24
  if (!value.trim()) {
    deferredTopographyQuery.value = ''
    return
  }
  topographyTimer = window.setTimeout(() => {
    deferredTopographyQuery.value = value
  }, 160)
})

watch(behaviourFilter, () => {
  morphologyLimit.value = 36
})

onUnmounted(() => {
  if (morphologyTimer) window.clearTimeout(morphologyTimer)
  if (topographyTimer) window.clearTimeout(topographyTimer)
})

const route = useRoute()
watch(() => route.query.q, (q) => {
  if (typeof q === 'string') morphologyQuery.value = q
}, { immediate: true })
watch(() => [catalog.value, route.query.code, route.query.kind] as const, ([data, code, kind]) => {
  if (!data || typeof code !== 'string') return
  if (kind === 'topography' || kind === 'optional') {
    const entries = kind === 'optional' ? data.optionalTopography : data.topography
    const entry = entries.find(item => item.code === code)
    if (!entry) return
    includeOptionalTopography.value = kind === 'optional'
    selectedTopography.value = entry
    topographyQuery.value = code
    return
  }
  const entry = data.morphology.find(item => item.code === code)
  // Cases carry the older four-digit codes; the search matches those too.
  if (!entry) {
    morphologyQuery.value = code
    return
  }
  selectedMorphology.value = entry
  morphologyQuery.value = code
}, { immediate: true })

onMounted(async () => {
  try {
    const response = await fetch('/icdo-data/icdo4-catalog.json')
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const loadedCatalog = await response.json() as Catalog
    catalog.value = loadedCatalog
    morphologyIndex.value = loadedCatalog.morphology.map(entry => ({ entry, fields: morphologyFields(entry) }))
    standardTopographyIndex.value = loadedCatalog.topography.map(entry => ({ entry, fields: topographyFields(entry) }))
    optionalTopographyIndex.value = loadedCatalog.optionalTopography.map(entry => ({ entry, fields: topographyFields(entry) }))
  } catch (error: any) {
    loadError.value = `Không thể tải danh mục ICD-O-4: ${error?.message || 'lỗi không xác định'}`
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="icdo-page">
    <PageHeader
      :title="tr('Tra mã')"
      highlight="ICD-O-4"
      :stats="headerStats"
      :description="tr('Chọn vị trí u, rồi chọn hình thái để ghép thành mã hoàn chỉnh. Tìm bằng tiếng Việt, tiếng Anh, mã hoặc từ viết tắt.')"
    >
      <template #actions>
        <v-btn v-if="catalog" :href="catalog.meta.sourceUrl" target="_blank" rel="noopener" variant="outlined" color="white" append-icon="mdi-open-in-new">{{ tr('Nguồn ICD-O-4') }}</v-btn>
      </template>
    </PageHeader>

    <div v-if="catalog" class="organ-picker">
      <OrganTiles :items="siteTiles" :active="topographyQuery" :label="tr('Vị trí hay dùng')" compact @select="chooseSite" />
    </div>

    <main id="coding-workspace" class="page-panel icdo-workspace">
      <div v-if="loading" class="state-panel"><v-progress-circular indeterminate color="primary" /><span>{{ tr('Đang kiểm tra và lập chỉ mục ICD-O-4...') }}</span></div>
      <div v-else-if="loadError" class="state-panel error"><v-icon>mdi-alert-circle-outline</v-icon><span>{{ loadError }}</span></div>

      <template v-else-if="catalog">
        <section class="coding-strip" aria-labelledby="coding-summary-title">
          <div class="strip-heading">
            <h2 id="coding-summary-title">{{ tr('Mã đang ghép') }}</h2>
            <div class="summary-actions">
              <button v-if="selectedTopography || selectedMorphology" class="clear-selection-button" @click="clearSelections">
                <v-icon size="17">mdi-backspace-outline</v-icon><span>{{ tr('Bỏ chọn tất cả') }}</span>
              </button>
              <button class="icon-button" :disabled="!combinedCode" :title="copied ? tr('Đã sao chép') : tr('Sao chép mã đang chọn')" @click="copyCombinedCode">
                <v-icon size="20">{{ copied ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
              </button>
            </div>
          </div>
          <div class="selection-grid">
            <div class="selection-cell" :class="{ empty: !selectedTopography }">
              <div class="selection-label"><span>{{ tr('Vị trí u') }}</span><button v-if="selectedTopography" :title="tr('Bỏ chọn vị trí')" @click="clearTopography"><v-icon size="17">mdi-close</v-icon></button></div>
              <strong>{{ selectedTopography?.code || tr('Chưa chọn') }}</strong>
              <p v-if="selectedTopography">{{ nameFor(selectedTopography.preferred) }}</p>
              <small>{{ selectedTopography ? nameNote(selectedTopography.preferred) : tr('Chọn ở bước 1') }}</small>
            </div>
            <div class="selection-cell" :class="{ empty: !selectedMorphology }">
              <div class="selection-label"><span>{{ tr('Hình thái') }}</span><button v-if="selectedMorphology" :title="tr('Bỏ chọn hình thái')" @click="clearMorphology"><v-icon size="17">mdi-close</v-icon></button></div>
              <strong>{{ selectedMorphology?.code || tr('Chưa chọn') }}</strong>
              <p v-if="selectedMorphology">{{ nameFor(selectedMorphology.preferred) }}</p>
              <small>{{ selectedMorphology ? nameNote(selectedMorphology.preferred) : tr('Chọn ở bước 2') }}</small>
            </div>
            <div class="combined-cell" :class="{ ready: selectedTopography && selectedMorphology }">
              <span>{{ tr('Mã hoàn chỉnh') }}</span>
              <strong>{{ combinedCode || 'Cxx.x · xxxxx/x' }}</strong>
              <p>{{ selectedBehaviour ? `${selectedBehaviour.vi} / ${selectedBehaviour.en}` : tr('Mã hành vi nằm sau dấu “/” của mã hình thái.') }}</p>
            </div>
          </div>
          <p class="coding-note"><v-icon size="16">mdi-information-outline</v-icon> {{ tr('ICD-O mã hóa vị trí và hình thái trên hai trục độc lập. Luôn đối chiếu quy tắc đăng ký ung thư và hạn chế vị trí của từng thực thể trước khi sử dụng.') }}</p>

          <section v-if="selectedMorphology" class="selected-profile" aria-labelledby="selected-profile-title">
            <div class="detail-title">
              <div><h2 id="selected-profile-title">{{ selectedMorphology.code }} · {{ nameFor(selectedMorphology.preferred) }}</h2></div>
              <button class="icon-button" :title="tr('Đóng hồ sơ')" @click="clearMorphology"><v-icon size="20">mdi-close</v-icon></button>
            </div>
            <div class="detail-grid">
              <div>
                <span class="detail-label">{{ tr('Danh pháp chính thức / Preferred term') }}</span>
                <strong>{{ selectedMorphology.preferred }}</strong>
                <p>{{ translatedText(selectedMorphology.preferred) || tr('Chưa có bản dịch tiếng Việt đã kiểm duyệt; giữ nguyên danh pháp nguồn để tránh diễn giải sai.') }}</p>
              </div>
              <div>
                <span class="detail-label">{{ tr('Hành vi / Behaviour') }}</span>
                <strong>/{{ selectedMorphology.behaviour }} · {{ selectedBehaviour?.vi }}</strong>
                <p>{{ selectedBehaviour?.en }}</p>
              </div>
            </div>
            <details v-if="selectedMorphology.terms.length" class="term-disclosure">
              <summary><span>{{ tr('Thuật ngữ và tên gọi liên quan') }}</span><strong>{{ selectedMorphology.terms.length }}</strong><v-icon size="18">mdi-chevron-down</v-icon></summary>
              <div class="term-table">
                <div class="table-head"><span>{{ tr('Quan hệ') }}</span><span>{{ tr('Tên tiếng Việt') }}</span><span>{{ tr('Thuật ngữ WHO/IARC') }}</span></div>
                <div v-for="term in selectedMorphology.terms.slice(0, 18)" :key="`${term.type}-${term.term}`" class="table-row">
                  <span>{{ term.type }}</span>
                  <span>{{ translatedText(term.term) || tr(sourceOnlyLabel) }}</span>
                  <span>{{ term.term }}</span>
                </div>
              </div>
            </details>
            <div v-if="selectedMorphology.codeReferences.length || selectedMorphology.notes.length || selectedMorphology.includes.length || selectedMorphology.excludes.length" class="coding-details">
              <p v-if="selectedMorphology.codeReferences.length"><strong>{{ tr('Giới hạn vị trí:') }}</strong> {{ selectedMorphology.codeReferences.join(' · ') }}</p>
              <p v-if="selectedMorphology.includes.length"><strong>{{ tr('Bao gồm:') }}</strong> {{ selectedMorphology.includes.join(' · ') }}</p>
              <p v-if="selectedMorphology.excludes.length"><strong>{{ tr('Loại trừ:') }}</strong> {{ selectedMorphology.excludes.join(' · ') }}</p>
              <p v-if="selectedMorphology.notes.length"><strong>{{ tr('Ghi chú nguồn:') }}</strong> {{ selectedMorphology.notes.join(' · ') }}</p>
            </div>
          </section>
        </section>

        <section class="lookup-grid">
          <aside class="topography-panel">
            <div class="panel-heading compact">
              <h2>{{ tr('1. Chọn vị trí u nguyên phát') }}</h2>
              <button v-if="selectedTopography" class="clear-selection-button" @click="clearTopography"><v-icon size="17">mdi-close</v-icon><span>{{ tr('Bỏ chọn') }}</span></button>
            </div>
            <div v-if="selectedTopography" class="selected-site-summary">
              <span class="site-code">{{ selectedTopography.code }}</span>
              <span><strong>{{ nameFor(selectedTopography.preferred) }}</strong><small>{{ nameNote(selectedTopography.preferred) }}</small></span>
              <button :title="tr('Bỏ chọn vị trí')" @click="clearTopography"><v-icon size="18">mdi-close</v-icon></button>
            </div>
            <div v-if="selectedTopography" class="topography-feedback" aria-live="polite">
              <div>
                <span>{{ selectedMorphology ? tr('Đã đủ vị trí và hình thái') : tr('Đã chọn vị trí') }}</span>
                <strong>{{ selectedMorphology ? combinedCode : `${selectedTopography.code} · ${tr('Chờ mã hình thái')}` }}</strong>
                <p v-if="!selectedMorphology">{{ tr('Vị trí không tự lọc chẩn đoán vì ICD-O mã hóa vị trí và hình thái trên hai trục độc lập. Tiếp tục chọn hình thái để tạo mã hồ sơ.') }}</p>
                <p v-else>{{ tr('Mã vị trí đã được ghép với mã hình thái và hành vi đang chọn.') }}</p>
              </div>
              <button v-if="!selectedMorphology" class="next-step-button" @click="continueToMorphology">
                {{ tr('Chọn hình thái') }} <v-icon size="18">mdi-arrow-right</v-icon>
              </button>
              <button v-else class="next-step-button" @click="copyCombinedCode">
                {{ copied ? tr('Đã sao chép') : tr('Sao chép mã') }} <v-icon size="18">{{ copied ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>
              </button>
            </div>
            <label class="search-box topo-search">
              <v-icon size="20">mdi-map-search-outline</v-icon>
              <input v-model="topographyQuery" type="search" :placeholder="tr('Vú, phổi, dạ dày, breast, C50...')">
              <button v-if="topographyQuery" :title="tr('Xóa nội dung tìm kiếm')" @click="topographyQuery = ''"><v-icon size="18">mdi-close</v-icon></button>
            </label>
            <label class="optional-toggle">
              <input v-model="includeOptionalTopography" type="checkbox">
              <span><strong>{{ tr('Hiện mã vị trí chi tiết tùy chọn') }}</strong><small>ICD-O-4 optional four-digit topography</small></span>
            </label>

            <div class="topography-list">
              <button v-for="entry in topographyResults" :key="`${entry.optional}-${entry.code}`" class="topography-item" :class="{ selected: selectedTopography?.code === entry.code && selectedTopography?.optional === entry.optional }" @click="toggleTopography(entry)">
                <span class="site-code">{{ entry.code }}</span>
                <span class="site-copy">
                  <strong>{{ nameFor(entry.preferred) }}</strong>
                  <small>{{ nameNote(entry.preferred) }}</small>
                  <i v-if="entry.optional">{{ tr('Mã chi tiết tùy chọn') }}</i>
                </span>
                <v-icon size="18">{{ selectedTopography?.code === entry.code && selectedTopography?.optional === entry.optional ? 'mdi-check-circle' : 'mdi-chevron-right' }}</v-icon>
              </button>
            </div>
            <button v-if="topographyResults.length >= topographyLimit" class="load-more" @click="topographyLimit += 24">{{ tr('Hiện thêm vị trí') }}</button>
          </aside>

          <div class="morphology-panel">
            <div class="panel-heading">
              <h2>{{ tr('2. Chọn hình thái') }}</h2>
              <span>{{ tr('Đang hiển thị') }} {{ morphologyResults.length.toLocaleString('vi-VN') }} / {{ morphologyResultCount.toLocaleString('vi-VN') }} {{ tr('kết quả') }}</span>
            </div>
            <div class="search-row">
              <label class="search-box">
                <v-icon size="21">mdi-magnify</v-icon>
                <input ref="morphologyInputRef" v-model="morphologyQuery" type="search" :placeholder="tr('Tên Việt, English, BCC, SCC, HCC, PTC, 8140/3...')">
                <button v-if="morphologyQuery" :title="tr('Xóa nội dung tìm kiếm')" @click="morphologyQuery = ''"><v-icon size="18">mdi-close</v-icon></button>
              </label>
              <select v-model="behaviourFilter" :aria-label="tr('Lọc theo mã hành vi')">
                <option v-for="item in behaviourItems" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
            </div>
            <p v-if="morphologyAliases.length" class="alias-note"><v-icon size="16">mdi-lightbulb-on-outline</v-icon> {{ tr('Đã nhận dạng viết tắt và đối chiếu với:') }} {{ morphologyAliases.slice(0, 3).join(' · ') }}</p>

            <div v-if="morphologyResults.length" class="morphology-list">
              <article v-for="entry in morphologyResults" :key="entry.code" class="morphology-card" :class="{ selected: selectedMorphology?.code === entry.code }">
                <button class="card-main" @click="setMorphology(entry)">
                  <span class="code-badge">{{ entry.code }}</span>
                  <span class="card-copy">
                    <strong>{{ nameFor(entry.preferred) }}</strong>
                    <span class="english-term">{{ nameNote(entry.preferred) }}</span>
                    <span class="card-meta">
                      <span :class="`behaviour behaviour-${entry.behaviour}`">/{{ entry.behaviour }} {{ behaviourName(catalog.behaviours[entry.behaviour]) || tr('Mã hành vi khác') }}</span>
                      <span v-if="entry.legacyCode && entry.legacyCode !== entry.code">{{ tr('Mã 4 chữ số:') }} {{ entry.legacyCode }}</span>
                      <span>{{ entry.terms.length }} {{ tr('thuật ngữ nguồn') }}</span>
                      <span v-if="translationFor(entry.preferred).status !== 'curated'">{{ tr(icdoTranslationLabel(translationFor(entry.preferred).status)) }}</span>
                      <span v-for="badge in changeBadges(entry).slice(0, 3)" :key="badge">{{ tr(changeLabel(badge)) }}</span>
                    </span>
                  </span>
                  <v-icon size="20">{{ selectedMorphology?.code === entry.code ? 'mdi-check-circle' : 'mdi-chevron-right' }}</v-icon>
                </button>
              </article>
            </div>
            <button v-if="morphologyResults.length < morphologyResultCount" class="load-more" @click="morphologyLimit += 36">
              {{ tr('Hiện thêm mã hình thái (còn') }} {{ (morphologyResultCount - morphologyResults.length).toLocaleString('vi-VN') }})
            </button>
            <div v-if="!morphologyResults.length" class="empty-results"><v-icon size="32">mdi-database-search-outline</v-icon><strong>{{ tr('Chưa tìm thấy mã phù hợp') }}</strong><span>{{ tr('Thử tên tiếng Việt, tên tiếng Anh, mã ICD-O-4 hoặc một từ viết tắt chuyên ngành.') }}</span></div>
          </div>

        </section>

        <section class="source-panel">
          <div><h2>{{ tr('Bảng cuối cùng ICD-O-4 của IARC/WHO') }}</h2><span>{{ tr('Dữ liệu được lập chỉ mục từ ba tệp người dùng cung cấp; tên tiếng Anh và cấu trúc mã được giữ nguyên. Bản dịch tiếng Việt chỉ hỗ trợ tìm và học.') }}</span></div>
          <div class="source-links">
            <a :href="catalog.meta.sourceUrl" target="_blank" rel="noopener"><span><strong>WHO/IARC</strong><small>ICD-O-4 official tables</small></span><v-icon size="18">mdi-open-in-new</v-icon></a>
            <a :href="catalog.meta.releaseUrl" target="_blank" rel="noopener"><span><strong>IARC News</strong><small>{{ tr('Thông báo phát hành bảng cuối cùng') }}</small></span><v-icon size="18">mdi-open-in-new</v-icon></a>
          </div>
        </section>
      </template>
    </main>
  </div>
</template>

<style scoped>
.icdo-page { min-height: 100%; color: var(--ink); }
.organ-picker { width: min(var(--page-width), 100%); margin: 0 auto; padding: 0 var(--page-gutter) 32px; }
small { font-size: .85rem; }
button { cursor: pointer; }
h2 { margin: 0; font-size: 1.4rem; line-height: 1.25; }
.state-panel { min-height: 300px; display: grid; place-items: center; align-content: center; gap: 15px; }.state-panel.error { color: #a7343f; }

.coding-strip { padding: 18px 22px 20px; background: #fff; border: 1px solid var(--line); border-radius: 8px; }
.strip-heading, .panel-heading, .detail-title { display: flex; align-items: center; justify-content: space-between; gap: 12px 20px; }
.summary-actions { min-height: 38px; display: flex; align-items: center; gap: 8px; }
.icon-button { width: 38px; height: 38px; flex: none; display: grid; place-items: center; color: #0b5f73; background: #fff; border: 1px solid #c3d3da; border-radius: 5px; }.icon-button:disabled { opacity: .45; cursor: not-allowed; }
.clear-selection-button { min-height: 38px; padding: 0 11px; display: inline-flex; align-items: center; gap: 6px; color: #8c2c3a; background: #fff; border: 1px solid #dfbfc5; border-radius: 5px; font-size: .9rem; font-weight: 600; }.clear-selection-button:hover { background: #fdf1f2; }
.selection-grid { margin-top: 10px; display: grid; grid-template-columns: 1fr 1fr .8fr; }
.selection-cell, .combined-cell { min-width: 0; padding: 4px 20px; display: flex; flex-direction: column; border-left: 1px solid var(--line); }
.selection-cell:first-child { padding-left: 0; border-left: 0; }
.selection-label { min-height: 28px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.selection-label > span, .combined-cell > span { color: var(--ink-muted); font-size: .9rem; }
.selection-label button { width: 28px; height: 28px; display: grid; place-items: center; color: #8c2c3a; background: transparent; border: 0; }
.selection-cell strong { font-size: 1.15rem; }
.selection-cell p, .combined-cell p { margin: 3px 0 0; color: #334d5a; font-size: .95rem; line-height: 1.45; }
.selection-cell small { margin-top: 2px; color: var(--ink-muted); }
.selection-cell.empty strong { color: var(--ink-muted); font-weight: 500; }
.combined-cell > span { min-height: 28px; display: flex; align-items: center; }
.combined-cell strong { color: var(--ink-muted); font: 700 1.6rem/1.2 var(--font-heading); }
.combined-cell.ready strong { color: #0b5f73; }
.coding-note { max-width: 170ch; margin: 14px 0 0; display: flex; align-items: flex-start; gap: 8px; color: var(--ink-muted); font-size: .9rem; line-height: 1.5; }.coding-note .v-icon { margin-top: 3px; }

.selected-profile { margin-top: 18px; padding-top: 18px; border-top: 1px solid var(--line); }
.detail-grid { margin-top: 14px; display: grid; grid-template-columns: 1.4fr .6fr; gap: 24px; }
.detail-label { display: block; color: var(--ink-muted); font-size: .9rem; }
.detail-grid strong { display: block; margin-top: 3px; font-size: 1.05rem; }.detail-grid p { margin: 3px 0 0; color: var(--ink-muted); font-size: .95rem; }
.term-disclosure { margin-top: 16px; border: 1px solid var(--line); border-radius: 6px; }
.term-disclosure summary { min-height: 44px; padding: 0 14px; display: flex; align-items: center; gap: 9px; color: #0b5f73; cursor: pointer; list-style: none; font-size: .95rem; font-weight: 600; }.term-disclosure summary::-webkit-details-marker { display: none; }.term-disclosure summary strong { margin-left: auto; color: var(--ink-muted); font-weight: 500; }.term-disclosure[open] summary .v-icon { transform: rotate(180deg); }
.table-head, .table-row { display: grid; grid-template-columns: 130px 1fr 1fr; border-top: 1px solid var(--line); font-size: .9rem; }.table-head { font-weight: 600; background: #f3f7f8; }.table-head span, .table-row span { min-width: 0; padding: 9px 14px; }.table-row { color: #334d5a; }
.coding-details { margin-top: 14px; padding: 12px 16px; color: #3f4a3a; background: #fff6df; border-radius: 6px; font-size: .95rem; line-height: 1.55; }.coding-details p { margin: 5px 0; }

/* Step 1 on the left, step 2 beside it. */
.lookup-grid { margin-top: 28px; display: grid; grid-template-columns: 360px minmax(0, 1fr); align-items: start; gap: 32px; }
.topography-panel { scroll-margin-top: 90px; }
.panel-heading { min-height: 38px; }.panel-heading > span { color: var(--ink-muted); font-size: .9rem; }
.search-row { margin-top: 12px; display: grid; grid-template-columns: minmax(0, 1fr) 240px; gap: 10px; }
.search-box { min-height: 48px; padding: 0 13px; display: flex; align-items: center; gap: 9px; background: #fff; border: 1px solid #8da4af; border-radius: 6px; }.search-box:focus-within { border-color: #0b5f73; box-shadow: 0 0 0 2px rgba(11, 95, 115, .25); }.search-box input { min-width: 0; flex: 1; align-self: stretch; border: 0; outline: 0; color: var(--ink); background: transparent; font: 400 1rem var(--font-body); }.search-box input::placeholder { color: #5a6d77; opacity: 1; }.search-box button { color: #546975; }
.search-row select { min-height: 48px; padding: 0 12px; color: var(--ink); background: #fff; border: 1px solid #8da4af; border-radius: 6px; font: 500 .95rem var(--font-body); }
.topo-search { margin-top: 12px; }
.alias-note { margin: 10px 0 0; padding: 9px 12px; color: #244e61; background: #dff1ee; border-radius: 6px; font-size: .9rem; }
.selected-site-summary { margin-top: 12px; padding: 11px 12px; display: grid; grid-template-columns: 62px minmax(0, 1fr) 30px; align-items: center; gap: 12px; background: #dff1ee; border-radius: 6px; }.selected-site-summary > span:nth-child(2) { min-width: 0; display: flex; flex-direction: column; }.selected-site-summary small { color: #3f5a63; }.selected-site-summary button { width: 30px; height: 30px; display: grid; place-items: center; color: #8c2c3a; background: transparent; }
.topography-feedback { margin-top: 8px; padding: 13px 14px; display: grid; justify-items: start; gap: 12px; background: #fff6df; border-radius: 6px; }.topography-feedback span { color: #6b4a00; font-size: .9rem; }.topography-feedback strong { display: block; font-size: 1.05rem; }.topography-feedback p { margin: 5px 0 0; color: #56604f; font-size: .9rem; line-height: 1.5; }
.next-step-button { min-height: 40px; padding: 0 14px; display: inline-flex; align-items: center; gap: 7px; color: #fff; background: #17455c; border-radius: 6px; font-size: .95rem; font-weight: 600; }.next-step-button:hover { background: #0f3447; }
.optional-toggle { margin: 12px 0; display: flex; align-items: flex-start; gap: 9px; font-size: .95rem; cursor: pointer; }.optional-toggle input { margin-top: 5px; accent-color: #0b6b69; }.optional-toggle span { display: flex; flex-direction: column; }.optional-toggle strong { font-weight: 500; }.optional-toggle small { color: var(--ink-muted); }

.topography-list, .morphology-list { background: #fff; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.morphology-list { margin-top: 16px; }
.topography-item, .card-main { width: 100%; padding: 12px 14px; display: grid; grid-template-columns: 62px minmax(0, 1fr) 20px; align-items: center; gap: 12px; color: inherit; background: transparent; border: 0; text-align: left; }
.topography-item + .topography-item, .morphology-card + .morphology-card { border-top: 1px solid var(--line); }
.card-main { padding: 14px 18px; grid-template-columns: 84px minmax(0, 1fr) 20px; gap: 14px; }
.morphology-card { content-visibility: auto; contain-intrinsic-size: auto 96px; }
.topography-item:hover, .morphology-card:hover { background: #f1f6f8; }.topography-item.selected, .morphology-card.selected { background: #dff1ee; }
.topography-item:focus-visible, .card-main:focus-visible { outline: 2px solid #0b5f73; outline-offset: -2px; }
.site-code, .code-badge { color: #0b5f73; font-size: 1rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.code-badge { align-self: start; font-size: 1.05rem; }
.site-copy, .card-copy { min-width: 0; display: flex; flex-direction: column; }.site-copy strong { font-size: .95rem; font-weight: 600; line-height: 1.4; }.site-copy small { color: var(--ink-muted); line-height: 1.45; }.site-copy i { color: #6b4a00; font-size: .85rem; font-style: normal; }
.card-copy strong { font-size: 1.05rem; font-weight: 600; line-height: 1.4; }.english-term { color: #3b5a69; font-size: .95rem; font-style: italic; line-height: 1.45; }
.card-meta { margin-top: 7px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; color: var(--ink-muted); font-size: .875rem; }
.behaviour { padding: 2px 8px; color: #355566; background: #e4edf1; border-radius: 4px; font-weight: 600; }.behaviour-3, .behaviour-6, .behaviour-9 { color: #8f2231; background: #fbe6e9; }.behaviour-0 { color: #116544; background: #dcf2e6; }.behaviour-2 { color: #6b4a00; background: #fdf0c8; }
.load-more { width: 100%; min-height: 44px; margin-top: 12px; padding: 9px; color: #0b5f73; background: #fff; border: 1px solid #a9c3cd; border-radius: 6px; font-size: .95rem; font-weight: 600; }
.empty-results { min-height: 220px; margin-top: 16px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; color: var(--ink-muted); text-align: center; }.empty-results strong { color: var(--ink); }.empty-results span { max-width: 52ch; font-size: .95rem; }

.source-panel { margin-top: 40px; padding-top: 24px; display: grid; grid-template-columns: 1.2fr 1fr; gap: 24px 48px; border-top: 1px solid var(--line); }.source-panel > div > span { display: block; max-width: 75ch; margin-top: 6px; color: var(--ink-muted); font-size: .95rem; line-height: 1.6; }
.source-links { display: grid; align-content: start; }.source-links a { padding: 10px 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #0b5f73; border-top: 1px solid var(--line); }.source-links a:first-child { border-top: 0; }.source-links a:hover strong { text-decoration: underline; }.source-links span { display: flex; flex-direction: column; }.source-links small { color: var(--ink-muted); }

@media (max-width: 1160px) { .lookup-grid { grid-template-columns: 320px minmax(0, 1fr); gap: 28px; } }
@media (max-width: 940px) { .lookup-grid, .source-panel { grid-template-columns: minmax(0, 1fr); }.lookup-grid { gap: 36px; }.topography-list { max-height: 420px; overflow: auto; } }
@media (max-width: 700px) {
  .coding-strip { padding: 14px 16px; }
  .selection-grid, .search-row, .detail-grid { grid-template-columns: minmax(0, 1fr); }
  .selection-cell, .combined-cell { padding: 8px 0; display: grid; grid-template-columns: 96px minmax(0, 1fr); align-items: baseline; border-left: 0; border-top: 1px solid var(--line); }
  .selection-cell > :not(.selection-label), .combined-cell > :not(:first-child) { grid-column: 2; }
  .selection-cell.empty small, .combined-cell p { display: none; }
  .selection-label { min-height: 0; }
 .selection-cell:first-child { border-top: 0; }
  .clear-selection-button span { display: none; }
  .card-main { padding: 13px 14px; grid-template-columns: 68px minmax(0, 1fr) 20px; gap: 10px; }
  .table-head, .table-row { grid-template-columns: 88px 1fr; }.table-head span:last-child, .table-row span:last-child { grid-column: 1 / -1; }
}
</style>
