<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useVietnameseFilter } from '~/composables/useVietnameseFilter'

definePageMeta({ layout: 'admin', middleware: 'auth' })

const { vietnameseFilter } = useVietnameseFilter()

const { createCase, saveVersion, publishNow } = useCases()
const { diagnoses, tags, loadAll, organChoices, resolveDiagnosisId } = useCatalogs()
const { isAdmin } = usePermissions()
const router = useRouter()

const publishImmediately = ref(false)
const form = ref({
    organId: undefined as number | undefined,
    diagnosisId: undefined as number | string | undefined,
    description: '',
    note: '',
    tagIds: [] as number[]
})
const loading = ref(false)
const { markSaved } = useUnsavedChanges(() => [
    form.value.organId ?? null,
    form.value.diagnosisId || null,
    form.value.description,
    form.value.note,
    [...form.value.tagIds].sort((a, b) => a - b)
])

onMounted(() => {
    loadAll().catch(console.error)
})

const onSubmit = async () => {
    if (!form.value.organId || !form.value.diagnosisId || !form.value.description) {
        alert('Vui lòng điền đủ thông tin bắt buộc')
        return
    }
    // Check this first: a new diagnosis must not be left behind by a refused case.
    if (form.value.description.trim().length < 10) {
        alert('Mô tả vi thể cần ít nhất 10 ký tự.')
        return
    }

    loading.value = true
    try {
        const diagnosisId = await resolveDiagnosisId(form.value.diagnosisId)
        if (!diagnosisId) throw new Error('Vui lòng chọn hoặc nhập chẩn đoán')

        const { organId, description, note, tagIds } = form.value
        const publish = publishImmediately.value && isAdmin.value
        // Tags belong to a saved version, so a case with tags is created as a draft first.
        const [created] = await createCase({ organId, diagnosisId, description, note, publishImmediately: publish && !tagIds.length })
        if (tagIds.length) {
            const versionId = created!.version_id
            try {
                await saveVersion(versionId, { organId, diagnosisId, description, note, tagIds })
                if (publish) await publishNow(versionId)
            } catch (e: any) {
                // The case exists now: continue in it instead of creating it a second time.
                console.error(e)
                markSaved()
                alert(`Ca đã được tạo thành bản nháp, nhưng chưa ${publish ? 'gắn thẻ và xuất bản' : 'gắn thẻ'} xong: ${e.message}. Hãy làm tiếp trong bản nháp này.`)
                await router.push(`/cases/${versionId}?edit=true`)
                return
            }
        }

        const msg = publishImmediately.value && isAdmin.value
            ? 'Đã tạo và xuất bản thành công!'
            : 'Tạo ca bệnh mới thành công!'
        alert(msg)

        // Reset form for next creation
        form.value = {
            organId: undefined,
            diagnosisId: undefined,
            description: '',
            note: '',
            tagIds: []
        }
        publishImmediately.value = false
        markSaved()

    } catch (e: any) {
        console.error(e)
        alert(e.message || 'Lỗi khi tạo')
    } finally {
        loading.value = false
    }
}
</script>

<template>
    <div class="container">
        <h1 class="page-title">Tạo ca bệnh mới</h1>
        <form @submit.prevent="onSubmit" class="form">
            <div class="form-group">
                <label class="label">Cơ quan <span class="req">*</span></label>
                <v-autocomplete v-model="form.organId" :items="organChoices()" item-title="name" item-value="id"
                    placeholder="Chọn cơ quan" variant="outlined" density="comfortable" hide-details clearable
                    :custom-filter="vietnameseFilter" />
            </div>

            <div class="form-group">
                <label class="label">Chẩn đoán <span class="req">*</span></label>
                <v-combobox v-model="form.diagnosisId" :items="diagnoses" item-title="name" item-value="id"
                    placeholder="Chọn hoặc nhập một chẩn đoán mới" variant="outlined" density="comfortable" hide-details clearable
                    :custom-filter="vietnameseFilter" />
            </div>

            <div class="form-group">
                <label class="label" for="case-description">Mô tả vi thể <span class="req">*</span></label>
                <textarea id="case-description" v-model="form.description" rows="10" required class="input-control"></textarea>
            </div>

            <div class="form-group">
                <label class="label" for="case-note">Ghi chú</label>
                <textarea id="case-note" v-model="form.note" rows="3" class="input-control"></textarea>
            </div>

            <div class="form-group">
                <label class="label">Thẻ</label>
                <TagSelector v-model="form.tagIds" :tags="tags" />
            </div>

            <!-- Admin: Publish immediately option -->
            <div v-if="isAdmin" class="form-group publish-option">
                <label class="checkbox-label">
                    <input type="checkbox" v-model="publishImmediately" />
                    <span class="checkbox-text">Xuất bản ngay</span>
                    <span class="checkbox-hint">(Bỏ qua chế độ duyệt, xuất bản trực tiếp)</span>
                </label>
            </div>

            <div class="actions">
                <button type="button" @click="router.back()" class="btn-cancel">Hủy</button>
                <button type="submit" :disabled="loading" class="btn-submit"
                    :class="{ 'btn-publish': publishImmediately }">
                    {{ loading ? 'Đang lưu...' : (publishImmediately ? '🚀 Tạo & Xuất bản' : 'Tạo mới') }}
                </button>
            </div>
        </form>
    </div>
</template>

<style scoped>
.container {
    max-width: 800px;
    margin: 0 auto;
}

.page-title {
    margin-bottom: 18px;
    color: var(--ink);
    font-size: 1.7rem;
}

.form {
    background: #fff;
    padding: 30px;
    border-radius: 8px;
    border: 1px solid #e5e7eb;
}

.form-group {
    margin-bottom: 20px;
}

.label {
    display: block;
    margin-bottom: 8px;
    font-weight: 500;
    color: #374151;
}

.req {
    color: #dc2626;
}

.input-control {
    width: 100%;
    padding: 10px;
    border: 1px solid #d1d5db;
    border-radius: 4px;
    font: inherit;
    font-size: 16px;
    line-height: 1.6;
}

.input-control:focus {
    outline: none;
    border-color: var(--teal);
    box-shadow: 0 0 0 2px rgba(11, 107, 105, 0.18);
}

.actions {
    display: flex;
    justify-content: flex-end;
    gap: 12px;
    margin-top: 30px;
}

.btn-submit {
    background: #17455c;
    color: white;
    padding: 10px 24px;
    border: none;
    border-radius: 4px;
    font-weight: 600;
    cursor: pointer;
}

.btn-submit:disabled {
    opacity: 0.7;
    cursor: not-allowed;
}

.btn-cancel {
    background: white;
    color: #374151;
    border: 1px solid #d1d5db;
    padding: 10px 24px;
    border-radius: 4px;
    font-weight: 500;
    cursor: pointer;
}

/* Publish immediately option */
.publish-option {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    border-radius: 8px;
    padding: 16px;
    margin-top: 10px;
}

.checkbox-label {
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    margin: 0;
}

.checkbox-label input[type="checkbox"] {
    width: 18px;
    height: 18px;
    accent-color: #16a34a;
    cursor: pointer;
}

.checkbox-text {
    font-weight: 600;
    color: #15803d;
    font-size: 15px;
}

.checkbox-hint {
    font-size: 13px;
    color: #6b7280;
}

.btn-publish {
    background: #0b6b69 !important;
}

.btn-publish:hover {
    background: #15803d !important;
}
</style>
