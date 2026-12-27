<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { libraryModule, type LibraryModuleId } from '~/utils/libraryModules'
import { diagnosisParts } from '~/utils/diagnosisTitle'

definePageMeta({ layout: 'library', middleware: 'auth' })

const { label, tr } = useLibraryLanguage()
const { latestPublished } = useCases()

const term = ref('')
const search = (value = term.value) => {
  const q = value.trim()
  return navigateTo({ path: '/search', query: q ? { q } : {} })
}
const examples = computed(() => ['GIST', 'PAX8', '8140/3', label('Ung thư biểu mô tuyến', 'Adenocarcinoma')])

const sources: { id: LibraryModuleId; description: string }[] = [
  { id: 'library', description: 'Ca đã công bố, kèm mô tả vi thể và kết luận. Lọc theo cơ quan và chẩn đoán.' },
  { id: 'atlas', description: 'Học theo cơ quan: ảnh vi thể, điểm ghi nhớ, bẫy chẩn đoán và dấu ấn.' },
  { id: 'hmmd', description: 'Kiểu bắt màu và ý nghĩa của từng dấu ấn. Tra ca theo tổ hợp dương tính, âm tính.' },
  { id: 'icdo', description: 'Tra mã vị trí, mã hình thái và ghép thành mã hoàn chỉnh.' },
]
const atlasViews = [
  { title: 'Tìm theo hình thái', to: '/atlas?view=morphology' },
  { title: 'Phân loại WHO', to: '/atlas?view=who' },
  { title: 'Kho ảnh', to: '/atlas?view=images' },
]

const latest = ref<{ id: string; organ: string; date: string; name: string; english: string }[]>([])
const latestStatus = ref<'loading' | 'ready' | 'error'>('loading')
onMounted(async () => {
  try {
    latest.value = (await latestPublished(6)).map((row: any) => ({
      ...diagnosisParts(row.diagnosis?.name || tr('Chưa có chẩn đoán')),
      id: row.id,
      organ: row.organ?.name || tr('Chưa rõ cơ quan'),
      date: new Date(row.updated_at).toLocaleDateString('vi-VN'),
    }))
    latestStatus.value = 'ready'
  } catch {
    latestStatus.value = 'error'
  }
})
</script>

<template>
  <div class="home-page">
    <section class="home-search">
      <AnimatedBackground contained />
      <div class="home-search-inner">
        <h1>{{ tr('Bạn cần tra gì?') }}</h1>
        <p>{{ tr('Gõ tên bệnh, dấu ấn hoặc mã. Kết quả lấy từ ca bệnh, Atlas, hóa mô miễn dịch, WHO và ICD-O cùng lúc.') }}</p>
        <form role="search" @submit.prevent="search()">
          <v-icon size="22">mdi-magnify</v-icon>
          <input v-model="term" type="search" maxlength="160" :placeholder="tr('Tên bệnh, dấu ấn hoặc mã ICD-O')" :aria-label="tr('Tên bệnh, dấu ấn hoặc mã ICD-O')">
          <button type="submit">{{ tr('Tìm') }}</button>
        </form>
        <div class="home-examples">
          <span>{{ tr('Thử với') }}</span>
          <button v-for="example in examples" :key="example" type="button" @click="search(example)">{{ example }}</button>
        </div>
      </div>
    </section>

    <div class="home-body">
      <section aria-labelledby="sources-heading">
        <h2 id="sources-heading">{{ tr('Mở từng kho') }}</h2>
        <ul class="source-list">
          <li v-for="source in sources" :key="source.id">
            <v-icon size="26">{{ libraryModule(source.id).icon }}</v-icon>
            <div>
              <h3><NuxtLink :to="libraryModule(source.id).path">{{ label(libraryModule(source.id).vi, libraryModule(source.id).en) }}</NuxtLink></h3>
              <p>{{ tr(source.description) }}</p>
              <p v-if="source.id === 'atlas'" class="source-links">
                <NuxtLink v-for="view in atlasViews" :key="view.to" :to="view.to">{{ tr(view.title) }}</NuxtLink>
              </p>
            </div>
          </li>
        </ul>
        <p class="split-line">
          <v-icon size="20">mdi-view-split-vertical</v-icon>
          <span>{{ tr('Cần đối chiếu ca bệnh với Atlas?') }} <NuxtLink to="/workspace">{{ tr('Mở hai kho cạnh nhau') }}</NuxtLink></span>
        </p>
      </section>

      <section aria-labelledby="latest-heading">
        <h2 id="latest-heading">{{ tr('Ca mới cập nhật') }}</h2>
        <p v-if="latestStatus === 'loading'" class="latest-note">{{ tr('Đang tải...') }}</p>
        <p v-else-if="latestStatus === 'error'" class="latest-note" role="status">{{ tr('Chưa tải được danh sách ca. Hãy tải lại trang.') }}</p>
        <ul v-else class="latest-list">
          <li v-for="item in latest" :key="item.id">
            <NuxtLink :to="`/cases/${item.id}`">{{ item.name }}</NuxtLink>
            <span v-if="item.english" class="latest-english">{{ item.english }}</span>
            <span>{{ item.organ }}, {{ item.date }}</span>
          </li>
        </ul>
        <NuxtLink to="/library?all=1" class="latest-all">{{ tr('Xem tất cả ca') }}</NuxtLink>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home-search { position: relative; overflow: hidden; color: #fff; background: #102f43; }
.home-search-inner { position: relative; z-index: 3; width: min(820px, 100%); margin: 0 auto; padding: 68px var(--page-gutter) 60px; }
h1 { margin: 0; font-size: clamp(2.2rem, 5vw, 3.1rem); line-height: 1.12; }
.home-search-inner > p { max-width: 62ch; margin: 12px 0 24px; color: #d3dfe6; font-size: 1.0625rem; line-height: 1.6; }
form { height: 60px; padding: 6px 6px 6px 18px; display: flex; align-items: center; gap: 12px; color: #4d626d; background: #fff; border-radius: 8px; box-shadow: 0 16px 36px rgba(2, 18, 28, .35); }
form:focus-within { outline: 3px solid #f0cb58; }
form input { min-width: 0; flex: 1; height: 100%; color: var(--ink); background: transparent; border: 0; outline: none; font: 400 1.0625rem var(--font-body); }
form input::placeholder { color: #5a6d77; opacity: 1; }
form button { height: 48px; padding: 0 26px; color: #102f43; background: #f0cb58; border: 0; border-radius: 6px; font: 700 1rem var(--font-body); cursor: pointer; }
form button:hover { background: #ffdc72; }
.home-examples { margin-top: 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: #c6d4dc; font-size: .9rem; }
.home-examples button { min-height: 32px; padding: 0 11px; color: #fff; background: rgba(255, 255, 255, .1); border: 1px solid rgba(255, 255, 255, .28); border-radius: 5px; font: 500 .875rem var(--font-body); cursor: pointer; }
.home-examples button:hover { background: rgba(255, 255, 255, .2); }

.home-body { width: min(1240px, 100%); margin: 0 auto; padding: 40px var(--page-gutter) 56px; display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 56px; }
h2 { margin: 0 0 8px; font-size: 1.5rem; }
ul { margin: 0; padding: 0; list-style: none; }
.source-list li { padding: 20px 0; display: grid; grid-template-columns: 26px minmax(0, 1fr); gap: 18px; border-top: 1px solid var(--line); }
.source-list .v-icon { margin-top: 3px; color: var(--teal); }
h3 { margin: 0; font-size: 1.3rem; line-height: 1.3; }
a { color: #0b5f73; text-decoration: underline; text-decoration-color: transparent; text-underline-offset: 3px; }
a:hover, .split-line a, .latest-all { color: #0b5f73; text-decoration-color: currentColor; }
h3 a { color: var(--ink); }
.source-list p { max-width: 62ch; margin: 4px 0 0; color: var(--ink-muted); font-size: 1rem; line-height: 1.55; }
.source-list .source-links { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px 20px; }
.source-links a { font-size: .95rem; font-weight: 600; text-decoration-color: #9cbcc6; }
.split-line { margin: 0; padding: 18px 0 0; display: flex; align-items: center; gap: 12px; color: var(--ink-muted); border-top: 1px solid var(--line); }
.latest-list li { padding: 14px 0; display: grid; gap: 2px; border-top: 1px solid var(--line); }
.latest-list a { color: var(--ink); font-weight: 600; line-height: 1.45; }
.latest-list span { color: var(--ink-muted); font-size: .875rem; line-height: 1.5; }
.latest-list .latest-english { font-style: italic; }
.latest-note { color: var(--ink-muted); }
.latest-all { display: inline-block; margin-top: 12px; font-weight: 600; }
@media (max-width: 900px) { .home-body { grid-template-columns: 1fr; gap: 40px; } }
@media (max-width: 700px) {
  .home-search-inner { padding-top: 40px; padding-bottom: 36px; }
  .home-body { padding-top: 28px; }
  form { height: 54px; padding-left: 12px; }
  form button { height: 42px; padding: 0 16px; }
}
</style>
