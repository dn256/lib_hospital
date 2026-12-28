<script setup lang="ts">
const props = withDefaults(defineProps<{
  text: string
  label?: string
  variant?: 'text' | 'tonal' | 'flat' | 'outlined'
  disabled?: boolean
}>(), { label: '', variant: 'tonal', disabled: false })

const { tr } = useLibraryLanguage()
const state = ref<'idle' | 'copied' | 'failed'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined

const copyWithTextarea = () => {
  const textarea = document.createElement('textarea')
  textarea.value = props.text
  document.body.appendChild(textarea)
  textarea.select()
  const copied = document.execCommand('copy')
  textarea.remove()
  return copied
}
const copy = async () => {
  try {
    await navigator.clipboard.writeText(props.text)
    state.value = 'copied'
  } catch {
    state.value = copyWithTextarea() ? 'copied' : 'failed'
  }
  clearTimeout(timer)
  timer = setTimeout(() => { state.value = 'idle' }, 2000)
}
watch(() => props.text, () => { state.value = 'idle' })
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <v-btn
    :variant="variant"
    size="small"
    :color="state === 'copied' ? 'success' : state === 'failed' ? 'error' : 'primary'"
    :prepend-icon="state === 'copied' ? 'mdi-check' : 'mdi-content-copy'"
    :disabled="disabled || !text"
    class="copy-button"
    @click="copy"
  >
    <span aria-live="polite">{{ state === 'copied' ? tr('Đã sao chép') : state === 'failed' ? tr('Chưa sao chép được') : label || tr('Sao chép') }}</span>
  </v-btn>
</template>

<style scoped>
.copy-button { font-size: .9rem; }
</style>
