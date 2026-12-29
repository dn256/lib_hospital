<script setup lang="ts">
defineProps<{
    modelValue: number[]
    tags: { id: number; name: string }[]
}>()
defineEmits<{ 'update:modelValue': [ids: number[]] }>()

const { vietnameseFilter } = useVietnameseFilter()
</script>

<template>
    <v-autocomplete :model-value="modelValue" :items="tags" item-title="name" item-value="id" multiple chips closable-chips
        placeholder="Chọn thẻ" no-data-text="Không có thẻ phù hợp" variant="outlined" density="comfortable" hide-details
        :custom-filter="vietnameseFilter" @update:model-value="$emit('update:modelValue', $event)" />
</template>
