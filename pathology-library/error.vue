<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)
const title = computed(() => notFound.value ? 'Không tìm thấy trang' : 'Trang gặp lỗi')

useHead({ title: () => `${title.value} · PathologyLib` })

const goTo = (path: string) => clearError({ redirect: path })
</script>

<template>
  <main class="error-page">
    <p class="error-code">{{ error.statusCode }}</p>
    <h1>{{ title }}</h1>
    <p>{{ notFound ? 'Địa chỉ này không tồn tại hoặc đã được đổi.' : 'Vui lòng thử lại sau ít phút.' }}</p>
    <div class="error-actions">
      <button type="button" class="primary" @click="goTo('/')">Về trang chủ</button>
      <button type="button" @click="goTo('/library')">Mở thư viện</button>
    </div>
  </main>
</template>

<style scoped>
.error-page {
  min-height: 100vh;
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  color: #dbe6ec;
  background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 50%, #1a365d 100%);
  font-family: 'Inter', sans-serif;
}

.error-code {
  margin: 0;
  color: #d4af37;
  font-size: 4rem;
  font-weight: 700;
  line-height: 1;
}

h1 {
  margin: 12px 0 8px;
  color: #fff;
  font-size: 1.8rem;
}

.error-actions {
  margin-top: 20px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
}

button {
  padding: 10px 20px;
  border: 1px solid #d4af37;
  border-radius: 6px;
  color: #fff;
  background: transparent;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

button.primary {
  color: #102f43;
  background: #d4af37;
}
</style>
