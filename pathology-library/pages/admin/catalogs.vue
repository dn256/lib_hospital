<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { isSameCatalogName, useCatalogs } from '~/composables/useCatalogs'
import { useSupabaseClient } from '~/composables/useSupabaseClient'
import { usePermissions } from '~/composables/usePermissions'
import { diagnosisParts } from '~/utils/diagnosisTitle'
import { cleanIcdoCode, icdoCodeTerms, icdoTermOf } from '~/utils/icdoLookup'
import { libraryGroupOf } from '~/utils/libraryGroups'

definePageMeta({
    layout: 'admin',
    middleware: 'auth'
})

const supabase = useSupabaseClient()
const { organs, diagnoses, tags, loadAll, loadUsage } = useCatalogs()
const { isAdmin, canManageCatalogs } = usePermissions()
const { matchesText } = useVietnameseFilter()

type CatalogTab = 'organs' | 'diagnoses' | 'tags'
const activeTab = ref<CatalogTab>('organs')

// Dialog state
const dialog = ref(false)
const editingItem = ref<any>(null)
const isEditing = computed(() => !!editingItem.value?.id)

// Form data
const form = ref({
    name: '',
    icdo_code: '',
    is_active: true
})

// Loading states
const loading = ref(false)
const saving = ref(false)

const tabItems: { value: CatalogTab; label: string; icon: string }[] = [
    { value: 'organs', label: 'Cơ quan', icon: 'mdi-human' },
    { value: 'diagnoses', label: 'Chẩn đoán', icon: 'mdi-bacteria' },
    { value: 'tags', label: 'Thẻ', icon: 'mdi-tag-multiple' },
]

const loadError = ref(false)
const refresh = async () => {
    loading.value = true
    loadError.value = false
    try {
        await loadAll()
    } catch (e) {
        console.error('Error loading catalogs:', e)
        loadError.value = true
    } finally {
        loading.value = false
    }
    void refreshUsage()
}
onMounted(refresh)

// Number of cases that use each entry. Null while it is not known.
const usage = ref<Awaited<ReturnType<typeof loadUsage>> | null>(null)
const refreshUsage = async () => {
    try {
        usage.value = await loadUsage()
    } catch (e) {
        console.error('Error counting cases:', e)
        usage.value = null
    }
}
const usageOf = (item: any) => usage.value ? usage.value[activeTab.value].get(item.id) ?? 0 : null

// The ICD-O table is large, so it is read only when the diagnoses are shown.
const codeTerms = ref<Map<string, string> | null>(null)
watch(activeTab, async (tab) => {
    if (tab !== 'diagnoses' || codeTerms.value) return
    try {
        const table = await $fetch<any>('/icdo-data/icdo4-catalog.json')
        codeTerms.value = icdoCodeTerms(table.morphology, table.deletedMorphologyCodes)
    } catch (e) {
        console.error('Error loading the ICD-O table:', e)
    }
})
// A five-character code is ICD-O-4. The name may keep its older code: the website shows the code column.
const isDetailedCode = (code: string) => /^\d{4}[0-9A-Z]\//.test(code)
const unknownCode = (code: string) => !!code && !!codeTerms.value && icdoTermOf(codeTerms.value, code) === undefined

// What a person should look at in the code of a diagnosis.
const codeView = (item: any) => {
    const code = cleanIcdoCode(item.icdo_code)
    const inName = diagnosisParts(item.name).icdo
    const notes: string[] = []
    if (item.icdo_code?.trim() && !code) notes.push(`Không đọc được mã "${item.icdo_code.trim()}"`)
    if (!code && inName && !unknownCode(inName)) notes.push(`Mã ${inName} chỉ có trong tên`)
    if (code && !isDetailedCode(code) && inName && code !== inName) notes.push(`Trong tên ghi ${inName}`)
    if (unknownCode(code)) notes.push('Không có trong bảng ICD-O')
    return { code, inName, notes }
}
const codeViews = computed(() => new Map(activeTab.value === 'diagnoses' ? diagnoses.value.map(item => [item.id, codeView(item)]) : []))

const currentItems = computed(() => {
    switch (activeTab.value) {
        case 'organs': return organs.value || []
        case 'diagnoses': return diagnoses.value || []
        case 'tags': return tags.value || []
        default: return []
    }
})

const searchKeyword = ref('')

const show = ref<'all' | 'unused' | 'codes'>('all')
const inView = (item: any, view = show.value) =>
    view === 'unused' ? usageOf(item) === 0
        : view === 'codes' ? !!codeViews.value.get(item.id)?.notes.length
            : true
const viewOptions = computed(() => {
    const total = (view: 'unused' | 'codes') => currentItems.value.filter((item: any) => inView(item, view)).length
    return [
        { value: 'all', label: 'Tất cả' },
        ...(usage.value ? [{ value: 'unused', label: `Chưa có ca (${total('unused')})` }] : []),
        ...(activeTab.value === 'diagnoses' ? [{ value: 'codes', label: `Mã cần xem lại (${total('codes')})` }] : []),
    ]
})

const filteredItems = computed(() => {
    const keyword = searchKeyword.value
    return currentItems.value.filter((item: any) => inView(item) && (!keyword?.trim() ||
        matchesText([item.id, item.name, item.icdo_code, codeViews.value.get(item.id)?.code], keyword)
    ))
})

// Pagination
const currentPage = ref(1)
const pageSize = ref(100)
const pageSizeOptions = [100, 300, 500, 1000]

const totalPages = computed(() => Math.max(1, Math.ceil(filteredItems.value.length / pageSize.value)))

const paginatedItems = computed(() => {
    const start = (currentPage.value - 1) * pageSize.value
    return filteredItems.value.slice(start, start + pageSize.value)
})

const pageFrom = computed(() => filteredItems.value.length === 0 ? 0 : (currentPage.value - 1) * pageSize.value + 1)
const pageTo = computed(() => Math.min(currentPage.value * pageSize.value, filteredItems.value.length))
const rowNumber = (index: number) => (currentPage.value - 1) * pageSize.value + index + 1

// Reset page when tab or search changes
watch(activeTab, () => {
    searchKeyword.value = ''
    show.value = 'all'
    currentPage.value = 1
})
watch([searchKeyword, show], () => { currentPage.value = 1 })
// Saving or deleting can leave the last page empty.
watch(totalPages, (pages) => { currentPage.value = Math.min(currentPage.value, pages) })
watch(pageSize, () => { currentPage.value = 1 })

const tableName = computed(() => activeTab.value)

// Open create dialog
const openCreateDialog = () => {
    editingItem.value = null
    form.value = { name: '', icdo_code: '', is_active: true }
    dialog.value = true
}

// Open edit dialog
const openEditDialog = (item: any) => {
    editingItem.value = item
    form.value = {
        name: item.name || '',
        // Text without a readable code stays as it is, so that saving never drops it unseen.
        icdo_code: cleanIcdoCode(item.icdo_code) || item.icdo_code?.trim() || '',
        is_active: item.is_active ?? true
    }
    dialog.value = true
}

// Help under the fields of the form
const typedCode = computed(() => cleanIcdoCode(form.value.icdo_code))
const codeError = computed(() => activeTab.value === 'diagnoses' && !!form.value.icdo_code?.trim() && !typedCode.value
    ? 'Chưa đúng dạng. Mã gồm 4 hoặc 5 ký tự, dấu / và 1 số, ví dụ 8010/3.' : '')
// Offered only when it is a real code and would not replace an ICD-O-4 code by an older one.
const codeInTypedName = computed(() => {
    const inName = diagnosisParts(form.value.name).icdo
    return unknownCode(inName) || isDetailedCode(typedCode.value) ? '' : inName
})
const codeHint = computed(() => {
    if (!typedCode.value) return ''
    if (unknownCode(typedCode.value)) return 'Không có trong bảng ICD-O, hãy kiểm tra lại.'
    return (codeTerms.value && icdoTermOf(codeTerms.value, typedCode.value)) ?? ''
})
const storedCodeText = computed(() => {
    const stored = editingItem.value?.icdo_code
    return stored && typedCode.value && stored !== typedCode.value ? stored : ''
})
const groupHint = computed(() => {
    if (activeTab.value !== 'organs' || !form.value.name.trim()) return ''
    const group = libraryGroupOf(form.value.name).title
    const before = isEditing.value ? libraryGroupOf(editingItem.value.name).title : group
    return before === group ? `Nhóm ở Thư viện: ${group}`
        : `Đổi tên này sẽ chuyển cơ quan từ nhóm "${before}" sang nhóm "${group}" ở Thư viện.`
})
const nameHint = computed(() => activeTab.value === 'diagnoses' && form.value.name.trim().length > 120
    ? 'Tên khá dài. Nên chỉ ghi tên bệnh, phần nhận xét để ở mô tả hoặc ghi chú của ca.' : groupHint.value)

// The database skips rows that the account may not change and reports no error.
const notChanged = 'Không có gì thay đổi. Mục này không còn tồn tại hoặc bạn không có quyền.'

// Save item
const saveItem = async () => {
    const name = form.value.name.trim()
    if (!name || codeError.value) return

    const nameChanged = !isEditing.value || !isSameCatalogName(editingItem.value.name, name)
    const duplicate = nameChanged && currentItems.value.find((item: any) =>
        item.id !== editingItem.value?.id && isSameCatalogName(item.name, name)
    )
    if (duplicate && !confirm(`Đã có mục "${duplicate.name}" (ID ${duplicate.id}). Vẫn lưu thêm một mục trùng tên?`)) return

    saving.value = true
    try {
        const data: any = { name }

        // Send empty fields as null so that clearing one also clears it in the database.
        if (activeTab.value === 'diagnoses') {
            data.icdo_code = typedCode.value || null
        }
        if (activeTab.value === 'organs') {
            data.is_active = form.value.is_active
        }

        if (isEditing.value) {
            // Update
            const { data: updated, error } = await supabase
                .from(tableName.value)
                .update(data)
                .eq('id', editingItem.value.id)
                .select('id')
            if (error) throw error
            if (!updated?.length) throw new Error(notChanged)
        } else {
            // Insert
            const { error } = await supabase
                .from(tableName.value)
                .insert(data)
            if (error) throw error
        }

        // Reload data
        await loadAll()
        dialog.value = false
    } catch (e: any) {
        console.error('Error saving:', e)
        alert(e.code === '23505' ? `Đã có mục tên "${name}".` : e.message || 'Lỗi khi lưu')
    } finally {
        saving.value = false
    }
}

// Delete item
const usedBy = {
    organs: ['case_versions', 'organ_id'],
    diagnoses: ['case_versions', 'diagnosis_id'],
    tags: ['case_version_tags', 'tag_id'],
} as const
const deleteItem = async (item: any) => {
    try {
        // Ask the database again: the counts on the page may be old.
        const [table, column] = usedBy[activeTab.value]
        const { count, error: countError } = await supabase
            .from(table)
            .select(column, { count: 'exact', head: true })
            .eq(column, item.id)
        if (countError) throw countError
        if (count) {
            alert(`Không xóa được "${item.name}" vì đang có ca bệnh sử dụng.`)
            return
        }
        if (!confirm(`Bạn có chắc muốn xóa "${item.name}"?`)) return

        const { data: deleted, error } = await supabase
            .from(tableName.value)
            .delete()
            .eq('id', item.id)
            .select('id')
        if (error) throw error
        if (!deleted?.length) throw new Error(notChanged)
        await loadAll()
    } catch (e: any) {
        console.error('Error deleting:', e)
        alert(e.code === '23503'
            ? `Không xóa được "${item.name}" vì đang có dữ liệu khác sử dụng.`
            : e.message || 'Lỗi khi xóa')
    }
}

const dialogTitle = computed(() => {
    const tabLabel = tabItems.find(t => t.value === activeTab.value)?.label || 'mục'
    return isEditing.value ? `Sửa ${tabLabel}` : `Thêm ${tabLabel}`
})
</script>

<template>
    <div>
        <!-- Header -->
        <div class="page-header mb-6">
            <div>
                <h2 class="page-title">Quản lý Danh mục</h2>
                <p class="page-subtitle">Thêm, sửa, xóa các danh mục: Cơ quan, Chẩn đoán, Thẻ</p>
            </div>
        </div>

        <!-- Tabs -->
        <v-card elevation="0" class="main-card">
            <v-tabs v-model="activeTab" color="primary" class="border-b">
                <v-tab v-for="tab in tabItems" :key="tab.value" :value="tab.value">
                    <v-icon start size="18">{{ tab.icon }}</v-icon>
                    {{ tab.label }}
                    <v-chip size="x-small" class="ml-2" variant="tonal">
                        {{ tab.value === 'organs' ? organs?.length : tab.value === 'diagnoses' ? diagnoses?.length :
                            tags?.length }}
                    </v-chip>
                </v-tab>
            </v-tabs>

            <v-card-text>
                <!-- Toolbar -->
                <div class="toolbar mb-4">
                    <v-text-field v-model="searchKeyword" placeholder="Tìm theo tên, mã, ID"
                        prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details clearable
                        class="search-input" />
                    <v-btn v-if="canManageCatalogs" color="primary" prepend-icon="mdi-plus" @click="openCreateDialog">
                        Thêm mới
                    </v-btn>
                    <v-btn variant="tonal" prepend-icon="mdi-refresh" @click="refresh" :loading="loading">
                        Làm mới
                    </v-btn>
                    <v-btn-toggle v-model="show" mandatory density="compact" variant="outlined" color="primary"
                        class="view-toggle" aria-label="Lọc danh mục">
                        <v-btn v-for="option in viewOptions" :key="option.value" :value="option.value" size="small">
                            {{ option.label }}
                        </v-btn>
                    </v-btn-toggle>
                </div>

                <v-alert v-if="loadError" type="error" variant="tonal" class="mb-4" role="alert">
                    Không tải được danh mục. Bấm "Làm mới" để thử lại.
                </v-alert>

                <!-- Content -->
                <div v-if="loading" class="text-center py-12">
                    <v-progress-circular indeterminate color="primary" />
                </div>

                <v-table v-else hover>
                    <thead>
                        <tr>
                            <th>STT</th>
                            <th>Tên</th>
                            <th v-if="activeTab === 'diagnoses'">Mã ICD-O</th>
                            <th v-if="activeTab === 'organs'">Nhóm ở Thư viện</th>
                            <th v-if="activeTab === 'organs'">Trạng thái</th>
                            <th class="text-right text-no-wrap">Số ca</th>
                            <th class="text-right">Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="(item, index) in paginatedItems" :key="item.id">
                            <td>
                                <span class="row-number">{{ rowNumber(index) }}</span>
                            </td>
                            <td>{{ item.name }}</td>
                            <td v-if="activeTab === 'diagnoses'">
                                <code v-if="codeViews.get(item.id)?.code">{{ codeViews.get(item.id)?.code }}</code>
                                <span v-else class="text-grey-darken-2">-</span>
                                <div v-for="note in codeViews.get(item.id)?.notes" :key="note" class="code-note">{{ note }}</div>
                            </td>
                            <td v-if="activeTab === 'organs'">{{ libraryGroupOf(item.name).title }}</td>
                            <td v-if="activeTab === 'organs'">
                                <v-chip :color="item.is_active ? 'success' : 'blue-grey-darken-2'" size="small" variant="tonal">
                                    {{ item.is_active ? 'Đang dùng' : 'Đã tắt' }}
                                </v-chip>
                            </td>
                            <td class="text-right">{{ usageOf(item) ?? '-' }}</td>
                            <td class="text-right text-no-wrap">
                                <v-btn v-if="canManageCatalogs" icon variant="text" size="small" color="primary" :aria-label="`Sửa ${item.name}`"
                                    @click="openEditDialog(item)">
                                    <v-icon>mdi-pencil</v-icon>
                                    <v-tooltip activator="parent">Sửa</v-tooltip>
                                </v-btn>
                                <v-btn v-if="isAdmin" icon variant="text" size="small" color="error" :aria-label="`Xóa ${item.name}`"
                                    @click="deleteItem(item)">
                                    <v-icon>mdi-delete</v-icon>
                                    <v-tooltip activator="parent">Xóa</v-tooltip>
                                </v-btn>
                            </td>
                        </tr>
                        <tr v-if="filteredItems.length === 0">
                            <td :colspan="activeTab === 'tags' ? 4 : activeTab === 'diagnoses' ? 5 : 6"
                                class="text-center py-8 text-grey-darken-2">
                                {{ searchKeyword || show !== 'all' ? 'Không tìm thấy mục nào' : 'Chưa có dữ liệu' }}
                            </td>
                        </tr>
                    </tbody>
                </v-table>

                <!-- Pagination Bar -->
                <div class="pagination-bar" v-if="filteredItems.length > 0">
                    <div class="pagination-info">
                        Hiển thị <strong>{{ pageFrom }}–{{ pageTo }}</strong> / <strong>{{ filteredItems.length }}</strong> bản ghi
                    </div>
                    <div class="pagination-controls">
                        <v-btn icon variant="text" size="small" :disabled="currentPage === 1"
                            aria-label="Trang đầu" @click="currentPage = 1">
                            <v-icon>mdi-page-first</v-icon>
                            <v-tooltip activator="parent">Trang đầu</v-tooltip>
                        </v-btn>
                        <v-btn icon variant="text" size="small" :disabled="currentPage === 1"
                            aria-label="Trang trước" @click="currentPage--">
                            <v-icon>mdi-chevron-left</v-icon>
                        </v-btn>
                        <span class="page-indicator">Trang {{ currentPage }} / {{ totalPages }}</span>
                        <v-btn icon variant="text" size="small" :disabled="currentPage === totalPages"
                            aria-label="Trang sau" @click="currentPage++">
                            <v-icon>mdi-chevron-right</v-icon>
                        </v-btn>
                        <v-btn icon variant="text" size="small" :disabled="currentPage === totalPages"
                            aria-label="Trang cuối" @click="currentPage = totalPages">
                            <v-icon>mdi-page-last</v-icon>
                            <v-tooltip activator="parent">Trang cuối</v-tooltip>
                        </v-btn>
                    </div>
                    <div class="pagination-size">
                        <span class="size-label">Số dòng/trang:</span>
                        <v-btn-toggle v-model="pageSize" mandatory density="compact" variant="outlined" color="primary">
                            <v-btn v-for="opt in pageSizeOptions" :key="opt" :value="opt" size="small">
                                {{ opt }}
                            </v-btn>
                        </v-btn-toggle>
                    </div>
                </div>
            </v-card-text>
        </v-card>

        <!-- Edit/Create Dialog -->
        <v-dialog v-model="dialog" max-width="500">
            <v-card>
                <v-card-title class="dialog-title">
                    {{ dialogTitle }}
                </v-card-title>
                <v-card-text>
                    <v-form @submit.prevent="saveItem">
                        <v-text-field v-model="form.name" label="Tên *" variant="outlined" density="comfortable"
                            autofocus :rules="[v => !!v || 'Tên là bắt buộc']" :hint="nameHint" persistent-hint />

                        <template v-if="activeTab === 'diagnoses'">
                            <v-text-field v-model="form.icdo_code" label="Mã ICD-O" class="mt-3"
                                variant="outlined" density="comfortable" placeholder="VD: 8010/3"
                                :error-messages="codeError" :hint="codeHint" persistent-hint />
                            <p v-if="storedCodeText" class="form-note">
                                Dữ liệu đang ghi "{{ storedCodeText }}". Khi lưu sẽ ghi lại thành {{ typedCode }}.
                            </p>
                            <v-btn v-if="codeInTypedName && codeInTypedName !== typedCode" variant="tonal" size="small"
                                class="mt-2" @click="form.icdo_code = codeInTypedName">
                                Dùng mã trong tên: {{ codeInTypedName }}
                            </v-btn>
                        </template>

                        <v-switch v-if="activeTab === 'organs'" v-model="form.is_active" label="Cho chọn khi nhập ca"
                            color="success" class="mt-3" persistent-hint
                            hint="Khi tắt, cơ quan không còn trong danh sách chọn lúc tạo hoặc sửa ca. Các ca cũ giữ nguyên và vẫn tìm được ở Thư viện." />
                    </v-form>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <v-btn variant="text" @click="dialog = false">Hủy</v-btn>
                    <v-btn color="primary" variant="flat" :loading="saving" @click="saveItem">
                        {{ isEditing ? 'Cập nhật' : 'Thêm' }}
                    </v-btn>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>

<style scoped>
.page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.page-title {
    font-family: 'Crimson Pro', serif;
    font-size: 1.5rem;
    font-weight: 600;
    color: #1a365d;
    margin: 0;
}

.page-subtitle {
    font-size: 0.9rem;
    color: #666;
    margin: 0.25rem 0 0;
}

.main-card {
    border-radius: 12px;
    border: 1px solid #e5e7eb;
}

.border-b {
    border-bottom: 1px solid #e5e7eb;
}

.toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: center;
}

.search-input {
    flex: 1 1 240px;
    max-width: 300px;
}

.row-number {
    min-width: 2rem;
    display: inline-flex;
    justify-content: center;
    color: #27465a;
    font-size: 0.85rem;
    font-weight: 700;
}

.dialog-title {
    font-family: 'Crimson Pro', serif;
    border-bottom: 1px solid #e5e7eb;
}

.view-toggle {
    max-width: 100%;
    overflow-x: auto;
}

.code-note {
    color: #9a3412;
    font-size: 0.8rem;
}

.form-note {
    margin: 0.5rem 0 0;
    color: #555;
    font-size: 0.85rem;
}

/* Pagination */
.pagination-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border-top: 1px solid #e5e7eb;
    background: #f8f9fa;
    border-radius: 0 0 12px 12px;
}

.pagination-info {
    font-size: 0.85rem;
    color: #555;
    min-width: 160px;
}

.pagination-controls {
    display: flex;
    align-items: center;
    gap: 0.25rem;
}

.page-indicator {
    font-size: 0.875rem;
    font-weight: 500;
    color: #1a365d;
    min-width: 100px;
    text-align: center;
}

.pagination-size {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.size-label {
    font-size: 0.85rem;
    color: #555;
    white-space: nowrap;
}
</style>
