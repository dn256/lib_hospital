<script setup lang="ts">
defineProps<{
  title: string
  highlight?: string
  description?: string
  stats?: { value?: number | null; label: string }[]
}>()

const route = useRoute()
// Inside the split screen the pane is small, so only the name and the tools stay.
const embedded = computed(() => route.query.embed === '1')
</script>

<template>
  <header class="page-header" :class="{ embedded }">
    <div class="page-header-row">
      <div class="page-header-copy">
        <h1>{{ title }} <span v-if="highlight">{{ highlight }}</span></h1>
        <p v-if="description && !embedded">{{ description }}</p>
        <slot />
        <div v-if="$slots.actions" class="page-header-actions"><slot name="actions" /></div>
      </div>
      <dl v-if="stats?.length && !embedded" class="page-stats">
        <div v-for="item in stats" :key="item.label">
          <dd>{{ item.value?.toLocaleString('vi-VN') ?? '–' }}</dd>
          <dt>{{ item.label }}</dt>
        </div>
      </dl>
    </div>
    <slot name="tabs" />
  </header>
</template>

<style scoped>
.page-header { width: min(var(--page-width), 100%); margin: 0 auto; padding: 44px var(--page-gutter) 28px; color: #fff; }
.page-header-row { display: flex; align-items: center; justify-content: space-between; gap: 24px 56px; }
.page-header-copy { min-width: 0; flex: 1; }
h1 { margin: 0; color: #fff; font-size: clamp(2.1rem, 4vw, 3.1rem); font-weight: 700; line-height: 1.12; }
h1 span { color: #e8c04a; }
p { max-width: 68ch; margin: 12px 0 0; color: rgba(255, 255, 255, .84); font-size: 1.05rem; line-height: 1.65; }
.page-header-actions { margin-top: 18px; display: flex; flex-wrap: wrap; gap: 8px; }
.page-stats { flex: none; margin: 0; padding: 20px 8px; display: flex; background: rgba(255, 255, 255, .06); border: 1px solid rgba(255, 255, 255, .13); border-radius: 16px; }
.page-stats div { padding: 0 24px; text-align: center; }
.page-stats div + div { border-left: 1px solid rgba(255, 255, 255, .2); }
.page-stats dd { margin: 0; color: #e8c04a; font: 700 2rem/1.2 var(--font-heading); }
.page-stats dt { margin-top: 4px; color: rgba(255, 255, 255, .8); font-size: .875rem; }
.page-header :deep(.view-tabs) { margin-top: 26px; color: #fff; border-bottom: 1px solid rgba(255, 255, 255, .18); }
.page-header :deep(.view-tabs .v-tab) { min-width: 0; font-size: 1rem; font-weight: 600; }
.page-header :deep(.view-tabs .v-tab--selected) { color: #f0cb58 !important; }
.embedded { padding-top: 18px; padding-bottom: 16px; }
.embedded h1 { font-size: 1.6rem; }
@media (max-width: 1000px) {
  .page-header-row { flex-direction: column; align-items: stretch; }
  .page-stats { align-self: flex-start; }
}
@media (max-width: 700px) {
  .page-header { padding-top: 28px; padding-bottom: 20px; }
  .page-stats { width: 100%; padding: 14px 0; }
  .page-stats div { flex: 1; padding: 0 8px; }
  .page-stats dd { font-size: 1.5rem; }
}
</style>
