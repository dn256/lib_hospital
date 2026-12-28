<script setup lang="ts">
export interface OrganTile { id: string | number; title: string; icon: string; color: string; count?: string | number | null }

const props = defineProps<{ items: OrganTile[]; active?: string | number | null; label: string; compact?: boolean }>()
// Full rows on a wide screen: nine columns when that divides the list, else eight.
const columns = computed(() => props.items.length % 9 === 0 ? 9 : 8)
const emit = defineEmits<{ select: [id: string | number] }>()
</script>

<template>
  <div class="organ-tiles" :class="{ compact }" :style="{ '--columns': columns }" role="group" :aria-label="label">
    <button
      v-for="item in items"
      :key="item.id"
      type="button"
      :class="{ active: active === item.id }"
      :aria-pressed="active === item.id"
      @click="emit('select', item.id)"
    >
      <span class="tile-icon" :style="{ background: item.color }"><v-icon color="white" :size="compact ? 21 : 28">{{ item.icon }}</v-icon></span>
      <span class="tile-name">{{ item.title }}</span>
      <span v-if="item.count !== undefined" class="tile-count">{{ item.count ?? '–' }}</span>
    </button>
  </div>
</template>

<style scoped>
.organ-tiles { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 24px; }
button { min-width: 0; padding: 28px 16px; display: flex; flex-direction: column; align-items: center; color: #fff; background: rgba(255, 255, 255, .06); border: 1px solid rgba(255, 255, 255, .13); border-radius: 20px; font-family: var(--font-body); text-align: center; cursor: pointer; transition: background .25s ease, transform .25s ease, border-color .25s ease; }
button:hover { background: rgba(255, 255, 255, .13); border-color: rgba(201, 162, 39, .6); transform: translateY(-5px); }
button.active { background: rgba(201, 162, 39, .2); border-color: #e2bd45; }
button:focus-visible { outline: 3px solid #f0cb58; outline-offset: 2px; }
.tile-icon { width: 64px; height: 64px; margin-bottom: 16px; display: grid; place-items: center; border-radius: 16px; }
.tile-name { font-size: 1rem; font-weight: 600; line-height: 1.4; }
.tile-count { margin-top: 4px; color: rgba(255, 255, 255, .78); font-size: .875rem; }

.compact { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; }
.compact button { padding: 14px 10px 12px; border-radius: 14px; }
.compact .tile-icon { width: 42px; height: 42px; margin-bottom: 9px; border-radius: 11px; }
.compact .tile-name { font-size: .925rem; line-height: 1.3; }
.compact .tile-count { margin-top: 2px; }

@media (min-width: 1250px) { .compact { grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); } }
@media (max-width: 960px) { .organ-tiles:not(.compact) { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; } }
@media (max-width: 600px) {
  .organ-tiles:not(.compact) { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .organ-tiles:not(.compact) button { padding: 20px 10px; }
  .compact { display: flex; gap: 9px; margin-inline: -16px; padding: 4px 16px 8px; overflow-x: auto; scrollbar-width: none; }
  .compact button { flex: 0 0 118px; }
}
@media (prefers-reduced-motion: reduce) { button { transition: none; } button:hover { transform: none; } }
</style>
