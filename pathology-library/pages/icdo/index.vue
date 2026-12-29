<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { organTileStyle } from '~/utils/organTiles'
import { normalizePathologySearch, pathologyAliasExpansions, pathologySearchScore } from '~/utils/pathologySearch'
import { icdoSearchTexts, icdoSpellings, translateIcdoTerm } from '~/utils/icdoVietnamese'
import { COMMON_SITES, existingStems, isUsualSite, matchesCode, matchesTones, previousCodes, spokenText, withdrawnTargets, type IcdoMorphology } from '~/utils/icdoLookup'

definePageMeta({ layout: 'library', middleware: 'auth' })

type Morphology = IcdoMorphology & { notes: string[]; includes: string[]; excludes: string[] }
type Topography = {
  code: string
  preferred: string
  optional: boolean
  terms: { type: string; term: string }[]
  hierarchy: { code: string; term: string }[]
}
type Catalog = {
  meta: Record<string, any>
  behaviours: Record<string, { vi: string; en: string }>
  morphology: Morphology[]
  topography: Topography[]
  optionalTopography: Topography[]
  deletedMorphologyCodes: Record<string, string>[]
}

const { english, tr } = useLibraryLanguage()

const catalog = shallowRef<Catalog | null>(null)
const morphologyIndex = shallowRef<{ entry: Morphology; fields: string[]; spoken: string }[]>([])
const topographyIndex = shallowRef<{ entry: Topography; fields: string[]; names: string[]; spoken: string }[]>([])
const stems = shallowRef(new Set<string>())
const withdrawn = shallowRef(new Map<string, string>())
const loadError = ref('')

const site = ref<Topography | null>(null)
const diagnosis = ref<Morphology | null>(null)
const siteNote = ref('')
const siteQuery = ref('')
const showDetailedSites = ref(false)
const query = ref('')
const settledQuery = ref('')
const behaviour = ref('all')
const limit = ref(20)
const showBreakdown = ref(false)
const copied = ref('')
let queryTimer: number | undefined

// "NOS" stays, because it tells two official terms apart; the long gloss does not.
const shorten = (value: string) => value.replace(/, không định (?:loại|vị) khác \(NOS\)/, ' (NOS)')
const vietnamese = (value: string) => shorten(translateIcdoTerm(value).text)
const nameOf = (value: string) => english.value ? value : vietnamese(value) || value
const otherName = (value: string) => english.value ? vietnamese(value) : vietnamese(value) ? value : ''
const behaviourName = (value: string) => {
  const item = catalog.value?.behaviours[value]
  return (english.value ? item?.en : item?.vi) || ''
}

const headerStats = computed(() => catalog.value ? [
  { value: catalog.value.topography.length, label: tr('Mã vị trí') },
  { value: catalog.value.morphology.length, label: tr('Mã hình thái') },
] : [])

/* Step 1: site */
const siteTiles = computed(() => COMMON_SITES.map(item => ({ id: item.group, title: tr(item.name), ...organTileStyle(item.icon), count: item.group })))
const siteGroup = computed(() => site.value?.code.slice(0, 3) || '')
const commonSite = computed(() => COMMON_SITES.find(item => item.group === siteGroup.value))
const siteTitle = computed(() => commonSite.value ? tr(commonSite.value.name) : site.value ? nameOf(site.value.preferred) : '')
const groupSites = computed(() => catalog.value?.topography.filter(item => item.code.startsWith(`${siteGroup.value}.`)) || [])
const detailedSites = computed(() => catalog.value?.optionalTopography.filter(item => item.code.startsWith(`${siteGroup.value}.`)) || [])
const siteParts = computed(() => showDetailedSites.value
  ? [...groupSites.value, ...detailedSites.value].sort((a, b) => a.code.localeCompare(b.code))
  : groupSites.value)
const siteResults = computed(() => {
  const text = normalizePathologySearch(siteQuery.value)
  if (!text) return []
  const byCode = /^c\d/.test(text)
  const matches = topographyIndex.value
    .filter(({ entry }) => !entry.optional || showDetailedSites.value || byCode)
    .map(({ entry, fields, names, spoken }) => {
      const match = (list: string[]) => list.includes(text) ? 4
        : list.some(field => field.startsWith(text)) ? 3
          : list.some(field => ` ${field} `.includes(` ${text} `)) ? 2
            : text.split(' ').every(word => list.some(field => ` ${field}`.includes(` ${word}`))) ? 1 : 0
      const score = normalizePathologySearch(entry.code).startsWith(text) ? 100 : Math.max(match(names) * 10 + (match(names) ? 5 : 0), match(fields) * 10)
      return { entry, score, spoken }
    })
    .filter(item => item.score)
    .sort((a, b) => b.score - a.score || a.entry.code.localeCompare(b.entry.code))
  const exact = matches.filter(item => matchesTones(item.spoken, siteQuery.value))
  return (exact.length ? exact : matches).slice(0, 12).map(item => item.entry)
})
const chooseSite = (entry?: Topography | null) => {
  site.value = entry || null
  siteQuery.value = ''
  siteNote.value = ''
}
const siteByCode = (code: string) => catalog.value?.topography.find(item => item.code === code)
const chooseTile = async (group: string | number) => {
  chooseSite(siteByCode(COMMON_SITES.find(item => item.group === group)?.site || ''))
  await nextTick()
  document.getElementById('icdo-steps')?.scrollIntoView({ block: 'start' })
}

/* Step 2: diagnosis */
const behaviourChips = [
  { value: 'all', label: 'Tất cả' },
  { value: '0', label: 'Lành tính' },
  { value: '1', label: 'Giáp biên' },
  { value: '2', label: 'Tại chỗ' },
  { value: '3', label: 'Ác tính' },
  { value: '6', label: 'Di căn' },
]
const FEATURED = ['81400/3', '80700/3', '80900/3', '85000/3', '81700/3', '82603/3', '83101/3', '81200/3', '80410/3', '89360/3', '96800/3', '87200/3', '94402/3']

const commonCodes = computed(() => (commonSite.value?.diagnoses.map(item => typeof item === 'string' ? item : item[0])) || (site.value ? [] : FEATURED))
const allowed = (entry: Morphology) => behaviour.value === 'all' || entry.behaviour === behaviour.value
const rank = (entry: Morphology) => {
  if (commonCodes.value.includes(entry.code)) return 8
  return site.value && isUsualSite(entry, site.value.code) ? 4 : 0
}
const searchDiagnoses = (text: string) => {
  const matches = morphologyIndex.value
    .filter(({ entry }) => allowed(entry))
    .map(({ entry, fields, spoken }) => ({
      entry,
      spoken,
      score: matchesCode(entry, text, withdrawn.value) ? 1000 + (entry.extension === '0' ? 1 : 0) : pathologySearchScore(fields, text),
    }))
    .filter(item => item.score >= 0)
    .map(item => ({ ...item, score: item.score + rank(item.entry) }))
    .sort((a, b) => b.score - a.score)
  const byCode = matches.filter(item => item.score >= 1000)
  return byCode.length ? byCode : matches
}

// People type "ung thư dạ dày". Diagnosis names rarely carry a site, so take it out and offer it as step 1.
const siteInQuery = (text: string) => {
  const spoken = spokenText(text)
  const plain = ` ${normalizePathologySearch(text)} `
  for (const item of [...COMMON_SITES].sort((a, b) => b.name.length - a.name.length)) {
    const name = spokenText(item.name)
    const plainName = ` ${normalizePathologySearch(item.name)} `
    if (spoken.includes(name)) return { item, name, rest: spoken.replace(name, ' ').trim() }
    if (plainName.trim().includes(' ') && plain.includes(plainName)) return { item, name, rest: plain.replace(plainName, ' ').trim() }
  }
  return null
}

const search = computed(() => {
  const text = settledQuery.value.trim()
  if (!text) {
    const common = commonCodes.value.map(code => catalog.value?.morphology.find(item => item.code === code)).filter(item => item && allowed(item)) as Morphology[]
    const more = morphologyIndex.value.map(item => item.entry)
      .filter(item => !common.includes(item) && allowed(item) && (site.value ? isUsualSite(item, site.value.code) : behaviour.value !== 'all'))
    return { entries: [...common, ...more], found: null }
  }
  const all = searchDiagnoses(text)
  const exact = all.filter(item => matchesTones(item.spoken, text))
  const found = siteInQuery(text)
  // Without a site to go by, a misplaced tone mark should still find something.
  if (!found) return { entries: (exact.length ? exact : all).map(item => item.entry), found: null }

  const named = exact.filter(item => item.spoken.includes(found.name)).map(item => item.entry)
  const common = found.item.diagnoses.map(item => typeof item === 'string' ? item : item[0])
  const rest = found.rest ? searchDiagnoses(found.rest).filter(item => matchesTones(item.spoken, found.rest)).map(item => item.entry) : morphologyIndex.value.map(item => item.entry).filter(allowed)
  const near = rest.filter(item => !named.includes(item) && (common.includes(item.code) || isUsualSite(item, found.item.site)))
    .sort((a, b) => Number(common.includes(b.code)) - Number(common.includes(a.code)))
  return { entries: [...named, ...near], found: found.item.group === siteGroup.value ? null : found.item }
})
const visibleDiagnoses = computed(() => search.value.entries.slice(0, limit.value))
const aliases = computed(() => pathologyAliasExpansions(settledQuery.value))
const listTitle = computed(() => {
  if (settledQuery.value.trim()) return `${search.value.entries.length.toLocaleString('vi-VN')} ${tr('kết quả')}`
  return site.value ? `${tr('Hay gặp ở')} ${siteTitle.value}` : tr('Chẩn đoán hay gặp')
})

const chooseDiagnosis = (entry: Morphology) => {
  if (diagnosis.value?.code === entry.code) {
    diagnosis.value = null
    return
  }
  diagnosis.value = entry
  siteNote.value = ''
  // A few diagnoses listed under an organ are coded at a more exact site.
  const listed = commonSite.value
  const exact = listed?.diagnoses.find(item => Array.isArray(item) && item[0] === entry.code)?.[1]
  const target = exact && site.value?.code === listed?.site ? siteByCode(exact) : null
  if (target) {
    site.value = target
    siteNote.value = `${tr('Vị trí đã đổi sang')} ${target.code} ${nameOf(target.preferred)}, ${tr('nơi u này thường được mã hóa.')}`
  }
}
const useFoundSite = () => {
  const found = search.value.found
  if (!found) return
  chooseSite(siteByCode(found.site))
  query.value = siteInQuery(query.value)?.rest || ''
}

const previousFor = (entry: Morphology) => previousCodes(entry, stems.value)
const previousText = (entry: Morphology) => {
  const previous = previousFor(entry)
  if (previous.kind === 'none') return ''
  return `${previous.kind === 'near' ? tr('Gần với mã cũ') : tr('Mã cũ')} ${previous.codes.join(', ')}`
}

/* Result */
const newCode = computed(() => [site.value?.code, diagnosis.value?.code].filter(Boolean).join(' '))
const previous = computed(() => diagnosis.value ? previousFor(diagnosis.value) : null)
// ICD-O-3.2 has no optional site digits.
const oldCode = computed(() => previous.value?.codes.length
  ? [site.value?.code.slice(0, 5), previous.value.codes[0]].filter(Boolean).join(' ')
  : '')
const copy = async (text: string) => {
  await navigator.clipboard.writeText(text)
  copied.value = text
  window.setTimeout(() => { if (copied.value === text) copied.value = '' }, 1600)
}
const clearAll = () => {
  chooseSite(null)
  diagnosis.value = null
  query.value = ''
  behaviour.value = 'all'
}

watch(query, (value) => {
  if (queryTimer) window.clearTimeout(queryTimer)
  if (!value.trim()) settledQuery.value = ''
  else queryTimer = window.setTimeout(() => { settledQuery.value = value }, 160)
})
watch([settledQuery, behaviour, siteGroup], () => { limit.value = 20 })
watch(siteGroup, () => { showDetailedSites.value = !!site.value?.optional })
onUnmounted(() => { if (queryTimer) window.clearTimeout(queryTimer) })

const route = useRoute()
watch(() => route.query.q, (q) => { if (typeof q === 'string') query.value = q }, { immediate: true })
watch(() => [catalog.value, route.query.code, route.query.kind] as const, ([data, code, kind]) => {
  if (!data || typeof code !== 'string') return
  if (kind === 'topography' || kind === 'optional') {
    chooseSite((kind === 'optional' ? data.optionalTopography : data.topography).find(item => item.code === code))
    return
  }
  // Cases carry the older four-digit codes; the search matches those too.
  query.value = code
  diagnosis.value = data.morphology.find(item => item.code === code) || null
}, { immediate: true })

onMounted(async () => {
  try {
    const response = await fetch('/icdo-data/icdo4-catalog.json')
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json() as Catalog
    const texts = (term: string) => [term, ...icdoSearchTexts(term)]
    morphologyIndex.value = data.morphology.map(entry => ({ entry, spoken: spokenText(entry.terms.flatMap(item => icdoSpellings(item.term)).join(' | ')), fields: [entry.code, ...entry.terms.flatMap(item => texts(item.term))].filter(Boolean) }))
    topographyIndex.value = [...data.topography, ...data.optionalTopography].map(entry => ({
      entry,
      fields: entry.terms.flatMap(item => texts(item.term)).map(normalizePathologySearch).filter(Boolean),
      spoken: spokenText(entry.terms.flatMap(item => icdoSpellings(item.term)).join(' | ')),
      names: [entry.preferred.replace(/, NOS$/, ''), vietnamese(entry.preferred).replace(' (NOS)', '')].map(normalizePathologySearch).filter(Boolean),
    }))
    stems.value = existingStems(data.morphology)
    withdrawn.value = withdrawnTargets(data.deletedMorphologyCodes)
    catalog.value = data
  } catch (error: any) {
    loadError.value = `${tr('Không tải được danh mục ICD-O-4. Tải lại trang để thử lần nữa.')} (${error?.message || ''})`
  }
})
</script>

<template>
  <div class="icdo-page">
    <PageHeader
      :title="tr('Tra mã')"
      highlight="ICD-O-4"
      :stats="headerStats"
      :description="tr('Mã ICD-O gồm hai phần: u bắt đầu ở đâu và là loại u gì. Chọn từng phần, web ghép thành mã.')"
    />

    <section class="organ-picker">
      <h2>{{ tr('1. U bắt đầu ở đâu?') }}</h2>
      <OrganTiles :items="siteTiles" :active="siteGroup" :label="tr('Vị trí hay dùng')" compact @select="chooseTile" />
    </section>

    <main id="icdo-steps" class="page-panel icdo-steps">
      <div v-if="loadError" class="state-panel error"><v-icon>mdi-alert-circle-outline</v-icon><span>{{ loadError }}</span></div>
      <div v-else-if="!catalog" class="state-panel"><v-progress-circular indeterminate color="primary" /><span>{{ tr('Đang tải danh mục ICD-O-4...') }}</span></div>

      <div v-else class="lookup">
        <div class="steps">
          <section class="site-step">
            <div v-if="site" class="step-heading">
              <h2>{{ siteTitle }}: {{ tr('phần nào?') }}</h2>
              <button class="link-button" @click="chooseSite(null)">{{ tr('Bỏ chọn vị trí') }}</button>
            </div>
            <div v-if="site" class="part-list" role="group" :aria-label="tr('Phần của cơ quan')">
              <button v-for="part in siteParts" :key="`${part.optional}-${part.code}`" :class="{ active: site.code === part.code && site.optional === part.optional }" :aria-pressed="site.code === part.code && site.optional === part.optional" @click="chooseSite(part)">
                <b>{{ part.code }}</b> {{ nameOf(part.preferred) }}
              </button>
            </div>
            <label v-if="site && detailedSites.length" class="detail-toggle"><input v-model="showDetailedSites" type="checkbox"> {{ tr('Hiện thêm mã vị trí chi tiết, không bắt buộc') }}</label>

            <label class="search-box site-search">
              <v-icon size="20">mdi-map-marker-outline</v-icon>
              <input v-model="siteQuery" type="search" :placeholder="site ? tr('Đổi sang vị trí khác: gõ tên hoặc mã') : tr('Không có ở trên? Gõ tên vị trí: thực quản, tuyến nước bọt, C15')">
            </label>
            <div v-if="siteQuery.trim()" class="site-results">
              <button v-for="entry in siteResults" :key="`${entry.optional}-${entry.code}`" @click="chooseSite(entry)">
                <b>{{ entry.code }}</b><span>{{ nameOf(entry.preferred) }}<small v-if="otherName(entry.preferred)">{{ otherName(entry.preferred) }}</small></span>
              </button>
              <p v-if="!siteResults.length">{{ tr('Không có vị trí này. Thử tên ngắn hơn hoặc tên tiếng Anh.') }}</p>
            </div>
            <p v-if="siteGroup === 'C77'" class="tip"><v-icon size="18">mdi-information-outline</v-icon>{{ tr('Chỉ chọn hạch khi u bắt đầu từ hạch, như u lympho. Ung thư di căn hạch thì chọn cơ quan nơi u bắt đầu.') }}</p>
          </section>

          <section class="diagnosis-step">
            <h2>{{ tr('2. Chẩn đoán là gì?') }}</h2>
            <label class="search-box main-search">
              <v-icon size="22">mdi-magnify</v-icon>
              <input v-model="query" type="search" :placeholder="tr('Gõ tên, viết tắt hoặc mã: ung thư biểu mô tuyến, GIST, 8140/3')">
            </label>
            <div class="behaviours" role="group" :aria-label="tr('Lọc theo tính chất u')">
              <button v-for="item in behaviourChips" :key="item.value" :class="{ active: behaviour === item.value }" :aria-pressed="behaviour === item.value" @click="behaviour = item.value">{{ tr(item.label) }}<small v-if="item.value !== 'all'">/{{ item.value }}</small></button>
            </div>
            <p v-if="aliases.length" class="hint">{{ tr('Viết tắt được hiểu là:') }} {{ aliases.slice(0, 2).join(', ') }}</p>
            <p v-if="search.found" class="tip">
              <v-icon size="18">mdi-map-marker-outline</v-icon>
              <span>{{ tr('Bạn vừa gõ vị trí') }} {{ tr(search.found.name) }}. <button class="link-button" @click="useFoundSite">{{ tr('Chọn vị trí') }} {{ search.found.site }}</button></span>
            </p>

            <h3 class="list-title">{{ listTitle }}</h3>
            <div v-if="visibleDiagnoses.length" class="diagnosis-list">
              <article v-for="entry in visibleDiagnoses" :key="entry.code" :class="{ selected: diagnosis?.code === entry.code }">
                <button class="diagnosis-row" :aria-pressed="diagnosis?.code === entry.code" @click="chooseDiagnosis(entry)">
                  <span class="diagnosis-name">
                    <strong>{{ nameOf(entry.preferred) }}</strong>
                    <span v-if="otherName(entry.preferred)">{{ otherName(entry.preferred) }}</span>
                  </span>
                  <span class="diagnosis-code"><b>{{ entry.code }}</b><small>{{ previousText(entry) }}</small></span>
                  <span :class="`behaviour behaviour-${entry.behaviour}`">{{ behaviourName(entry.behaviour) }}</span>
                </button>
                <details v-if="diagnosis?.code === entry.code && (entry.terms.length > 1 || entry.notes.length || entry.excludes.length || entry.includes.length)" class="source-terms">
                  <summary>{{ tr('Tên gọi khác và ghi chú trong bảng gốc') }}</summary>
                  <ul><li v-for="term in entry.terms.slice(1, 25)" :key="term.term">{{ term.term }}<template v-if="vietnamese(term.term)"> ({{ vietnamese(term.term) }})</template></li></ul>
                  <p v-for="text in [...entry.includes, ...entry.excludes, ...entry.notes]" :key="text">{{ text }}</p>
                </details>
              </article>
            </div>
            <div v-else class="empty-results">
              <strong>{{ tr('Chưa có mã phù hợp') }}</strong>
              <span>{{ behaviour === 'all' ? tr('Thử tên ngắn hơn, tên tiếng Anh hoặc 4 số đầu của mã.') : tr('Thử bỏ lọc tính chất u, hoặc gõ tên ngắn hơn.') }}</span>
            </div>
            <button v-if="visibleDiagnoses.length < search.entries.length" class="load-more" @click="limit += 40">{{ tr('Xem thêm') }} ({{ (search.entries.length - visibleDiagnoses.length).toLocaleString('vi-VN') }})</button>
            <p class="hint">{{ tr('NOS: tên chung, khi báo cáo không ghi rõ týp. Tên chưa có tiếng Việt được giữ nguyên tiếng Anh theo bảng gốc.') }}</p>
          </section>
        </div>

        <aside class="result" :class="{ idle: !newCode, open: showBreakdown }" :aria-label="tr('Mã ghép được')">
          <div class="result-heading">
            <h2>{{ tr('Mã ghép được') }}</h2>
            <button v-if="newCode" class="link-button" @click="clearAll">{{ tr('Làm lại') }}</button>
          </div>
          <div class="result-code" aria-live="polite">
            <span :class="{ missing: !site }">{{ site?.code || tr('Vị trí?') }}</span>
            <span :class="{ missing: !diagnosis }">{{ diagnosis?.code || tr('Chẩn đoán?') }}</span>
          </div>
          <button class="copy-button" :disabled="!site || !diagnosis" @click="copy(newCode)"><v-icon size="19">{{ copied === newCode && newCode ? 'mdi-check' : 'mdi-content-copy' }}</v-icon>{{ copied === newCode && newCode ? tr('Đã sao chép') : tr('Sao chép mã') }}</button>
          <button v-if="newCode" class="link-button breakdown-toggle" :aria-expanded="showBreakdown" @click="showBreakdown = !showBreakdown">{{ showBreakdown ? tr('Thu gọn') : tr('Xem nghĩa và mã cũ') }}</button>

          <div class="result-more">
            <p v-if="siteNote" class="tip"><v-icon size="18">mdi-information-outline</v-icon>{{ siteNote }}</p>
            <dl>
              <div><dt>{{ site?.code || 'C__._' }}</dt><dd><small>{{ tr('U bắt đầu ở đâu') }}</small>{{ site ? nameOf(site.preferred) : tr('Chọn ở bước 1') }}</dd></div>
              <div><dt>{{ diagnosis ? diagnosis.code.slice(0, 5) : '_____' }}</dt><dd><small>{{ tr('Loại u') }}</small>{{ diagnosis ? nameOf(diagnosis.preferred) : tr('Chọn ở bước 2') }}</dd></div>
              <div><dt>/{{ diagnosis?.behaviour || '_' }}</dt><dd><small>{{ tr('Tính chất u') }}</small>{{ diagnosis ? behaviourName(diagnosis.behaviour) : tr('Có sẵn khi chọn chẩn đoán') }}</dd></div>
            </dl>
            <p v-if="diagnosis?.behaviour === '6'" class="tip"><v-icon size="18">mdi-information-outline</v-icon>{{ tr('Mã /6 là u di căn tới vị trí đang chọn. Khi biết nơi u bắt đầu, chọn cơ quan đó và dùng mã /3.') }}</p>

            <div v-if="diagnosis && previous" class="old-code">
              <small>{{ tr('Mã theo bản cũ ICD-O-3.2') }}</small>
              <template v-if="oldCode">
                <div><b>{{ oldCode }}</b><button :title="tr('Sao chép mã cũ')" :aria-label="tr('Sao chép mã cũ')" @click="copy(oldCode)"><v-icon size="18">{{ copied === oldCode ? 'mdi-check' : 'mdi-content-copy' }}</v-icon></button></div>
                <p v-if="previous.kind === 'near'">{{ tr('Tên này mới có từ ICD-O-4. Đây là mã cũ gần nhất, cần đối chiếu trước khi dùng.') }}<template v-if="previous.codes.length > 1"> {{ tr('Mã cũ khác:') }} {{ previous.codes.slice(1).join(', ') }}.</template></p>
              </template>
              <p v-else>{{ tr('Bản cũ không có mã tương ứng.') }}</p>
            </div>
          </div>
        </aside>
      </div>

      <footer v-if="catalog" class="source">
        <p>{{ tr('Mã và tên tiếng Anh lấy từ bảng ICD-O-4 của IARC/WHO, bản phát hành 20/7/2026. Tên tiếng Việt chỉ giúp tra cứu. Đối chiếu quy tắc đăng ký ung thư của đơn vị trước khi dùng.') }}</p>
        <a :href="catalog.meta.sourceUrl" target="_blank" rel="noopener">{{ tr('Nguồn ICD-O-4') }} <v-icon size="16">mdi-open-in-new</v-icon></a>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.icdo-page { min-height: 100%; color: var(--ink); }
button { font: inherit; cursor: pointer; }
h2 { margin: 0; font-size: 1.35rem; line-height: 1.3; }
.organ-picker { width: min(var(--page-width), 100%); margin: 0 auto; padding: 0 var(--page-gutter) 28px; }
.organ-picker h2 { margin-bottom: 14px; color: #fff; }
.icdo-steps { scroll-margin-top: 84px; }
.state-panel { min-height: 300px; display: grid; place-items: center; align-content: center; gap: 15px; }.state-panel.error { color: #a7343f; }

.lookup { display: grid; grid-template-columns: minmax(0, 1fr) 340px; align-items: start; gap: 36px; }
.steps { min-width: 0; display: grid; gap: 32px; }
.step-heading, .result-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px 16px; }
.link-button { padding: 0; color: #0b5f73; background: none; border: 0; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }

.part-list { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 8px; }
.part-list button, .behaviours button { min-height: 40px; padding: 7px 13px; color: var(--ink); background: #fff; border: 1px solid #b5c8d0; border-radius: 6px; font-size: .95rem; line-height: 1.35; text-align: left; }
.part-list b { margin-right: 4px; color: #0b5f73; }
.part-list button:hover, .behaviours button:hover { border-color: #0b5f73; }
.part-list button.active, .behaviours button.active { color: #fff; background: #17455c; border-color: #17455c; }.part-list .active b { color: #fff; }
.detail-toggle { margin-top: 12px; display: inline-flex; align-items: center; gap: 8px; font-size: .95rem; cursor: pointer; }.detail-toggle input { accent-color: #17455c; }

.search-box { min-height: 48px; padding: 0 14px; display: flex; align-items: center; gap: 10px; background: #fff; border: 1px solid #8da4af; border-radius: 8px; }
.search-box:focus-within { border-color: #0b5f73; box-shadow: 0 0 0 2px rgba(11, 95, 115, .25); }
.search-box input { min-width: 0; flex: 1; align-self: stretch; color: var(--ink); background: transparent; border: 0; outline: 0; font: 400 1rem var(--font-body); text-overflow: ellipsis; }
.search-box input::placeholder { color: #5a6d77; opacity: 1; }
.site-step .step-heading ~ .site-search { margin-top: 14px; }
.main-search { min-height: 54px; margin-top: 12px; }
.site-results { margin-top: 6px; background: #fff; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.site-results button { width: 100%; padding: 10px 14px; display: grid; grid-template-columns: 62px minmax(0, 1fr); gap: 10px; color: inherit; background: none; border: 0; text-align: left; }
.site-results button + button { border-top: 1px solid var(--line); }.site-results button:hover { background: #f1f6f8; }
.site-results b { color: #0b5f73; }.site-results small { display: block; color: var(--ink-muted); font-size: .9rem; }.site-results p { margin: 0; padding: 14px; }

.behaviours { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px; }
.behaviours small { margin-left: 5px; color: var(--ink-muted); font-size: .85rem; }.behaviours .active small { color: #d7e5ea; }
.hint { max-width: 80ch; margin: 12px 0 0; color: var(--ink-muted); font-size: .9rem; line-height: 1.5; }
.tip { margin: 12px 0 0; padding: 10px 13px; display: flex; align-items: flex-start; gap: 8px; color: #4a4420; background: #fff6df; border-radius: 6px; font-size: .95rem; line-height: 1.5; }.tip .v-icon { margin-top: 2px; }

.list-title { margin: 20px 0 8px; font: 600 1rem/1.4 var(--font-body); }
.diagnosis-list { background: #fff; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
.diagnosis-list article + article { border-top: 1px solid var(--line); }
.diagnosis-list article.selected { background: #dff1ee; }
.diagnosis-row { width: 100%; padding: 13px 16px; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 18px; color: inherit; background: none; border: 0; text-align: left; }
article:not(.selected) .diagnosis-row:hover { background: #f1f6f8; }
.diagnosis-row:focus-visible, .site-results button:focus-visible { outline: 2px solid #0b5f73; outline-offset: -2px; }
.diagnosis-name { min-width: 0; display: flex; flex-direction: column; line-height: 1.45; }.diagnosis-name strong { font-size: 1.05rem; font-weight: 600; }.diagnosis-name span { color: #3b5a69; font-size: .95rem; }
.diagnosis-code { display: flex; flex-direction: column; align-items: flex-end; text-align: right; }.diagnosis-code b { color: #0b5f73; font-size: 1.1rem; font-variant-numeric: tabular-nums; }.diagnosis-code small { color: var(--ink-muted); font-size: .85rem; }
.behaviour { grid-column: 1 / -1; justify-self: start; padding: 2px 9px; color: #355566; background: #e4edf1; border-radius: 4px; font-size: .875rem; font-weight: 600; }.behaviour-3, .behaviour-6, .behaviour-9 { color: #8f2231; background: #fbe6e9; }.behaviour-0 { color: #116544; background: #dcf2e6; }.behaviour-2 { color: #6b4a00; background: #fdf0c8; }
.source-terms { padding: 0 16px 14px; font-size: .95rem; line-height: 1.55; }.source-terms summary { color: #0b5f73; font-weight: 600; cursor: pointer; }.source-terms ul { margin: 8px 0 0; padding-left: 20px; }.source-terms p { margin: 8px 0 0; }
.empty-results { padding: 34px 20px; display: grid; justify-items: center; gap: 6px; background: #fff; border: 1px solid var(--line); border-radius: 8px; text-align: center; }.empty-results span { color: var(--ink-muted); }
.load-more { width: 100%; min-height: 44px; margin-top: 12px; color: #0b5f73; background: #fff; border: 1px solid #a9c3cd; border-radius: 6px; font-weight: 600; }

.result { position: sticky; top: 92px; padding: 20px 22px 22px; background: #fff; border: 1px solid #b5c8d0; border-radius: 10px; }
.result-code { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 2px 14px; font: 700 1.9rem/1.25 var(--font-heading); color: #0b5f73; }
.result-code .missing { color: #5a6d77; font: 500 1.1rem/2.3rem var(--font-body); }
.copy-button { width: 100%; min-height: 46px; margin-top: 12px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; color: #fff; background: #17455c; border: 0; border-radius: 7px; font-weight: 600; }.copy-button:hover:not(:disabled) { background: #0f3447; }.copy-button:disabled { color: #4d626d; background: #e4ebee; cursor: not-allowed; }
.breakdown-toggle { display: none; }
.result dl { margin: 16px 0 0; }
.result dl div { padding: 10px 0; display: grid; grid-template-columns: 74px minmax(0, 1fr); gap: 10px; border-top: 1px solid var(--line); }
.result dt { color: #0b5f73; font-weight: 700; font-variant-numeric: tabular-nums; }.result dd { margin: 0; line-height: 1.45; }.result dd small, .old-code small { display: block; color: var(--ink-muted); font-size: .875rem; }
.old-code { padding-top: 12px; border-top: 1px solid var(--line); }.old-code div { display: flex; align-items: center; gap: 10px; }.old-code b { font-size: 1.1rem; }.old-code button { width: 36px; height: 36px; display: grid; place-items: center; color: #0b5f73; background: none; border: 1px solid #c3d3da; border-radius: 6px; }.old-code p { margin: 6px 0 0; font-size: .95rem; line-height: 1.5; }

.source { margin-top: 36px; padding-top: 18px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 32px; border-top: 1px solid var(--line); font-size: .95rem; line-height: 1.55; }.source p { max-width: 80ch; margin: 0; color: var(--ink-muted); }.source a { color: #0b5f73; font-weight: 600; }

/* One column: the code follows along at the bottom of the screen. */
@media (max-width: 1000px) {
  .lookup { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .result { top: auto; bottom: 10px; z-index: 5; max-height: 76vh; padding: 12px 16px; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 4px 14px; overflow: auto; box-shadow: 0 6px 28px rgba(12, 40, 56, .28); }
  .result.idle, .result-heading h2 { display: none; }
  .result-heading { grid-column: 2; grid-row: 2; justify-content: flex-end; }
  .result-code { margin: 0; font-size: 1.3rem; gap: 0 10px; }.result-code .missing { font-size: 1rem; line-height: 1.8rem; }
  .copy-button { width: auto; min-height: 42px; margin: 0; padding: 0 16px; }
  .breakdown-toggle { display: inline; justify-self: start; }
  .result-more { display: none; grid-column: 1 / -1; }.result.open .result-more { display: block; }
}
@media (max-width: 600px) {
  .diagnosis-row { padding: 12px 13px; gap: 6px 10px; }.diagnosis-code small { max-width: 92px; }
  .part-list button { font-size: .925rem; }
}
</style>
