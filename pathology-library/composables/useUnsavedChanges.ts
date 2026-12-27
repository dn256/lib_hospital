import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'

/**
 * Ask before the reader leaves a form whose content differs from the last saved one.
 * `content` returns what the form holds now; call `markSaved` after loading or saving.
 */
export const useUnsavedChanges = (content: () => unknown) => {
    const snapshot = () => JSON.stringify(content())
    const saved = shallowRef(snapshot())
    const hasChanges = computed(() => snapshot() !== saved.value)
    const markSaved = () => { saved.value = snapshot() }

    const mayLeave = () => !hasChanges.value
        || window.confirm('Nội dung bạn vừa nhập chưa được lưu. Rời trang này?')

    onBeforeRouteLeave(mayLeave)
    // Another case uses the same route record, so it counts as an update.
    onBeforeRouteUpdate((to, from) => to.path === from.path || mayLeave())

    // Closing the tab or reloading: the browser shows its own question.
    const beforeUnload = (event: BeforeUnloadEvent) => {
        if (hasChanges.value) event.preventDefault()
    }
    onMounted(() => window.addEventListener('beforeunload', beforeUnload))
    onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))

    return { hasChanges, markSaved }
}
