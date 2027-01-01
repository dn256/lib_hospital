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

const sources: { id: LibraryModuleId; description: string; color: string }[] = [
  { id: 'library', color: '#a07c14', description: 'Ca đã công bố, kèm mô tả vi thể và kết luận. Lọc theo cơ quan và chẩn đoán.' },
  { id: 'atlas', color: '#9b59b6', description: 'Học theo cơ quan: ảnh vi thể, điểm ghi nhớ, bẫy chẩn đoán và dấu ấn.' },
  { id: 'hmmd', color: '#d6457f', description: 'Kiểu bắt màu và ý nghĩa của từng dấu ấn. Tra ca theo tổ hợp dương tính, âm tính.' },
  { id: 'icdo', color: '#3498db', description: 'Tra mã vị trí, mã hình thái và ghép thành mã hoàn chỉnh.' },
  { id: 'documents', color: '#0f766e', description: 'Phân loại WHO, hướng dẫn báo cáo, hệ tế bào học, slide số và các bài báo Atlas đã trích.' },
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
      <div class="home-search-inner">
        <h1>{{ tr('Bạn cần tra gì?') }}</h1>
        <p>{{ tr('Gõ tên bệnh, dấu ấn hoặc mã. Kết quả lấy từ ca bệnh, Atlas, hóa mô miễn dịch, WHO, ICD-O và tài liệu cùng lúc.') }}</p>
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
            <span class="source-icon" :style="{ background: source.color }"><v-icon size="26" color="white">{{ libraryModule(source.id).icon }}</v-icon></span>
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
.home-search-inner { width: min(860px, 100%); margin: 0 auto; padding: 76px var(--page-gutter) 60px; color: #fff; }
h1 { margin: 0; font-size: clamp(2.4rem, 5vw, 3.6rem); font-weight: 700; line-height: 1.12; }
.home-search-inner > p { max-width: 62ch; margin: 14px 0 26px; color: rgba(255, 255, 255, .84); font-size: 1.0625rem; line-height: 1.65; }
form { height: 60px; padding: 6px 6px 6px 22px; display: flex; align-items: center; gap: 12px; color: #4d626d; background: #fff; border-radius: 30px; box-shadow: 0 10px 40px rgba(0, 0, 0, .3); }
form:focus-within { outline: 3px solid #f0cb58; }
form input { min-width: 0; flex: 1; height: 100%; color: var(--ink); background: transparent; border: 0; outline: none; font: 400 1.0625rem var(--font-body); }
form input::placeholder { color: #5a6d77; opacity: 1; }
form button { height: 48px; padding: 0 28px; color: #fff; background: #1a365d; border: 0; border-radius: 24px; font: 600 1rem var(--font-body); cursor: pointer; }
form button:hover { background: #24497c; }
.home-examples { margin-top: 18px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; color: rgba(255, 255, 255, .82); font-size: .9rem; }
.home-examples button { min-height: 32px; padding: 0 14px; color: #fff; background: rgba(255, 255, 255, .12); border: 1px solid rgba(255, 255, 255, .2); border-radius: 16px; font: 500 .875rem var(--font-body); cursor: pointer; }
.home-examples button:hover { background: rgba(255, 255, 255, .22); }

.home-body { width: min(var(--page-width), 100%); margin: 0 auto; padding: 10px var(--page-gutter) 72px; display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 48px; color: #fff; }
h2 { margin: 0 0 16px; font-size: 1.8rem; font-weight: 600; }
ul { margin: 0; padding: 0; list-style: none; }
a { color: #fff; }
a:hover { text-decoration: underline; text-underline-offset: 3px; }
.source-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.source-list > li:last-child:nth-child(odd) { grid-column: 1 / -1; }
.source-list li, .latest-list li { position: relative; background: rgba(255, 255, 255, .06); border: 1px solid rgba(255, 255, 255, .13); border-radius: 16px; transition: background .25s ease, border-color .25s ease; }
.source-list li:hover, .latest-list li:hover { background: rgba(255, 255, 255, .12); border-color: rgba(201, 162, 39, .6); }
.source-list li { padding: 22px; }
/* The whole card is the link; the links inside it stay on top. */
h3 a::after, .latest-list a::after { position: absolute; inset: 0; content: ''; border-radius: inherit; }
.source-icon { width: 52px; height: 52px; margin-bottom: 14px; display: grid; place-items: center; border-radius: 14px; }
h3 { margin: 0; font-size: 1.35rem; line-height: 1.3; }
.source-list p { margin: 6px 0 0; color: rgba(255, 255, 255, .8); font-size: .95rem; line-height: 1.6; }
.source-list .source-links { position: relative; z-index: 1; margin-top: 12px; display: flex; flex-wrap: wrap; gap: 6px 16px; }
.source-links a { color: #f0d070; font-size: .92rem; font-weight: 600; }
.split-line { margin: 20px 0 0; display: flex; align-items: center; gap: 12px; color: rgba(255, 255, 255, .82); }
.split-line a, .latest-all { color: #f0d070; font-weight: 600; }
.latest-list { display: grid; gap: 12px; }
.latest-list li { padding: 14px 18px; display: grid; gap: 2px; }
.latest-list a { font-weight: 600; line-height: 1.45; }
.latest-list span { color: rgba(255, 255, 255, .75); font-size: .875rem; line-height: 1.5; }
.latest-list .latest-english { font-style: italic; }
.latest-note { color: rgba(255, 255, 255, .82); }
.latest-all { display: inline-block; margin-top: 16px; }
@media (max-width: 960px) { .home-body { grid-template-columns: 1fr; gap: 40px; } }
@media (max-width: 700px) {
  .home-search-inner { padding-top: 40px; padding-bottom: 36px; }
  .source-list { grid-template-columns: 1fr; }
  form { height: 54px; padding-left: 16px; }
  form button { height: 42px; padding: 0 18px; }
}
</style>
