<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { DOCUMENT_ACCESS, DOCUMENT_TOPICS, DOCUMENT_TYPES, LIBRARY_DOCUMENTS, topicOfChapter, type DocumentTopic, type DocumentType } from '~/utils/documentLibrary'
import { organTileStyle } from '~/utils/organTiles'
import { pathologySearchScore } from '~/utils/pathologySearch'

definePageMeta({ layout: 'library', middleware: 'auth' })

type View = 'documents' | 'articles'
type Article = { url: string; title: string; label: string; topics: DocumentTopic[]; entries: { id: string; vi: string; en: string; compared: boolean }[] }

const PAGE_SIZE = 40
const route = useRoute()
const { english, label } = useLibraryLanguage()
const atlasData = useIntegratedAtlasData()

const view = ref<View>(route.query.view === 'articles' ? 'articles' : 'documents')
const term = ref('')
const topic = ref<'all' | DocumentTopic>('all')
const type = ref<'all' | DocumentType>('all')
const freeOnly = ref(false)
const limit = ref(PAGE_SIZE)
const expanded = ref<string[]>([])

watch(() => route.query.q, (q) => { if (typeof q === 'string') term.value = q }, { immediate: true })
watch(() => route.query.view, (value) => { if (route.path === '/documents') view.value = value === 'articles' ? 'articles' : 'documents' })
watch([view, term, topic], () => { limit.value = PAGE_SIZE })

/** Every source of the Atlas entries, once each, with the entries that cite it. */
const articles = computed<Article[]>(() => {
  const byUrl = new Map<string, Article>()
  for (const item of atlasData.atlas.value?.cases || []) {
    for (const compared of [true, false]) {
      for (const source of item.sources?.[compared ? 'checked' : 'reading'] || []) {
        let article = byUrl.get(source.url)
        if (!article) {
          article = { url: source.url, title: source.title, label: source.label, topics: [], entries: [] }
          byUrl.set(source.url, article)
        }
        const itemTopic = topicOfChapter(item.chapter)
        if (!article.topics.includes(itemTopic)) article.topics.push(itemTopic)
        article.entries.push({ id: item.id, vi: item.diagnosis, en: item.english || item.diagnosis, compared })
      }
    }
  }
  return [...byUrl.values()].sort((a, b) => b.entries.length - a.entries.length || a.title.localeCompare(b.title, 'en'))
})
const loadArticles = () => atlasData.loadCases().catch(() => undefined)
watch(view, (value) => { if (value === 'articles' && import.meta.client) void loadArticles() }, { immediate: true })

const ranked = <T>(items: T[], fields: (item: T) => unknown) => {
  const query = term.value.trim()
  if (!query) return items
  return items
    .map(item => ({ item, score: pathologySearchScore(fields(item) as any, query) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item)
}
const inTopic = (topics: DocumentTopic[]) => topic.value === 'all' || topics.includes(topic.value)

const foundDocuments = computed(() => ranked(LIBRARY_DOCUMENTS, item => [item.title, item.source, item.vi, item.en, item.year]))
const shownDocuments = computed(() => foundDocuments.value.filter(item => inTopic(item.topics)
  && (type.value === 'all' || item.type === type.value)
  && (!freeOnly.value || item.access === 'open')))
const documentGroups = computed(() => DOCUMENT_TYPES
  .map(group => ({ ...group, items: shownDocuments.value.filter(item => item.type === group.id) }))
  .filter(group => group.items.length))

const foundArticles = computed(() => ranked(articles.value, item => [item.title, item.label, item.entries.map(entry => [entry.vi, entry.en])]))
const shownArticles = computed(() => foundArticles.value.filter(item => inTopic(item.topics)))

// The number on each tile follows the search, so an empty topic shows 0 before it is opened.
const tiles = computed(() => {
  const items = view.value === 'articles' ? foundArticles.value : foundDocuments.value
  return [{ id: 'all', vi: 'Tất cả', en: 'All' }, ...DOCUMENT_TOPICS].map(item => ({
    id: item.id,
    title: label(item.vi, item.en),
    ...organTileStyle(item.id),
    count: view.value === 'articles' && !atlasData.loaded.value
      ? null
      : item.id === 'all' ? items.length : items.filter(entry => entry.topics.includes(item.id as DocumentTopic)).length,
  }))
})

const stats = computed(() => [
  { value: LIBRARY_DOCUMENTS.length, label: label('tài liệu', 'documents') },
  { value: LIBRARY_DOCUMENTS.filter(item => item.access === 'open').length, label: label('đọc miễn phí', 'free to read') },
])
const resetFilters = () => {
  term.value = ''
  topic.value = 'all'
  type.value = 'all'
  freeOnly.value = false
}
const shownEntries = (article: Article) => expanded.value.includes(article.url) ? article.entries : article.entries.slice(0, 4)
</script>

<template>
  <div class="documents-page">
    <PageHeader
      :title="label('Kho', 'Document')"
      :highlight="label('tài liệu', 'library')"
      :description="label('Phân loại WHO, hướng dẫn báo cáo, hệ tế bào học, slide số và các bài báo mà Atlas đã trích.', 'WHO classifications, reporting guidelines, cytology systems, digital slides and the articles cited in the Atlas.')"
      :stats="stats"
    >
      <v-text-field
        v-model="term"
        class="hero-field"
        prepend-inner-icon="mdi-magnify"
        variant="solo"
        rounded="pill"
        hide-details
        clearable
        maxlength="160"
        :aria-label="label('Tìm tài liệu', 'Search documents')"
        :placeholder="label('Ví dụ: Gleason, Bethesda, HER2', 'For example: Gleason, Bethesda, HER2')"
        @click:clear="term = ''"
      />
      <template #tabs>
        <v-tabs v-model="view" class="view-tabs" color="accent" :aria-label="label('Các phần của Kho tài liệu', 'Document library sections')">
          <v-tab value="documents">{{ label('Tài liệu chọn lọc', 'Selected documents') }}</v-tab>
          <v-tab value="articles">{{ label('Nguồn của Atlas', 'Atlas sources') }}</v-tab>
        </v-tabs>
      </template>
    </PageHeader>

    <div class="topic-picker">
      <OrganTiles :items="tiles" :active="topic" :label="label('Chọn cơ quan', 'Choose an organ')" compact @select="topic = $event as typeof topic" />
    </div>

    <section v-if="view === 'documents'" class="page-panel">
      <div class="type-filter" role="group" :aria-label="label('Loại tài liệu', 'Document type')">
        <button type="button" :class="{ active: type === 'all' }" :aria-pressed="type === 'all'" @click="type = 'all'">{{ label('Mọi loại', 'All types') }}</button>
        <button v-for="item in DOCUMENT_TYPES" :key="item.id" type="button" :class="{ active: type === item.id }" :aria-pressed="type === item.id" @click="type = item.id">{{ label(item.vi, item.en) }}</button>
        <label class="free-only"><input v-model="freeOnly" type="checkbox"> {{ label('Chỉ tài liệu đọc miễn phí', 'Free to read only') }}</label>
      </div>
      <p class="result-line" aria-live="polite">{{ label(`${shownDocuments.length} tài liệu`, `${shownDocuments.length} documents`) }}</p>

      <section v-for="group in documentGroups" :key="group.id" class="document-group">
        <h2>{{ label(group.vi, group.en) }}</h2>
        <ul>
          <li v-for="item in group.items" :key="item.id">
            <div>
              <a :href="item.url" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
              <p>{{ label(item.vi, item.en) }}</p>
              <span class="origin">{{ item.source }}<template v-if="item.year">, {{ item.year }}</template></span>
            </div>
            <span class="access" :class="item.access">{{ label(DOCUMENT_ACCESS[item.access].vi, DOCUMENT_ACCESS[item.access].en) }}</span>
          </li>
        </ul>
      </section>

      <div v-if="!shownDocuments.length" class="empty">
        <p>{{ label('Không có tài liệu nào khớp các lựa chọn này.', 'No document matches these choices.') }}</p>
        <v-btn variant="outlined" color="primary" @click="resetFilters">{{ label('Bỏ hết bộ lọc', 'Clear all filters') }}</v-btn>
      </div>
      <p class="page-note">{{ label('Các liên kết mở trang của nơi phát hành. Web không lưu bản sao tài liệu. Hãy kiểm tra bản mới nhất trước khi áp dụng vào báo cáo.', 'Links open the publisher’s own page. No copies are kept here. Check for the latest edition before using a document in a report.') }}</p>
    </section>

    <section v-else class="page-panel">
      <div v-if="atlasData.error.value && !atlasData.loaded.value" class="empty">
        <p>{{ label('Chưa tải được nguồn của Atlas.', 'The Atlas sources did not load.') }}</p>
        <v-btn variant="outlined" color="primary" @click="loadArticles">{{ label('Thử lại', 'Try again') }}</v-btn>
      </div>
      <p v-else-if="!atlasData.loaded.value" class="result-line" role="status">{{ label('Đang tải nguồn của Atlas…', 'Loading the Atlas sources…') }}</p>
      <template v-else>
        <p class="result-line" aria-live="polite">{{ label(`${shownArticles.length} nguồn`, `${shownArticles.length} sources`) }}</p>
        <ul class="article-list">
          <li v-for="item in shownArticles.slice(0, limit)" :key="item.url">
            <a :href="item.url" target="_blank" rel="noopener noreferrer">{{ item.title }}</a>
            <span class="origin">{{ item.label }}</span>
            <p class="cited-by">
              {{ label('Hồ sơ Atlas:', 'Atlas entries:') }}
              <NuxtLink v-for="entry in shownEntries(item)" :key="entry.id" :to="{ path: '/atlas', query: { entry: entry.id } }">{{ english ? entry.en : entry.vi }}{{ entry.compared ? '' : label(' (đọc thêm)', ' (further reading)') }}</NuxtLink>
              <button v-if="item.entries.length > shownEntries(item).length" type="button" @click="expanded.push(item.url)">{{ label(`và ${item.entries.length - 4} hồ sơ khác`, `and ${item.entries.length - 4} more`) }}</button>
            </p>
          </li>
        </ul>
        <div v-if="shownArticles.length > limit" class="empty">
          <v-btn variant="outlined" color="primary" @click="limit += PAGE_SIZE">{{ label('Hiển thị thêm', 'Show more') }}</v-btn>
        </div>
        <div v-if="!shownArticles.length" class="empty">
          <p>{{ label('Không có nguồn nào khớp các lựa chọn này.', 'No source matches these choices.') }}</p>
          <v-btn variant="outlined" color="primary" @click="resetFilters">{{ label('Bỏ hết bộ lọc', 'Clear all filters') }}</v-btn>
        </div>
        <p class="page-note">{{ label('Mỗi hồ sơ được máy so với các nguồn này, chưa có bác sĩ giải phẫu bệnh duyệt lại. “Đọc thêm” là nguồn chưa dùng để so.', 'Each entry was compared with these sources by software and has not been reviewed by a pathologist. “Further reading” marks sources that were not used for the comparison.') }}</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.hero-field { max-width: 620px; margin-top: 20px; }
.topic-picker { width: min(var(--page-width), 100%); margin: 0 auto; padding: 0 var(--page-gutter) 32px; }
.type-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.type-filter button { min-height: 38px; padding: 5px 14px; color: #15384b; background: #fff; border: 1px solid #c3d3da; border-radius: 5px; font: 500 .92rem var(--font-body); cursor: pointer; }
.type-filter button:hover { border-color: #17455c; }
.type-filter button.active { color: #fff; background: #17455c; border-color: #17455c; }
.free-only { min-height: 38px; margin-left: 8px; display: inline-flex; align-items: center; gap: 8px; color: var(--ink); font-size: .95rem; cursor: pointer; }
.free-only input { width: 18px; height: 18px; accent-color: #17455c; }
.result-line { margin: 18px 0 0; color: var(--ink-muted); }
.document-group { margin-top: 30px; }
h2 { margin: 0 0 8px; color: var(--ink); font-size: 1.45rem; }
ul { margin: 0; padding: 0; list-style: none; }
li { padding: 14px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.document-group li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 6px 24px; }
li a { color: var(--ink); font-weight: 600; line-height: 1.45; }
li > a:hover, .document-group li a:hover, .cited-by a, .cited-by button { color: #0b5f73; text-decoration: underline; text-underline-offset: 3px; }
li p { max-width: 90ch; margin: 3px 0 0; color: var(--ink); line-height: 1.55; }
.origin { display: block; margin-top: 3px; color: var(--ink-muted); font-size: .9rem; }
.access { margin-top: 2px; color: var(--ink-muted); font-size: .9rem; white-space: nowrap; }
.access.open { color: #0a6b4f; font-weight: 600; }
.article-list { margin-top: 12px; }
.cited-by { font-size: .95rem; }
.cited-by a { margin-right: 12px; font-weight: 500; }
.cited-by button { padding: 0; background: none; border: 0; font: inherit; cursor: pointer; }
.empty { padding: 24px 0 8px; text-align: center; }
.empty p { margin: 0 0 14px; color: var(--ink-muted); }
.page-note { max-width: 90ch; margin: 28px 0 0; color: var(--ink-muted); font-size: .92rem; line-height: 1.6; }
button:focus-visible, a:focus-visible { outline: 3px solid #b88a10; outline-offset: 2px; }
@media (max-width: 700px) {
  .document-group li { grid-template-columns: minmax(0, 1fr); }
  .free-only { margin-left: 0; }
  .type-filter button { min-height: 42px; }
}
</style>
