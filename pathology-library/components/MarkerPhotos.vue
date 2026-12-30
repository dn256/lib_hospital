<script setup lang="ts">
import { HPA_IMAGE_METHOD_URL, type IhcMarkerPhoto } from '~/utils/ihcMarkerImages'

const props = defineProps<{ marker: string, photos: IhcMarkerPhoto[] }>()
const { english, tr } = useLibraryLanguage()

const roleLabels: Record<IhcMarkerPhoto['role'], string> = {
  tumour: 'Khối u / tổn thương',
  control: 'Mô chứng dương',
  negative: 'Không bắt màu',
  loss: 'Mất biểu hiện',
}
const textOf = (photo: IhcMarkerPhoto) => english.value ? photo.en : photo.vi
const fromHpa = computed(() => props.photos.some(photo => photo.source === 'Human Protein Atlas'))
</script>

<template>
  <section class="marker-photos">
    <header>
      <h3>{{ tr('Ảnh vi trường nhuộm thật') }}</h3>
      <a v-if="fromHpa" :href="HPA_IMAGE_METHOD_URL" target="_blank" rel="noopener noreferrer">{{ tr('Phương pháp HPA') }} <v-icon size="16">mdi-open-in-new</v-icon></a>
    </header>
    <div class="photo-row" :data-count="photos.length">
      <figure v-for="photo in photos" :key="photo.imageUrl">
        <a :href="photo.imageUrl" target="_blank" :aria-label="`${tr('Mở ảnh lớn')}: ${marker}, ${textOf(photo)[0]}`">
          <img :src="photo.imageUrl" :alt="`${marker}: ${textOf(photo)[0]}`" width="800" height="600" loading="lazy">
        </a>
        <figcaption>
          <b :class="photo.role">{{ tr(roleLabels[photo.role]) }}</b>
          <strong>{{ textOf(photo)[0] }}</strong>
          <p>{{ textOf(photo)[1] }}</p>
          <a :href="photo.sourceUrl" target="_blank" rel="noopener noreferrer">{{ photo.source }}<template v-if="photo.antibody">, {{ photo.antibody }}</template> ({{ photo.license }})</a>
        </figcaption>
      </figure>
    </div>
    <p class="photo-note">{{ tr('Ảnh cắt từ ảnh gốc để thấy rõ tế bào. Dùng để học vị trí và kiểu bắt màu, không dùng để chấm điểm hoặc thay mô chứng của phòng xét nghiệm.') }}</p>
  </section>
</template>

<style scoped>
.marker-photos { margin-top: 22px; padding-top: 20px; border-top: 1px solid #d3e0e4; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; }
h3 { margin: 0; color: #173b4e; font: 700 1.2rem/1.25 var(--font-heading); }
header a, figcaption a { color: #0a737b; font-size: .85rem; }
header a { font-weight: 700; text-decoration: none; }
.photo-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-top: 14px; }
.photo-row[data-count='1'] { grid-template-columns: minmax(0, 560px); }
.photo-row[data-count='2'] { grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); }
figure { margin: 0; overflow: hidden; background: #f7fafb; border: 1px solid #ccdadd; border-radius: 6px; }
figure>a { display: block; }
img { display: block; width: 100%; height: auto; aspect-ratio: 4/3; object-fit: cover; }
figcaption { display: grid; gap: 4px; padding: 12px; }
figcaption b { color: #0c756e; font-size: .85rem; }
figcaption b.negative, figcaption b.loss { color: #6a4b16; }
figcaption strong { color: #173b4e; line-height: 1.35; }
figcaption p { margin: 0; color: #425f6b; font-size: .92rem; line-height: 1.45; }
.photo-note { margin: 12px 0 0; color: #586870; font-size: .85rem; line-height: 1.5; }
</style>
