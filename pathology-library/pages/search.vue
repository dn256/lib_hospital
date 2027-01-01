<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import { libraryModule, type LibraryModuleId } from '~/utils/libraryModules'
import { morphologyCodeForms, normalizePathologySearch, pathologySearchScore } from '~/utils/pathologySearch'
import { diagnosisParts } from '~/utils/diagnosisTitle'
import { icdoSearchTexts, translateIcdoTerm } from '~/utils/icdoVietnamese'
import { withOtherWords } from '~/utils/vietnameseWording'

definePageMeta({ layout: 'library', middleware: 'auth' })

type Source = Exclude<LibraryModuleId, 'images'>
type Result = { id: string; title: string; subtitle?: string; to: RouteLocationRaw }
type Candidate = Result & { fields: unknown; exactCode?: string }
type Group = { status: 'loading' | 'ready' | 'error'; results: Result[] }
type CodeEntry = { code: string; preferred: string; legacyCode?: string; terms: { term: string }[] }
type CodeCatalog = { morphology: CodeEntry[]; topography: CodeEntry[]; optionalTopography: CodeEntry[] }

const sources: Source[] = ['library', 'atlas', 'hmmd', 'who', 'icdo', 'documents']
const term = ref('')
const submitted = ref(false)
const groups = ref<Partial<Record<Source, Group>>>({})
const { search } = useCases()
const { diagnoses, loadAll } = useCatalogs()
const atlasData = useIntegratedAtlasData()
const { english, label } = useLibraryLanguage()
let requestId = 0
let codeCatalog: Promise<CodeCatalog> | undefined

const rank = (items: Candidate[], query: string): Result[] => {
  const code = query.toUpperCase().replace(/\s+/g, '')
  return items
    .map(item => ({ item, score: item.exactCode === code ? 1000 : pathologySearchScore(item.fields, query) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ item }) => item)
}

const caseResults = async (query: string): Promise<Result[]> => {
  const rows = await search({ keyword: query, status: ['published'], limit: 6 })
  if (!rows?.length) return []
  // The rows only carry ids; the names and codes come from the catalog.
  if (rows.some((row: any) => !diagnoses.value.some(diagnosis => diagnosis.id === row.diagnosis_id))) {
    await loadAll().catch(() => undefined)
  }
  return rows.filter((row: any) => row.version_id).map((row: any) => {
    const known = diagnoses.value.find(diagnosis => diagnosis.id === row.diagnosis_id)
    const { name, english: englishName, icdo } = diagnosisParts(row.diagnosis_name || row.diagnosis?.name || row.diagnoses?.name
      || known?.name
      || label('Ca bệnh đã công bố', 'Published case'), known?.icdo_code)
    return {
      id: row.version_id,
      title: name,
      subtitle: [englishName, icdo && `ICD-O ${icdo}`].filter(Boolean).join(', '),
      to: { path: `/cases/${encodeURIComponent(row.version_id)}` },
    }
  })
}

const atlasResults = async (query: string) => {
  await atlasData.load()
  return rank((atlasData.atlas.value?.cases || []).map((item: any) => ({
    id: item.id,
    title: english.value ? item.english || item.diagnosis : item.diagnosis,
    subtitle: english.value ? item.diagnosis : item.english,
    fields: [withOtherWords(item.diagnosis), item.english, item.markers, morphologyCodeForms(item.icdo?.code)],
    to: { path: '/atlas', query: { entry: item.id } },
  })), query)
}

const whoResults = async (query: string) => {
  await atlasData.load()
  const translated = (value: string) => atlasData.medicalVi.value?.translateDetailed?.(value)
  const volumes = new Map<string, { nameVi: string; nameEn: string; revision?: string }>(
    (atlasData.whoCatalog.value?.volumes || []).map((volume: any) => [volume.id, volume]),
  )
  return rank((atlasData.whoCatalog.value?.entries || []).filter((item: any) => item.entryType === 'diagnosis').map((item: any) => {
    const translation = translated(item.nameEn)
    const vi = translation?.text || item.nameEn
    const volume = volumes.get(item.volumeId)
    const volumeLabel = english.value ? volume?.nameEn : volume?.nameVi
    return {
      id: `${item.bookId}-${item.chapterId}`,
      title: item.nameEn,
      subtitle: [
        !english.value && vi !== item.nameEn ? vi : '',
        volumeLabel,
        volume?.revision === 'Beta' ? label('Chỉ mục bản beta', 'Beta index') : '',
      ].filter(Boolean).join(' · '),
      fields: [item.nameEn, withOtherWords(vi), withOtherWords(translation?.searchText || '')],
      to: { path: '/atlas', query: { view: 'who', q: item.nameEn, volume: item.volumeId } },
    }
  }), query)
}

const markerResults = async (query: string) => {
  const [{ IHC_MARKER_CATALOG }, { IHC_MARKER_VI }] = await Promise.all([
    import('~/utils/ihcMarkerCatalog'),
    import('~/utils/ihcMarkerTranslations'),
  ])
  return rank(IHC_MARKER_CATALOG.map(item => ({
    id: item.id,
    title: item.name,
    subtitle: item.fullNameEn,
    fields: [item.name, item.fullNameEn, IHC_MARKER_VI[item.name]],
    to: { path: '/hmmd', query: { marker: item.id } },
  })), query)
}

const codeResults = async (query: string) => {
  codeCatalog ??= $fetch<CodeCatalog>('/icdo-data/icdo4-catalog.json').catch(error => {
    codeCatalog = undefined
    throw error
  })
  const catalog = await codeCatalog
  const codeItems = (entries: CodeEntry[], kind: 'morphology' | 'topography' | 'optional') => entries.map(item => {
    const translated = translateIcdoTerm(item.preferred).text
    return {
      id: `${kind}-${item.code}`,
      title: `${item.code} · ${english.value ? item.preferred : translated || item.preferred}`,
      subtitle: translated ? (english.value ? translated : item.preferred) : undefined,
      fields: [item.code, item.legacyCode, item.preferred, icdoSearchTexts(item.preferred), item.terms.map(term => term.term)],
      exactCode: item.code,
      to: { path: '/icdo', query: { code: item.code, kind } },
    }
  })
  return rank([
    ...codeItems(catalog.morphology, 'morphology'),
    ...codeItems(catalog.topography, 'topography'),
    ...codeItems(catalog.optionalTopography, 'optional'),
  ], query)
}

const documentResults = async (query: string) => {
  const { LIBRARY_DOCUMENTS } = await import('~/utils/documentLibrary')
  return rank(LIBRARY_DOCUMENTS.map(item => ({
    id: item.id,
    title: item.title,
    subtitle: [item.source, item.year].filter(Boolean).join(', '),
    fields: [item.title, item.source, item.vi, item.en, item.year],
    to: { path: '/documents', query: { q: item.title } },
  })), query)
}

const find: Record<Source, (query: string) => Promise<Result[]>> = {
  library: caseResults,
  atlas: atlasResults,
  who: whoResults,
  hmmd: markerResults,
  icdo: codeResults,
  documents: documentResults,
}

const validTerm = computed(() => normalizePathologySearch(term.value).length >= 2)
const findAll = async () => {
  if (!validTerm.value) return
  const id = ++requestId
  const query = term.value.trim()
  submitted.value = true
  groups.value = {}
  await Promise.all(sources.map(async source => {
    groups.value[source] = { status: 'loading', results: [] }
    try {
      const results = await find[source](query)
      if (id === requestId) groups.value[source] = { status: 'ready', results }
    } catch {
      if (id === requestId) groups.value[source] = { status: 'error', results: [] }
    }
  }))
}

// The term lives in the address, so the header search, Back and reload all work.
const route = useRoute()
const router = useRouter()
const runSearch = async () => {
  if (!validTerm.value) return
  const q = term.value.trim()
  if (route.query.q === q) await findAll()
  else await router.push({ query: { ...route.query, q } })
}
watch(() => route.query.q, (q) => {
  if (route.path !== '/search') return
  term.value = typeof q === 'string' ? q : ''
  if (validTerm.value) {
    void findAll()
    return
  }
  requestId++
  submitted.value = false
  groups.value = {}
}, { immediate: true })

// Where "see all" leads: the same term, already filled in at the source.
const sourceLink = (source: Source): RouteLocationRaw => {
  const q = String(route.query.q ?? '').trim()
  if (source === 'hmmd' || source === 'icdo' || source === 'documents') return { path: libraryModule(source).path, query: { q } }
  return { path: source === 'library' ? '/library' : '/atlas', query: source === 'who' ? { view: 'who', q } : { q } }
}
</script>

<template>
  <div class="search-page">
    <PageHeader
      :title="label('Tìm trong', 'Search')"
      :highlight="label('mọi kho', 'all sources')"
      :description="label('Tìm bằng tên bệnh, dấu ấn hoặc mã ICD-O-4.', 'Search by diagnosis, marker or ICD-O-4 code.')"
    >
      <form class="search-form" role="search" @submit.prevent="runSearch">
        <v-text-field
          v-model="term"
          :aria-label="label('Từ khóa', 'Search term')"
          :placeholder="label('Ví dụ: GIST, PAX8, C50.9', 'For example: GIST, PAX8, C50.9')"
          prepend-inner-icon="mdi-magnify"
          maxlength="160"
          hide-details
          variant="solo"
          rounded="pill"
          class="hero-field"
        />
        <v-btn type="submit" color="accent" size="large" :disabled="!validTerm">{{ label('Tìm', 'Search') }}</v-btn>
      </form>
    </PageHeader>
    <div v-if="submitted" class="page-panel results" aria-live="polite">
      <section v-for="source in sources" :key="source" class="result-group">
        <h2><v-icon size="20">{{ libraryModule(source).icon }}</v-icon> {{ label(libraryModule(source).vi, libraryModule(source).en) }}</h2>
        <p v-if="groups[source]?.status === 'loading'">{{ label('Đang tìm…', 'Searching…') }}</p>
        <p v-else-if="groups[source]?.status === 'error'" role="status">{{ label('Kho này chưa tải được. Hãy thử lại.', 'This source is unavailable. Try again.') }}</p>
        <template v-else-if="groups[source]?.results.length">
          <ul>
            <li v-for="result in groups[source]?.results" :key="result.id">
              <NuxtLink :to="result.to">{{ result.title }}</NuxtLink>
              <span v-if="result.subtitle">{{ result.subtitle }}</span>
            </li>
          </ul>
          <NuxtLink :to="sourceLink(source)" class="module-link">{{ label('Xem thêm trong kho này', 'See more in this source') }}</NuxtLink>
        </template>
        <p v-else>{{ label('Không có kết quả.', 'No results.') }}</p>
      </section>
    </div>
    <p v-else class="page-panel search-hint">{{ label('Nhập ít nhất 2 ký tự rồi nhấn Tìm. Gõ không dấu vẫn tìm được.', 'Enter at least 2 characters. Accents are optional.') }}</p>
  </div>
</template>

<style scoped>
.search-form { max-width: 820px; margin-top: 18px; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 10px; }
.results { columns: 2; column-gap: 48px; }
.search-hint { color: var(--ink-muted); }
.result-group { margin-bottom: 32px; break-inside: avoid; }
.result-group h2 { margin: 0 0 6px; display: flex; align-items: center; gap: 9px; color: var(--ink); font-size: 1.3rem; }
.result-group h2 .v-icon { color: var(--teal); }
.result-group p { margin: 0; padding: 10px 0; color: var(--ink-muted); border-top: 1px solid var(--line); }
.result-group ul { margin: 0; padding: 0; list-style: none; }
.result-group li { padding: 10px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.result-group li a { color: var(--ink); font-weight: 600; line-height: 1.45; }
.result-group li a:hover, .module-link { color: #0b5f73; text-decoration: underline; text-underline-offset: 3px; }
.result-group li span { display: block; margin-top: 2px; color: var(--ink-muted); font-size: .875rem; line-height: 1.5; }
.module-link { display: inline-block; margin-top: 4px; font-size: .95rem; font-weight: 600; }
@media (max-width: 860px) { .results { columns: 1; } }
</style>
