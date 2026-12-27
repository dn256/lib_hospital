<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useAuth } from './composables/useAuth'

const { init } = useAuth()
const { english, tr, restoreLanguage } = useLibraryLanguage()
onMounted(() => {
  restoreLanguage()
  void init()
})

const route = useRoute()
const pageTitles: Record<string, string> = {
  '/': 'Trang chủ',
  '/library': 'Thư viện mô bệnh học',
  '/atlas': 'Atlas GPB',
  '/hmmd': 'Thư viện HMMD',
  '/icdo': 'Tra cứu ICD-O',
  '/search': 'Tra cứu liên thông',
  '/workspace': 'Đa nhiệm',
  '/cases/new': 'Tạo ca bệnh mới',
  '/admin': 'Tổng quan quản trị',
  '/admin/cases': 'Quản lý ca bệnh',
  '/admin/review': 'Duyệt ca bệnh',
  '/admin/catalogs': 'Danh mục',
  '/admin/users': 'Người dùng',
  '/reviewer/queue': 'Hàng đợi duyệt bài',
}
const atlasTitles: Record<string, string> = { who: 'Danh mục WHO', images: 'Kho ảnh', morphology: 'Tìm theo hình thái' }
// Sign-in and administration have no English version.
const vietnameseOnly = computed(() => /^\/(login|admin|reviewer|cases\/new)/.test(route.path))
// The login and case pages set their own title.
useHead({
  htmlAttrs: { lang: computed(() => english.value && !vietnameseOnly.value ? 'en' : 'vi') },
  title: () => {
    const title = (route.path === '/atlas' && atlasTitles[String(route.query.view)]) || pageTitles[route.path.replace(/(.)\/$/, '$1')]
    if (!title) return 'PathologyLib'
    return `${vietnameseOnly.value ? title : tr(title)} · PathologyLib`
  },
})
</script>

<template>
  <v-app>
    <v-main>
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </v-main>
  </v-app>
</template>

<style>
/* Global styles - Library/Medical theme */
:root {
  --font-heading: 'Crimson Pro', Georgia, 'Times New Roman', serif;
  --font-body: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

html {
  scroll-behavior: smooth;
}

body {
  font-family: var(--font-body);
  background-color: transparent;
  /* Made transparent for 3D background */
  color: #1a1a1a;
  line-height: 1.6;
}

.v-application,
.v-main,
.v-application__wrap {
  background-color: transparent !important;
  background: transparent !important;
}

h1,
h2,
h3,
h4,
h5,
h6 {
  font-family: var(--font-heading);
  font-weight: 600;
  letter-spacing: -0.01em;
}

/* Vuetify's own sizes and tints are too small or too pale to read here. */
.v-chip.v-chip--size-x-small {
  font-size: 0.75rem;
}

.v-label.v-field-label {
  opacity: 0.8;
}

/* Custom scrollbar */
::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}

::-webkit-scrollbar-track {
  background: #f5f0e8;
}

::-webkit-scrollbar-thumb {
  background: #c9a227;
  border-radius: 4px;
}

::-webkit-scrollbar-thumb:hover {
  background: #a88720;
}

/* Selection color */
::selection {
  background: rgba(201, 162, 39, 0.3);
  color: #1a365d;
}

/* Link styles */
a {
  color: #1a365d;
  text-decoration: none;
  transition: color 0.2s ease;
}

a:hover {
  color: #c9a227;
}

/* Smooth transitions */
.page-enter-active,
.page-leave-active {
  transition: opacity 0.3s ease;
}

.page-enter-from,
.page-leave-to {
  opacity: 0;
}
</style>
