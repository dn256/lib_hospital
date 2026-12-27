<script setup lang="ts">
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
  if (!entry) return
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
    <section class="icdo-hero">
      <div class="hero-copy">
        <p class="eyebrow">IARC · FINAL TABLES 20.07.2026</p>
        <h1>{{ tr('Tra cứu ICD-O-4') }}</h1>
        <p>{{ tr('Tra mã vị trí cơ quan và hình thái u bằng tiếng Việt, English, mã đầy đủ hoặc từ viết tắt. Danh pháp tiếng Anh được giữ nguyên theo bảng chính thức của WHO/IARC.') }}</p>
        <div class="hero-actions">
          <a href="#coding-workspace" class="primary-action"><v-icon size="18">mdi-magnify</v-icon> {{ tr('Bắt đầu tra cứu') }}</a>
          <a :href="catalog?.meta?.sourceUrl" target="_blank" rel="noopener" class="secondary-action"><v-icon size="18">mdi-open-in-new</v-icon> {{ tr('Nguồn ICD-O-4') }}</a>
        </div>
      </div>
      <div class="hero-stats" :aria-label="tr('Thống kê danh mục')">
        <div><strong>{{ catalog?.meta?.morphologyCodeCount?.toLocaleString('vi-VN') || '2.390' }}</strong><span>{{ tr('mã hình thái') }}</span></div>
        <div><strong>{{ catalog?.meta?.morphologyTermCount?.toLocaleString('vi-VN') || '4.720' }}</strong><span>{{ tr('thuật ngữ') }}</span></div>
        <div><strong>{{ catalog?.meta?.topographyCodeCount?.toLocaleString('vi-VN') || '337' }}</strong><span>{{ tr('mã vị trí chuẩn') }}</span></div>
      </div>
    </section>

    <main id="coding-workspace" class="icdo-workspace">
      <div v-if="loading" class="state-panel"><v-progress-circular indeterminate color="primary" /><span>{{ tr('Đang kiểm tra và lập chỉ mục ICD-O-4...') }}</span></div>
      <div v-else-if="loadError" class="state-panel error"><v-icon>mdi-alert-circle-outline</v-icon><span>{{ loadError }}</span></div>

      <template v-else-if="catalog">
        <section class="coding-strip" aria-labelledby="coding-summary-title">
          <div class="strip-heading">
            <div><p>{{ tr('PHIẾU MÃ HÓA HAI TRỤC') }}</p><h2 id="coding-summary-title">{{ tr('Vị trí + Hình thái / Hành vi') }}</h2></div>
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
              <div class="selection-label"><span>{{ tr('01 · VỊ TRÍ CƠ QUAN / TOPOGRAPHY') }}</span><button v-if="selectedTopography" :title="tr('Bỏ chọn vị trí')" @click="clearTopography"><v-icon size="17">mdi-close</v-icon></button></div>
              <strong>{{ selectedTopography?.code || tr('Chưa chọn mã Cxx.x') }}</strong>
              <p v-if="selectedTopography">{{ nameFor(selectedTopography.preferred) }}</p>
              <small>{{ selectedTopography ? nameNote(selectedTopography.preferred) : tr('Chọn cơ quan ở cột bên phải') }}</small>
            </div>
            <div class="selection-cell" :class="{ empty: !selectedMorphology }">
              <div class="selection-label"><span>{{ tr('02 · HÌNH THÁI / MORPHOLOGY') }}</span><button v-if="selectedMorphology" :title="tr('Bỏ chọn hình thái')" @click="clearMorphology"><v-icon size="17">mdi-close</v-icon></button></div>
              <strong>{{ selectedMorphology?.code || tr('Chưa chọn mã 5 chữ số / hành vi') }}</strong>
              <p v-if="selectedMorphology">{{ nameFor(selectedMorphology.preferred) }}</p>
              <small>{{ selectedMorphology ? nameNote(selectedMorphology.preferred) : tr('Tìm chẩn đoán ở vùng kết quả chính') }}</small>
            </div>
            <div class="combined-cell" :class="{ ready: selectedTopography && selectedMorphology }">
              <span>{{ tr('KẾT QUẢ ĐỐI CHIẾU') }}</span>
              <strong>{{ combinedCode || 'Cxx.x · xxxxx/x' }}</strong>
              <p>{{ selectedBehaviour ? `${selectedBehaviour.vi} / ${selectedBehaviour.en}` : tr('Mã hành vi nằm sau dấu “/” của mã hình thái.') }}</p>
            </div>
          </div>
          <p class="coding-note"><v-icon size="16">mdi-information-outline</v-icon> {{ tr('ICD-O mã hóa vị trí và hình thái trên hai trục độc lập. Luôn đối chiếu quy tắc đăng ký ung thư và hạn chế vị trí của từng thực thể trước khi sử dụng.') }}</p>

          <section v-if="selectedMorphology" class="selected-profile" aria-labelledby="selected-profile-title">
            <div class="detail-title">
              <div><p>{{ tr('HỒ SƠ MÃ ĐANG CHỌN') }}</p><h2 id="selected-profile-title">{{ selectedMorphology.code }} · {{ nameFor(selectedMorphology.preferred) }}</h2></div>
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
          <div class="morphology-panel">
            <div class="panel-heading">
              <div><p>{{ tr('BƯỚC 2 · CHẨN ĐOÁN / MORPHOLOGY') }}</p><h2>{{ tr('Tra mã hình thái') }}</h2></div>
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
                  <span class="translation-status" :class="translationFor(entry.preferred).status">{{ tr(icdoTranslationLabel(translationFor(entry.preferred).status)) }}</span>
                  <h3>{{ nameFor(entry.preferred) }}</h3>
                  <p class="english-term">{{ nameNote(entry.preferred) }}</p>
                  <div class="card-meta">
                    <span>{{ tr('Mã hình thái 4 chữ số để tra cứu:') }} {{ entry.legacyCode || tr('Không áp dụng') }}</span>
                    <span>{{ entry.terms.length }} {{ tr('thuật ngữ nguồn') }}</span>
                  </div>
                  <div v-if="changeBadges(entry).length" class="change-row">
                    <span v-for="badge in changeBadges(entry).slice(0, 3)" :key="badge">{{ tr(changeLabel(badge)) }}</span>
                  </div>
                </button>
                <div class="behaviour-row">
                  <span :class="`behaviour behaviour-${entry.behaviour}`">/{{ entry.behaviour }} · {{ behaviourName(catalog.behaviours[entry.behaviour]) || tr('Mã hành vi khác') }}</span>
                  <button :title="tr('Chọn mã hình thái này')" @click="setMorphology(entry)"><v-icon size="19">mdi-arrow-right</v-icon></button>
                </div>
              </article>
            </div>
            <button v-if="morphologyResults.length < morphologyResultCount" class="load-more" @click="morphologyLimit += 36">
              {{ tr('Hiện thêm mã hình thái (còn') }} {{ (morphologyResultCount - morphologyResults.length).toLocaleString('vi-VN') }})
            </button>
            <div v-if="!morphologyResults.length" class="empty-results"><v-icon size="32">mdi-database-search-outline</v-icon><strong>{{ tr('Chưa tìm thấy mã phù hợp') }}</strong><span>{{ tr('Thử tên tiếng Việt, tên tiếng Anh, mã ICD-O-4 hoặc một từ viết tắt chuyên ngành.') }}</span></div>
          </div>

          <aside class="topography-panel">
            <div class="panel-heading compact">
              <div><p>{{ tr('BƯỚC 1 · CƠ QUAN / TOPOGRAPHY') }}</p><h2>{{ tr('Chọn vị trí u nguyên phát') }}</h2></div>
              <button v-if="selectedTopography" class="clear-selection-button" @click="clearTopography"><v-icon size="17">mdi-close</v-icon><span>{{ tr('Bỏ chọn') }}</span></button>
            </div>
            <div v-if="selectedTopography" class="selected-site-summary">
              <span class="site-code">{{ selectedTopography.code }}</span>
              <span><strong>{{ nameFor(selectedTopography.preferred) }}</strong><small>{{ nameNote(selectedTopography.preferred) }}</small></span>
              <button :title="tr('Bỏ chọn vị trí')" @click="clearTopography"><v-icon size="18">mdi-close</v-icon></button>
            </div>
            <div v-if="selectedTopography" class="topography-feedback" aria-live="polite">
              <div>
                <span>{{ selectedMorphology ? tr('ĐÃ ĐỦ HAI TRỤC MÃ HÓA') : tr('ĐÃ GHI NHẬN VỊ TRÍ') }}</span>
                <strong>{{ selectedMorphology ? combinedCode : `${selectedTopography.code} · ${tr('Chờ mã hình thái')}` }}</strong>
                <p v-if="!selectedMorphology">{{ tr('Vị trí không tự lọc chẩn đoán vì ICD-O mã hóa vị trí và hình thái trên hai trục độc lập. Tiếp tục chọn hình thái để tạo mã hồ sơ.') }}</p>
                <p v-else>{{ tr('Mã vị trí đã được ghép với mã hình thái và hành vi đang chọn.') }}</p>
              </div>
              <button v-if="!selectedMorphology" class="next-step-button" @click="continueToMorphology">
                {{ tr('Chọn hình thái') }} <v-icon size="18">mdi-arrow-up</v-icon>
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
        </section>

        <section class="source-panel">
          <div><p>{{ tr('NGUỒN DỮ LIỆU') }}</p><h2>{{ tr('Bảng cuối cùng ICD-O-4 của IARC/WHO') }}</h2><span>{{ tr('Dữ liệu được lập chỉ mục từ ba tệp người dùng cung cấp; tên tiếng Anh và cấu trúc mã được giữ nguyên. Bản dịch tiếng Việt chỉ hỗ trợ tìm và học.') }}</span></div>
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
.icdo-page { min-height: 100vh; color: #17364a; background: rgba(234,241,244,.96); }
.icdo-hero { min-height: 340px; padding: 54px max(28px,calc((100vw - 1500px)/2)); display: grid; grid-template-columns: minmax(0,1fr) 470px; align-items: center; gap: 52px; color: #fff; background: rgba(10,39,57,.9); border-bottom: 3px solid #d4af37; }
.hero-copy { max-width: 840px; }.eyebrow,.panel-heading p,.strip-heading p,.detail-title p,.source-panel > div > p { margin: 0 0 8px; color: #54d9d2; font-size: .75rem; font-weight: 900; letter-spacing: .03em; text-transform: uppercase; }.hero-copy h1 { margin: 0; font: 700 3.2rem/1 var(--font-heading); }.hero-copy > p:last-of-type { max-width: 780px; margin: 17px 0 0; color: #c4d4dc; font-size: .95rem; line-height: 1.7; }.hero-actions { margin-top: 25px; display: flex; flex-wrap: wrap; gap: 10px; }.hero-actions a { min-height: 43px; padding: 0 17px; display: inline-flex; align-items: center; gap: 8px; border-radius: 5px; font-size: .79rem; font-weight: 800; }.primary-action { color: #112e40; background: #f0cb58; }.secondary-action { color: #fff; border: 1px solid rgba(255,255,255,.32); background: rgba(255,255,255,.06); }
.hero-stats { display: grid; grid-template-columns: repeat(3,1fr); border: 1px solid rgba(255,255,255,.18); background: rgba(6,28,43,.5); }.hero-stats div { min-height: 122px; padding: 20px; display: flex; flex-direction: column; justify-content: center; border-right: 1px solid rgba(255,255,255,.16); }.hero-stats div:last-child { border: 0; }.hero-stats strong { color: #f0cb58; font: 700 1.85rem var(--font-heading); }.hero-stats span { margin-top: 4px; color: #b8cad4; font-size: .75rem; }
.icdo-workspace { width: min(1500px,calc(100% - 48px)); margin: 0 auto; padding: 28px 0 50px; }.state-panel { min-height: 300px; display: grid; place-items: center; align-content: center; gap: 15px; background: #fff; border: 1px solid #d2dfe4; }.state-panel.error { color: #a7343f; }
.coding-strip,.morphology-panel,.topography-panel,.source-panel { background: #fff; border: 1px solid #cad9df; border-radius: 6px; box-shadow: 0 12px 30px rgba(17,48,65,.07); }.coding-strip { padding: 22px; }.strip-heading,.panel-heading,.detail-title { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; }.strip-heading h2,.panel-heading h2,.detail-title h2,.source-panel h2 { margin: 0; font: 700 1.6rem/1.2 var(--font-heading); }.summary-actions { display: flex; align-items: center; gap: 8px; }.icon-button { width: 38px; height: 38px; flex: 0 0 38px; display: grid; place-items: center; color: #126b75; background: #f3f8f9; border: 1px solid #c7d9df; border-radius: 4px; }.icon-button:disabled { opacity: .45; cursor: not-allowed; }.clear-selection-button { min-height: 38px; padding: 0 10px; display: inline-flex; align-items: center; justify-content: center; gap: 5px; color: #7b3e47; background: #fff7f7; border: 1px solid #e5c5ca; border-radius: 4px; font-size: .75rem; font-weight: 800; }.clear-selection-button:hover { color: #9b2434; border-color: #cf8994; background: #fff0f1; }
.selection-grid { margin-top: 18px; display: grid; grid-template-columns: 1fr 1fr .8fr; border: 1px solid #cadbe1; }.selection-cell,.combined-cell { min-height: 132px; padding: 17px; display: flex; flex-direction: column; text-align: left; background: #f7fafb; border-right: 1px solid #cadbe1; }.selection-label { display: flex; align-items: center; justify-content: space-between; gap: 10px; }.selection-label > span,.combined-cell > span { color: #12726b; font-size: .75rem; font-weight: 900; }.selection-label button { width: 27px; height: 27px; flex: 0 0 27px; display: grid; place-items: center; color: #78505a; background: #fff; border: 1px solid #dccbd0; border-radius: 3px; }.selection-cell strong,.combined-cell strong { margin-top: 8px; color: #123448; font-size: 1.05rem; }.selection-cell p,.combined-cell p { margin: 8px 0 0; color: #425f70; font-size: .75rem; }.selection-cell small { margin-top: 3px; color: #586871; font-size: .75rem; }.selection-cell.empty { border-top: 3px solid #9eafb8; }.combined-cell { border-right: 0; background: #102f43; }.combined-cell > span { color: #63ddd7; }.combined-cell strong { color: #fff; font: 700 1.3rem var(--font-heading); }.combined-cell p { color: #bdd0da; }.combined-cell.ready { border-top: 3px solid #f0cb58; }.coding-note { margin: 14px 0 0; display: flex; align-items: flex-start; gap: 8px; color: #566a75; font-size: .75rem; }
.selected-profile { margin-top: 18px; padding-top: 18px; border-top: 1px solid #d7e2e6; }.selected-profile .detail-title { align-items: center; }.selected-profile .detail-title h2 { font-size: 1.35rem; }.term-disclosure { margin-top: 14px; border: 1px solid #d3dfe4; }.term-disclosure summary { min-height: 44px; padding: 0 12px; display: flex; align-items: center; gap: 9px; color: #31586a; background: #f4f8f9; cursor: pointer; list-style: none; font-size: .75rem; font-weight: 800; }.term-disclosure summary::-webkit-details-marker { display: none; }.term-disclosure summary strong { margin-left: auto; padding: 3px 7px; color: #106f74; background: #dff3f1; border-radius: 10px; font-size: .75rem; }.term-disclosure[open] summary .v-icon { transform: rotate(180deg); }.term-disclosure .term-table { margin-top: 0; border: 0; border-top: 1px solid #d3dfe4; }
.lookup-grid { margin-top: 18px; display: grid; grid-template-columns: minmax(0,1fr) 440px; align-items: start; gap: 18px; }.morphology-panel,.topography-panel { padding: 22px; }.panel-heading > span { color: #586a73; font-size: .75rem; }.panel-heading.compact { align-items: center; }.search-row { margin-top: 16px; display: grid; grid-template-columns: minmax(0,1fr) 260px; gap: 10px; }.search-box { min-height: 46px; padding: 0 13px; display: flex; align-items: center; gap: 9px; background: #fff; border: 1px solid #9db3bd; border-radius: 4px; }.search-box:focus-within { border-color: #128a91; box-shadow: 0 0 0 3px rgba(18,138,145,.1); }.search-box input { min-width: 0; flex: 1; border: 0; outline: 0; color: #17364a; background: transparent; font: 500 .82rem var(--font-body); }.search-box button { color: #546975; }.search-row select { padding: 0 12px; color: #17364a; background: #fff; border: 1px solid #9db3bd; border-radius: 4px; font: 600 .78rem var(--font-body); }.alias-note { margin: 10px 0 0; padding: 8px 10px; display: flex; align-items: center; gap: 7px; color: #365e6e; background: #eef8f7; border-left: 3px solid #1fa39d; font-size: .75rem; }
.morphology-list { margin-top: 16px; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 11px; }.morphology-card { min-width: 0; overflow: hidden; content-visibility: auto; contain-intrinsic-size: 250px; border: 1px solid #cfdae0; border-radius: 5px; background: #fff; }.morphology-card:hover,.morphology-card.selected { border-color: #17999a; box-shadow: 0 10px 22px rgba(20,100,107,.1); }.morphology-card.selected { box-shadow: inset 4px 0 #17999a; }.card-main { width: 100%; min-height: 190px; padding: 15px; display: block; text-align: left; }.code-badge { display: inline-flex; padding: 4px 7px; color: #fff; background: #13536a; border-radius: 3px; font-size: .75rem; font-weight: 900; }.translation-status { float: right; padding: 4px 6px; color: #486672; background: #edf3f5; border-radius: 3px; font-size: .75rem; font-style: normal; font-weight: 800; }.translation-status.curated { color: #08766f; background: #e2f5f2; }.translation-status.assisted { color: #8a6510; background: #fff4d6; }.card-main h3 { min-height: 48px; margin: 13px 0 0; color: #13384b; font: 700 1.06rem/1.32 var(--font-heading); }.english-term { min-height: 38px; margin: 5px 0 0; color: #566874; font-size: .75rem; line-height: 1.45; }.card-meta { margin-top: 12px; padding-top: 10px; display: flex; justify-content: space-between; gap: 10px; color: #5a686f; border-top: 1px solid #e2e9ec; font-size: .75rem; }.change-row { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 5px; }.change-row span { padding: 3px 5px; color: #7b5b08; background: #fff4d1; font-size: .75rem; font-weight: 800; }.behaviour-row { min-height: 42px; padding: 8px 11px; display: flex; align-items: center; justify-content: space-between; background: #f5f8f9; border-top: 1px solid #dce6e9; }.behaviour { padding: 4px 6px; color: #355566; background: #e8f0f3; border-radius: 3px; font-size: .75rem; font-weight: 800; }.behaviour-3,.behaviour-6,.behaviour-9 { color: #9b2434; background: #fce9ec; }.behaviour-0 { color: #14754f; background: #e2f4eb; }.behaviour-2 { color: #815d09; background: #fff2cc; }
.topo-search { margin-top: 14px; }.selected-site-summary { margin-top: 14px; padding: 10px; display: grid; grid-template-columns: 66px minmax(0,1fr) 30px; align-items: center; gap: 10px; color: #173a4d; background: #e9f7f5; border: 1px solid #85c9c5; border-radius: 4px; }.selected-site-summary > span:nth-child(2) { min-width: 0; display: flex; flex-direction: column; }.selected-site-summary strong,.selected-site-summary small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }.selected-site-summary strong { font-size: .75rem; }.selected-site-summary small { margin-top: 3px; color: #556a75; font-size: .75rem; }.selected-site-summary button { width: 30px; height: 30px; display: grid; place-items: center; color: #7b3e47; background: #fff; border: 1px solid #dcbfc5; border-radius: 3px; }.topography-feedback { margin-top: 10px; padding: 13px; display: grid; gap: 12px; color: #173a4d; background: #fff9e8; border: 1px solid #e6cf83; border-left: 4px solid #d4af37; border-radius: 4px; }.topography-feedback > div { min-width: 0; }.topography-feedback span { display: block; color: #8a690d; font-size: .75rem; font-weight: 900; }.topography-feedback strong { display: block; margin-top: 4px; font-size: .82rem; }.topography-feedback p { margin: 6px 0 0; color: #5a6b74; font-size: .75rem; line-height: 1.55; }.next-step-button { min-height: 38px; padding: 0 12px; display: inline-flex; align-items: center; justify-content: center; gap: 7px; color: #fff; background: #126f7c; border-radius: 4px; font-size: .75rem; font-weight: 900; }.next-step-button:hover { background: #0d5965; }.optional-toggle { margin: 10px 0 14px; padding: 10px; display: flex; align-items: flex-start; gap: 9px; color: #315668; background: #f3f7f8; border: 1px solid #dae4e8; font-size: .75rem; }.optional-toggle input { margin-top: 3px; accent-color: #138985; }.optional-toggle span { display: flex; flex-direction: column; }.optional-toggle small { color: #5a6970; font-size: .75rem; }.topography-list { display: grid; gap: 6px; }.topography-item { width: 100%; min-height: 68px; padding: 10px; display: grid; grid-template-columns: 66px minmax(0,1fr) 20px; align-items: center; gap: 10px; text-align: left; background: #fff; border: 1px solid #d3dfe4; border-radius: 4px; }.topography-item:hover,.topography-item.selected { border-color: #138985; background: #edf8f7; }.site-code { padding: 7px 5px; color: #fff; background: #164b60; border-radius: 3px; text-align: center; font-size: .75rem; font-weight: 900; }.site-copy { min-width: 0; display: flex; flex-direction: column; }.site-copy strong { overflow: hidden; color: #173a4d; font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }.site-copy small { margin-top: 3px; overflow: hidden; color: #576871; font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }.site-copy i { width: fit-content; margin-top: 4px; padding: 2px 4px; color: #84610d; background: #fff0bf; font-size: .75rem; font-style: normal; font-weight: 800; }.load-more { width: 100%; margin-top: 9px; padding: 9px; color: #126b75; border: 1px solid #b8d5d7; font-size: .75rem; font-weight: 800; }.empty-results { min-height: 260px; margin-top: 16px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; color: #586972; background: #f6f9fa; border: 1px dashed #b9cbd2; text-align: center; }.empty-results strong { color: #24495a; }.empty-results span { max-width: 500px; font-size: .75rem; }
.detail-panel { margin-top: 18px; padding: 22px; }.detail-grid { margin-top: 17px; display: grid; grid-template-columns: 1.4fr .6fr; border: 1px solid #cedde2; }.detail-grid > div { padding: 16px; background: #f7fafb; border-right: 1px solid #cedde2; }.detail-grid > div:last-child { border: 0; }.detail-label { display: block; color: #13716b; font-size: .75rem; font-weight: 900; }.detail-grid strong { display: block; margin-top: 7px; color: #17384a; font-size: .85rem; }.detail-grid p { margin: 5px 0 0; color: #566a75; font-size: .75rem; }.term-table { margin-top: 14px; border: 1px solid #d3dfe4; }.table-head,.table-row { display: grid; grid-template-columns: 130px 1fr 1fr; }.table-head { color: #fff; background: #164359; font-size: .75rem; font-weight: 900; }.table-head span,.table-row span { min-width: 0; padding: 9px 11px; border-right: 1px solid #d5e1e5; }.table-head span:last-child,.table-row span:last-child { border: 0; }.table-row { color: #456272; border-top: 1px solid #dde6e9; font-size: .75rem; }.table-row:nth-child(odd) { background: #f7fafb; }.coding-details { margin-top: 14px; padding: 12px 14px; color: #526d79; background: #fff9e8; border-left: 3px solid #d4af37; font-size: .75rem; }.coding-details p { margin: 5px 0; }
.source-panel { margin-top: 18px; padding: 24px; display: grid; grid-template-columns: .7fr 1.3fr; gap: 30px; color: #fff; background: #133a4e; border-color: #1d5268; }.source-panel > div > span { display: block; margin-top: 10px; color: #bfd0d9; font-size: .75rem; line-height: 1.6; }.source-links { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }.source-links a { min-height: 70px; padding: 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #fff; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.18); border-radius: 4px; }.source-links a:hover { border-color: #57dcd5; background: rgba(87,220,213,.1); }.source-links span { display: flex; flex-direction: column; }.source-links strong { color: #62ddd7; font-size: .75rem; }.source-links small { margin-top: 4px; color: #d5e1e6; font-size: .75rem; }
@media (max-width: 1100px) { .icdo-hero { grid-template-columns: 1fr; }.hero-stats { max-width: 660px; }.lookup-grid { grid-template-columns: 1fr; }.topography-panel { order: -1; }.selection-grid { grid-template-columns: 1fr 1fr; }.combined-cell { grid-column: 1 / -1; min-height: 98px; }.selection-cell:nth-child(2) { border-right: 0; }.source-panel { grid-template-columns: 1fr; } }
@media (max-width: 700px) { .icdo-hero { min-height: 0; padding: 36px 18px; gap: 26px; }.hero-copy h1 { font-size: 2.5rem; }.hero-stats { grid-template-columns: 1fr; }.hero-stats div { min-height: 78px; border-right: 0; border-bottom: 1px solid rgba(255,255,255,.16); }.icdo-workspace { width: calc(100% - 24px); padding-top: 12px; }.coding-strip,.morphology-panel,.topography-panel { padding: 14px; }.selection-grid,.search-row,.morphology-list,.detail-grid,.source-links { grid-template-columns: 1fr; }.selection-cell { border-right: 0; border-bottom: 1px solid #cadbe1; }.selection-cell:nth-child(2) { border-bottom: 1px solid #cadbe1; }.strip-heading,.panel-heading,.detail-title { align-items: flex-start; }.summary-actions { align-items: flex-end; flex-direction: column-reverse; }.clear-selection-button span { display: none; }.panel-heading > span { display: none; }.selected-profile .detail-title h2 { font-size: 1.1rem; }.table-head,.table-row { grid-template-columns: 88px 1fr; }.table-head span:last-child,.table-row span:last-child { grid-column: 1 / -1; border-top: 1px solid #d5e1e5; }.source-panel { padding: 18px; } }
.strip-heading p, .panel-heading p, .detail-title p { color: #0b6b69; }
small { font-size: .75rem; }
</style>
