<script setup lang="ts">
defineProps<{ title: string; description?: string }>()

const route = useRoute()
// Inside the split screen the pane is small, so only the name and the tools stay.
const embedded = computed(() => route.query.embed === '1')
</script>

<template>
  <header class="page-header" :class="{ embedded, 'with-tabs': $slots.tabs }">
    <div class="page-header-inner">
      <div class="page-header-row">
        <div class="page-header-copy">
          <h1>{{ title }}</h1>
          <p v-if="description && !embedded">{{ description }}</p>
        </div>
        <div v-if="$slots.actions" class="page-header-actions"><slot name="actions" /></div>
      </div>
      <slot />
      <slot name="tabs" />
    </div>
  </header>
</template>

<style scoped>
.page-header { background: #fff; border-bottom: 1px solid var(--line); }
.page-header-inner { width: min(var(--page-width), 100%); margin: 0 auto; padding: 24px var(--page-gutter) 22px; }
.with-tabs .page-header-inner { padding-bottom: 0; }
.page-header-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px 32px; }
.page-header-copy { min-width: 0; }
h1 { margin: 0; color: var(--ink); font-size: 2rem; line-height: 1.2; }
p { max-width: 115ch; margin: 6px 0 0; color: var(--ink-muted); font-size: .95rem; line-height: 1.55; }
.page-header-actions { flex: none; display: flex; flex-wrap: wrap; gap: 8px; }
.embedded .page-header-inner { padding-top: 14px; }
.embedded h1 { font-size: 1.5rem; }
@media (max-width: 700px) {
  .page-header-inner { padding-top: 18px; padding-bottom: 16px; }
  .page-header-row { flex-direction: column; }
  h1 { font-size: 1.65rem; }
}
</style>
