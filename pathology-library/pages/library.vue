<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed, nextTick } from "vue";
import { diagnosisParts } from "~/utils/diagnosisTitle";
import { useCases } from "~/composables/useCases";
import { useCatalogs } from "~/composables/useCatalogs";
import { useVietnameseFilter } from "~/composables/useVietnameseFilter";

definePageMeta({ layout: "library", middleware: "auth" });

const { vietnameseFilter } = useVietnameseFilter();
const { english, label, tr } = useLibraryLanguage();

const route = useRoute();
const router = useRouter();
const embedded = computed(() => route.query.embed === "1");
const casePath = (versionId: string) => `/cases/${versionId}${embedded.value ? "?embed=1" : ""}`;
const { search, count, latestPublished } = useCases();
const { organs, diagnoses, tags, loadAll } = useCatalogs();
const supabase = useSupabaseClient();

// Search state
const keyword = ref("");
const selectedOrgans = ref<number[]>([]);
const selectedDiagnosis = ref<number | null>(null);
const selectedTag = ref<number | null>(null);
const rows = ref<any[]>([]);
const loading = ref(false);
const showResults = ref(false);
const loadingMore = ref(false);
const hasMore = ref(false);
const loadMoreError = ref(false);
const browseAll = ref(false);
const searchError = ref(false);
const catalogError = ref(false);
const pageSize = 50;
let nextOffset = 0;
let searchRequest = 0;

const totalCases = ref<number | null>(null);
let debounceTimer: ReturnType<typeof setTimeout> | undefined;

// The search lives in the address, so Back, reload and "Quay lại danh sách" keep it.
const libraryReturn = useState("library-return", () => "/library");
const openedCase = useState<{ path: string; versionId: string; loaded: number } | null>("library-opened-case", () => null);
const queryIds = (value: unknown) => String(value ?? "").split(",").map(Number).filter(id => Number.isInteger(id) && id > 0);
const searchQuery = (): Record<string, string> => ({
  ...(keyword.value?.trim() && { q: keyword.value.trim() }),
  ...(selectedOrgans.value.length && { organs: selectedOrgans.value.join(",") }),
  ...(selectedDiagnosis.value && { diagnosis: String(selectedDiagnosis.value) }),
  ...(selectedTag.value && { tag: String(selectedTag.value) }),
  ...(browseAll.value && { all: "1" }),
});
const addressMatchesSearch = () => {
  const current = searchQuery();
  return ["q", "organs", "diagnosis", "tag", "all"].every(key => (route.query[key] ?? "") === (current[key] ?? ""));
};
const writeAddress = async () => {
  if (route.path !== "/library") return;
  if (!addressMatchesSearch()) {
    await router.replace({ path: "/library", query: { ...(embedded.value && { embed: "1" }), ...searchQuery() } });
  }
  libraryReturn.value = route.fullPath;
};
const readAddress = () => {
  const { q, organs: organIds, diagnosis, tag, all } = route.query;
  keyword.value = typeof q === "string" ? q : "";
  selectedOrgans.value = queryIds(organIds);
  selectedDiagnosis.value = queryIds(diagnosis)[0] ?? null;
  selectedTag.value = queryIds(tag)[0] ?? null;
  browseAll.value = all === "1";
};
const rememberCase = (versionId: string) => {
  openedCase.value = { path: route.fullPath, versionId, loaded: rows.value.length };
};
const restoreSearch = async () => {
  readAddress();
  libraryReturn.value = route.fullPath;
  await nextTick();
  await performSearch();
  if (!showResults.value) return;
  const opened = openedCase.value?.path === route.fullPath ? openedCase.value : null;
  openedCase.value = null;
  while (opened && rows.value.length < opened.loaded && hasMore.value && !loadMoreError.value) await loadMore();
  await nextTick();
  const card = opened && document.getElementById(`case-${opened.versionId}`);
  if (card) card.scrollIntoView({ block: "center" });
  else scrollToResults();
};
// Back, or the menu entry, changes the address while this page stays open.
watch(() => route.query, () => {
  if (route.path === "/library" && !addressMatchesSearch()) void restoreSearch();
});

onMounted(async () => {
  void restoreSearch();
  await Promise.all([
    loadAll().then(() => {
      return loadCategoryCounts();
    }).catch(() => { catalogError.value = true; }),
    count({ status: ["published"] }).then(result => {
      totalCases.value = result;
    }).catch(() => { catalogError.value = true; }),
    latestPublished(12).then(result => {
      latestCases.value = result.map((row: any) => ({
        version_id: row.id,
        organ_name: row.organ?.name || tr("Chưa rõ cơ quan"),
        diagnosis_name: row.diagnosis?.name || tr("Chưa có chẩn đoán"),
        updated_at: row.updated_at,
      }));
    }).catch(() => { catalogError.value = true; }),
  ]);
});

onUnmounted(() => {
  clearTimeout(debounceTimer);
  searchRequest++;
});

const hasCriteria = computed(() =>
  browseAll.value ||
  !!keyword.value?.trim() ||
  selectedOrgans.value.length > 0 ||
  !!selectedDiagnosis.value ||
  !!selectedTag.value,
);

const fetchPage = async (offset: number) => await search({
  keyword: keyword.value?.trim() ?? "",
  organIds: selectedOrgans.value.length ? selectedOrgans.value : undefined,
  diagnosisIds: selectedDiagnosis.value ? [selectedDiagnosis.value] : undefined,
  tagIds: selectedTag.value ? [selectedTag.value] : undefined,
  status: ["published"],
  limit: pageSize,
  offset,
}) || [];

const loadMissingNames = async (results: any[]) => {
  const missingOrganIds = [...new Set<number>(results.map((row: any) => row.organ_id).filter(Boolean))]
    .filter(id => !organs.value.some(organ => organ.id === id));
  const missingDiagnosisIds = [...new Set<number>(results.map((row: any) => row.diagnosis_id).filter(Boolean))]
    .filter(id => !diagnoses.value.some(diagnosis => diagnosis.id === id));

  const [organResult, diagnosisResult] = await Promise.all([
    missingOrganIds.length ? supabase.from("organs").select("id, name").in("id", missingOrganIds) : null,
    missingDiagnosisIds.length ? supabase.from("diagnoses").select("id, name").in("id", missingDiagnosisIds) : null,
  ]);
  if (organResult?.data) organs.value.push(...organResult.data.filter((item: any) => !organs.value.some(existing => existing.id === item.id)));
  if (diagnosisResult?.data) diagnoses.value.push(...diagnosisResult.data.filter((item: any) => !diagnoses.value.some(existing => existing.id === item.id)));
};

const performSearch = async () => {
  clearTimeout(debounceTimer);
  const request = ++searchRequest;
  searchError.value = false;
  loadMoreError.value = false;
  loadingMore.value = false;
  hasMore.value = false;
  void writeAddress();
  if (!hasCriteria.value) {
    rows.value = [];
    showResults.value = false;
    loading.value = false;
    return;
  }

  loading.value = true;
  showResults.value = true;
  try {
    const results = await fetchPage(0);
    if (request !== searchRequest) return;
    await loadMissingNames(results);
    if (request !== searchRequest) return;
    rows.value = results;
    nextOffset = results.length;
    hasMore.value = results.length === pageSize;
  } catch {
    if (request !== searchRequest) return;
    rows.value = [];
    searchError.value = true;
  } finally {
    if (request === searchRequest) loading.value = false;
  }
};

const loadMore = async () => {
  if (loadingMore.value || !hasMore.value) return;
  const request = searchRequest;
  loadingMore.value = true;
  loadMoreError.value = false;
  try {
    const results = await fetchPage(nextOffset);
    if (request !== searchRequest) return;
    await loadMissingNames(results);
    if (request !== searchRequest) return;
    const known = new Set(rows.value.map(row => row.version_id));
    rows.value.push(...results.filter((row: any) => !known.has(row.version_id)));
    nextOffset += results.length;
    hasMore.value = results.length === pageSize;
  } catch {
    if (request === searchRequest) loadMoreError.value = true;
  } finally {
    if (request === searchRequest) loadingMore.value = false;
  }
};

// The results sit under the search box. Move there only when they are off screen.
const scrollToResults = () => {
  nextTick(() => {
    const top = document.getElementById("results")?.getBoundingClientRect().top;
    if (top === undefined || (top > 70 && top < window.innerHeight * 0.6)) return;
    document.getElementById("results")!.scrollIntoView({ block: "start" });
  });
};

const handleQuickSearch = async () => {
  await performSearch();
  if (showResults.value) scrollToResults();
};

const showAllCases = async () => {
  clearFilters();
  browseAll.value = true;
  await nextTick();
  await handleQuickSearch();
};

const showCategory = async (index: number) => {
  const ids = categoryOrganIds(featuredCategories[index]!.organs);
  if (!ids.length) return;
  clearFilters();
  selectedOrgans.value = ids;
  await nextTick();
  await handleQuickSearch();
};

watch([keyword, selectedOrgans, selectedDiagnosis, selectedTag], () => {
  clearTimeout(debounceTimer);
  searchRequest++;
  if (!hasCriteria.value) {
    void performSearch();
    return;
  }
  loading.value = true;
  debounceTimer = setTimeout(() => {
    performSearch();
  }, 400);
});

const clearFilters = () => {
  keyword.value = "";
  browseAll.value = false;
  selectedOrgans.value = [];
  selectedDiagnosis.value = null;
  selectedTag.value = null;
  searchRequest++;
  rows.value = [];
  hasMore.value = false;
  loading.value = false;
  showResults.value = false;
};

// The organ group that the current organ filter stands for, if any.
const activeCategory = computed(() => {
  const chosen = [...selectedOrgans.value].sort().join();
  return chosen ? featuredCategories.findIndex(category => categoryOrganIds(category.organs).sort().join() === chosen) : -1;
});
// Totals are counted for the whole library and per organ group, not per search.
const knownTotal = computed(() => {
  if (keyword.value?.trim() || selectedDiagnosis.value || selectedTag.value) return null;
  if (activeCategory.value >= 0) return categoryCounts.value[activeCategory.value];
  return selectedOrgans.value.length ? null : totalCases.value;
});
const resultHeading = computed(() => {
  const term = keyword.value?.trim();
  const organ = activeCategory.value >= 0
    ? tr(featuredCategories[activeCategory.value]!.title)
    : selectedOrgans.value.length === 1 ? getOrganName(selectedOrgans.value[0]) : "";
  if (term) return organ ? `“${term}”, ${organ}` : `“${term}”`;
  if (organ) return organ;
  return hasCriteria.value && !browseAll.value ? tr("Kết quả lọc") : tr("Tất cả ca");
});

const resultCountLabel = computed(() => {
  if (loading.value) return tr("Đang tìm…");
  if (searchError.value) return tr("Lỗi tải");
  const shown = rows.value.length;
  if (!hasMore.value) return label(`${shown} ca`, `${shown} cases`);
  const total = knownTotal.value;
  return total
    ? label(`Đang hiện ${shown} trong ${total.toLocaleString("vi-VN")} ca`, `Showing ${shown} of ${total.toLocaleString("en")} cases`)
    : label(`Đang hiện ${shown} ca, còn nữa`, `Showing ${shown} cases, more available`);
});

const getOrganName = (rowOrId: any) => {
  if (!rowOrId) return "N/A";
  const id = typeof rowOrId === "object" ? rowOrId.organ_id : rowOrId;
  if (typeof rowOrId === "object") {
    if (rowOrId.organ_name) return rowOrId.organ_name;
    if (rowOrId.organ?.name) return rowOrId.organ.name;
    if (rowOrId.organs?.name) return rowOrId.organs.name;
  }
  return organs.value?.find((o: any) => o.id === id)?.name || id || "N/A";
};

const getDiagnosisName = (rowOrId: any) => {
  if (!rowOrId) return "N/A";
  const id = typeof rowOrId === "object" ? rowOrId.diagnosis_id : rowOrId;
  if (typeof rowOrId === "object") {
    if (rowOrId.diagnosis_name) return rowOrId.diagnosis_name;
    if (rowOrId.diagnosis?.name) return rowOrId.diagnosis.name;
    if (rowOrId.diagnoses?.name) return rowOrId.diagnoses.name;
  }
  return diagnoses.value?.find((d: any) => d.id === id)?.name || id || "N/A";
};

const parts = (row: any) => diagnosisParts(getDiagnosisName(row));
const listedRows = computed(() => (showResults.value ? rows.value : latestCases.value));

// Preview dialog
const previewDialog = ref(false);
const previewCase = ref<any>(null);
const copiedField = ref("");
const previewNoteError = ref(false);
let previewRequest = 0;

const openPreview = async (row: any) => {
  const request = ++previewRequest;
  previewCase.value = { ...row };
  previewDialog.value = true;
  previewNoteError.value = false;
  copiedField.value = "";

  try {
    const { data, error } = await supabase
      .from("case_versions")
      .select("note, microscopic_description")
      .eq("id", row.version_id)
      .single();
    if (error) throw error;
    if (request === previewRequest) Object.assign(previewCase.value, data);
  } catch {
    if (request === previewRequest) previewNoteError.value = true;
  }
};

const copyText = async (text: string, field: string) => {
  try {
    await navigator.clipboard.writeText(text);
    copiedField.value = field;
    setTimeout(() => {
      copiedField.value = "";
    }, 2000);
  } catch (e) {
    // Fallback
    const textarea = document.createElement("textarea");
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
    copiedField.value = field;
    setTimeout(() => {
      copiedField.value = "";
    }, 2000);
  }
};

// Each card groups organs by their name in the organs catalog. A card without
// names takes every organ that no other card lists, so no case is left out.
const featuredCategories = [
  {
    icon: "mdi-heart-pulse",
    title: "Tim mạch",
    organs: ["Tim"],
  },
  {
    icon: "mdi-lungs",
    title: "Hô hấp",
    organs: ["Phế quản - Phổi"],
  },
  {
    icon: "mdi-stomach",
    title: "Tiêu hóa",
    organs: ["Thực quản", "Dạ dày", "Đại tràng", "Tiêu hoá chung", "Gan - Mật", "Tuyến tuỵ"],
  },
  {
    icon: "mdi-brain",
    title: "Thần kinh",
    organs: ["Thần kinh trung ương"],
  },
  {
    icon: "mdi-bone",
    title: "Cơ xương khớp",
    organs: ["Xương", "Sụn", "Mô mềm"],
  },
  {
    icon: "mdi-water",
    title: "Tiết niệu - Nam khoa",
    organs: ["Thận - Niệu quản", "Sinh thiết thận", "Bàng quang", "Tuyến tiền liệt", "Tinh hoàn", "Dương vật"],
  },
  {
    icon: "mdi-ribbon",
    title: "Vú - Phụ khoa",
    organs: ["Tuyến vú", "Tử cung", "Buồng trứng", "Âm hộ - Âm đạo"],
  },
  {
    icon: "mdi-hand-back-left-outline",
    title: "Da",
    organs: ["Da & TP phụ thuộc"],
  },
  {
    icon: "mdi-ear-hearing",
    title: "Đầu cổ - Mắt",
    organs: ["Tai mũi họng", "Răng hàm mặt", "Tuyến nước bọt", "Mắt"],
  },
  {
    icon: "mdi-butterfly-outline",
    title: "Nội tiết",
    organs: ["Tuyến giáp", "Tuyến thượng thận", "Tuyến yên"],
  },
  {
    icon: "mdi-blood-bag",
    title: "Hạch - Lách - Ức",
    organs: ["Hạch", "Lách", "Tuyến ức"],
  },
  {
    icon: "mdi-dots-horizontal",
    title: "Khác",
    organs: [],
  },
];

const listedOrgans = new Set(featuredCategories.flatMap(category => category.organs));
const categoryOrganIds = (names: string[]) =>
  organs.value
    .filter(organ => names.length ? names.includes(organ.name) : !listedOrgans.has(organ.name))
    .map(organ => organ.id as number);

const categoryCounts = ref<(number | null)[]>(featuredCategories.map(() => null));
const loadCategoryCounts = async () => {
  categoryCounts.value = await Promise.all(featuredCategories.map((category) => {
    const organIds = categoryOrganIds(category.organs);
    return organIds.length ? count({ status: ["published"], organIds }) : null;
  }));
};

const latestCases = ref<any[]>([]);
</script>

<template>
  <div class="library-page">
    <PageHeader
      :title="tr('Thư viện ca bệnh')"
      :description="totalCases
        ? label(`${totalCases.toLocaleString('vi-VN')} ca đã công bố, kèm mô tả vi thể và kết luận.`, `${totalCases.toLocaleString('en')} published cases with microscopic description and conclusion.`)
        : tr('Ca đã công bố, kèm mô tả vi thể và kết luận.')"
    >
      <form class="library-search" role="search" @submit.prevent="handleQuickSearch">
        <v-text-field
          v-model="keyword"
          :label="tr('Tên bệnh hoặc mô tả vi thể')"
          :placeholder="tr('Gõ không dấu vẫn tìm được')"
          prepend-inner-icon="mdi-magnify"
          class="keyword-field"
          hide-details
          clearable
        />
        <v-autocomplete
          v-model="selectedOrgans"
          multiple
          chips
          closable-chips
          :items="organs"
          item-title="name"
          item-value="id"
          :label="tr('Cơ quan')"
          variant="outlined"
          density="comfortable"
          hide-details
          clearable
          :custom-filter="vietnameseFilter"
        />
        <v-autocomplete
          v-model="selectedDiagnosis"
          :items="diagnoses"
          item-title="name"
          item-value="id"
          :label="tr('Chẩn đoán')"
          variant="outlined"
          density="comfortable"
          hide-details
          clearable
          :custom-filter="vietnameseFilter"
        />
        <v-btn type="submit" color="primary" size="large" :loading="loading">{{ tr('Tìm') }}</v-btn>
      </form>
    </PageHeader>

    <div class="library-body">
      <nav class="organ-list" :class="{ searching: hasCriteria }" :aria-label="tr('Cơ quan')">
        <h2>{{ tr('Cơ quan') }}</h2>
        <ul>
          <li>
            <button type="button" :class="{ active: browseAll && !selectedOrgans.length }" @click="showAllCases">
              <v-icon size="19">mdi-view-list-outline</v-icon>
              <span>{{ tr('Tất cả ca') }}</span>
              <small>{{ totalCases ?? "–" }}</small>
            </button>
          </li>
          <li v-for="(category, index) in featuredCategories" :key="category.title">
            <button type="button" :class="{ active: activeCategory === index }" :aria-pressed="activeCategory === index" @click="showCategory(index)">
              <v-icon size="19">{{ category.icon }}</v-icon>
              <span>{{ tr(category.title) }}</span>
              <small>{{ categoryCounts[index] ?? "–" }}</small>
            </button>
          </li>
        </ul>
      </nav>

      <section id="results" class="results" aria-live="polite">
        <v-alert v-if="catalogError" type="warning" variant="tonal" density="compact" class="mb-4">
          {{ tr('Một phần danh mục hoặc thống kê chưa tải được. Bạn vẫn có thể thử tìm theo từ khóa.') }}
        </v-alert>

        <header class="results-header">
          <h2>{{ showResults ? resultHeading : tr('Ca mới cập nhật') }}</h2>
          <span v-if="showResults">{{ resultCountLabel }}</span>
          <v-btn v-if="hasCriteria" variant="text" size="small" color="primary" prepend-icon="mdi-close" @click="clearFilters">
            {{ tr('Xóa bộ lọc') }}
          </v-btn>
        </header>
        <v-progress-linear v-if="loading" indeterminate color="primary" :aria-label="tr('Đang tìm ca bệnh')" />

        <v-alert v-if="!loading && searchError" type="error" variant="tonal" role="alert">
          {{ tr('Không thể tải kết quả tìm kiếm.') }}
          <v-btn variant="text" @click="performSearch">{{ tr('Thử lại') }}</v-btn>
        </v-alert>

        <ul v-if="!loading && !searchError && listedRows.length" class="case-list">
          <li v-for="row in listedRows" :id="`case-${row.version_id}`" :key="row.version_id || row.id">
            <div class="case-text">
              <h3>
                <NuxtLink :to="casePath(row.version_id)" @click="rememberCase(row.version_id)">
                  {{ english && parts(row).english ? parts(row).english : parts(row).name }}
                </NuxtLink>
              </h3>
              <p v-if="parts(row).english" class="case-english">{{ english ? parts(row).name : parts(row).english }}</p>
              <p v-if="row.microscopic_description" class="case-excerpt">{{ row.microscopic_description.slice(0, 320) }}</p>
              <p class="case-meta">
                <span><v-icon size="16">mdi-map-marker-outline</v-icon>{{ getOrganName(row) }}</span>
                <span v-if="parts(row).icdo"><v-icon size="16">mdi-code-tags</v-icon>ICD-O {{ parts(row).icdo }}</span>
                <span v-if="!showResults && row.updated_at"><v-icon size="16">mdi-calendar-outline</v-icon>{{ new Date(row.updated_at).toLocaleDateString('vi-VN') }}</span>
              </p>
            </div>
            <v-btn variant="outlined" color="primary" size="small" @click="openPreview(row)">{{ tr('Xem nhanh') }}</v-btn>
          </li>
        </ul>

        <div v-if="showResults && !loading && hasMore" class="more-cases">
          <v-alert v-if="loadMoreError" type="error" variant="tonal" role="alert" class="mb-4">
            {{ tr('Không tải thêm được kết quả. Vui lòng thử lại.') }}
          </v-alert>
          <v-btn color="primary" variant="outlined" size="large" :loading="loadingMore" @click="loadMore">
            {{ tr('Xem thêm ca') }}
          </v-btn>
        </div>

        <div v-if="showResults && !loading && !searchError && rows.length === 0" class="empty-state">
          <h3>{{ tr('Không có ca nào khớp') }}</h3>
          <p>{{ tr('Thử từ khóa ngắn hơn, bỏ bớt bộ lọc, hoặc tìm trong các kho khác.') }}</p>
          <v-btn variant="outlined" color="primary" @click="clearFilters">{{ tr('Xóa bộ lọc') }}</v-btn>
          <v-btn v-if="keyword?.trim() && !embedded" variant="text" color="primary" :to="{ path: '/search', query: { q: keyword.trim() } }">
            {{ tr('Tìm trong mọi kho') }}
          </v-btn>
        </div>
      </section>
    </div>

  <!-- Quick Preview Dialog -->
  <v-dialog v-model="previewDialog" max-width="700" scrollable>
    <v-card v-if="previewCase" class="preview-dialog">
      <v-card-title class="preview-title">
        <div class="d-flex align-center gap-2">
          <span>{{ tr('Xem nhanh') }}</span>
        </div>
        <v-btn
          icon
          variant="text"
          size="small"
          @click="previewDialog = false"
        >
          <v-icon>mdi-close</v-icon>
        </v-btn>
      </v-card-title>

      <v-card-text class="pa-6">
        <!-- Organ -->
        <div class="d-flex flex-wrap gap-2 mb-5 justify-space-between">
          <v-chip color="teal-darken-3" variant="tonal" size="small">
            <v-icon start size="14">mdi-human</v-icon>
            {{ getOrganName(previewCase) }}
          </v-chip>
        </div>

        <!-- Diagnosis -->
        <div class="preview-section">
          <div class="preview-section-header">
            <div class="preview-label">
              <v-icon size="16" class="mr-1">mdi-stethoscope</v-icon>
              {{ tr('Chẩn đoán') }}
            </div>
            <v-btn
              size="x-small"
              variant="tonal"
              :color="copiedField === 'diagnosis' ? 'success' : 'primary'"
              @click="copyText(getDiagnosisName(previewCase), 'diagnosis')"
            >
              <v-icon start size="14">
                {{
                  copiedField === "diagnosis"
                    ? "mdi-check"
                    : "mdi-content-copy"
                }}
              </v-icon>
              {{ copiedField === "diagnosis" ? tr('Đã sao chép') : tr('Sao chép') }}
            </v-btn>
          </div>
          <div class="preview-content">
            {{ getDiagnosisName(previewCase) }}
          </div>
        </div>

        <!-- Microscopic Description -->
        <div class="preview-section">
          <div class="preview-section-header">
            <div class="preview-label">
              <v-icon size="16" class="mr-1">mdi-microscope</v-icon>
              {{ tr('Mô tả vi thể') }}
            </div>
            <v-btn
              size="x-small"
              variant="tonal"
              :color="copiedField === 'description' ? 'success' : 'primary'"
              @click="
                copyText(
                  previewCase.microscopic_description || '',
                  'description',
                )
              "
            >
              <v-icon start size="14">
                {{
                  copiedField === "description"
                    ? "mdi-check"
                    : "mdi-content-copy"
                }}
              </v-icon>
              {{ copiedField === "description" ? tr('Đã sao chép') : tr('Sao chép') }}
            </v-btn>
          </div>
          <div class="preview-content preview-description">
            {{ previewCase.microscopic_description || tr('Không có mô tả') }}
          </div>
        </div>

        <!-- Note -->
        <div class="preview-section">
          <div class="preview-section-header">
            <div class="preview-label">
              <v-icon size="16" class="mr-1">mdi-note</v-icon>
              {{ tr('Ghi chú') }}
            </div>
            <v-btn
              size="x-small"
              variant="tonal"
              :color="copiedField === 'note' ? 'success' : 'primary'"
              @click="copyText(previewCase.note || '', 'note')"
            >
              <v-icon start size="14">
                {{
                  copiedField === "note" ? "mdi-check" : "mdi-content-copy"
                }}
              </v-icon>
              {{ copiedField === "note" ? tr('Đã sao chép') : tr('Sao chép') }}
            </v-btn>
          </div>
          <div class="preview-content preview-description">
            {{ previewNoteError ? tr('Không thể tải ghi chú.') : previewCase.note || tr('Không có ghi chú') }}
          </div>
        </div>
      </v-card-text>

      <v-divider />
      <v-card-actions class="pa-4">
        <v-btn
          variant="tonal"
          size="small"
          :color="copiedField === 'all' ? 'success' : 'secondary'"
          @click="
            copyText(
              `${getDiagnosisName(previewCase)}\n${previewCase.microscopic_description || ''}\n${previewCase.note || ''}`,
              'all',
            )
          "
        >
          <v-icon start size="16">
            {{
              copiedField === "all" ? "mdi-check-all" : "mdi-content-copy"
            }}
          </v-icon>
          {{ copiedField === "all" ? tr('Đã sao chép') : tr('Sao chép tất cả') }}
        </v-btn>
        <v-spacer />
        <v-btn variant="text" @click="previewDialog = false">{{ tr('Đóng') }}</v-btn>
        <NuxtLink :to="casePath(previewCase.version_id)">
          <v-btn
            color="primary"
            variant="flat"
            @click="rememberCase(previewCase.version_id); previewDialog = false"
          >
            <v-icon start>mdi-arrow-right</v-icon>
            {{ tr('Xem chi tiết') }}
          </v-btn>
        </NuxtLink>
      </v-card-actions>
    </v-card>
  </v-dialog>
  </div>
</template>

<style scoped>
.library-search { margin-top: 18px; display: grid; grid-template-columns: minmax(260px, 1.5fr) minmax(200px, 1fr) minmax(200px, 1fr) auto; align-items: center; gap: 10px; }
.library-body { width: min(var(--page-width), 100%); margin: 0 auto; padding: 26px var(--page-gutter) 56px; display: grid; grid-template-columns: 252px minmax(0, 1fr); align-items: start; gap: 40px; }
ul { margin: 0; padding: 0; list-style: none; }

.organ-list { position: sticky; top: 92px; }
.embedded .organ-list { top: 16px; }
.organ-list h2 { margin: 0 0 8px; font-size: 1.15rem; }
.organ-list button { width: 100%; min-height: 40px; padding: 7px 10px; display: grid; grid-template-columns: 20px minmax(0, 1fr) auto; align-items: center; gap: 10px; color: var(--ink); background: transparent; border: 0; border-radius: 5px; font: 500 .95rem/1.35 var(--font-body); text-align: left; cursor: pointer; }
.organ-list button .v-icon { color: var(--teal); }
.organ-list button small { color: var(--ink-muted); font-size: .85rem; font-variant-numeric: tabular-nums; }
.organ-list button:hover { background: #dfe9ed; }
.organ-list button.active { color: #fff; background: #17455c; }
.organ-list button.active .v-icon, .organ-list button.active small { color: #fff; }

.results { min-width: 0; scroll-margin-top: 84px; }
.results-header { min-height: 40px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; }
.results-header h2 { margin: 0; font-size: 1.5rem; line-height: 1.3; overflow-wrap: anywhere; }
.results-header > span { color: var(--ink-muted); font-size: .95rem; }
.results-header .v-btn { align-self: center; margin-left: auto; }

.case-list { background: #fff; border: 1px solid var(--line); border-radius: 8px; }
.case-list li { padding: 18px 22px; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 8px 24px; border-top: 1px solid var(--line); scroll-margin: 90px; }
.case-list li:first-child { border-top: 0; }
.case-list .v-btn { font-size: .875rem; }
.case-list h3 { margin: 0; font: 600 1.0625rem/1.45 var(--font-body); letter-spacing: 0; }
.case-list h3 a { color: var(--ink); }
.case-list h3 a:hover { color: #0b5f73; text-decoration: underline; text-underline-offset: 3px; }
.case-english { margin: 1px 0 0; color: #3b5a69; font-size: .95rem; font-style: italic; line-height: 1.5; }
.case-excerpt { max-width: 92ch; margin: 7px 0 0; display: -webkit-box; overflow: hidden; color: #42555f; font-size: .95rem; line-height: 1.6; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.case-meta { margin: 8px 0 0; display: flex; flex-wrap: wrap; gap: 4px 18px; color: var(--ink-muted); font-size: .875rem; }
.case-meta span { display: inline-flex; align-items: center; gap: 5px; }
.more-cases { padding-top: 24px; text-align: center; }
.empty-state { padding: 36px 24px; background: #fff; border: 1px solid var(--line); border-radius: 8px; }
.empty-state h3 { margin: 0; font-size: 1.3rem; }
.empty-state p { margin: 6px 0 16px; color: var(--ink-muted); }

.preview-title { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); font: 700 1.2rem var(--font-heading); }
.preview-section { margin-bottom: 20px; }
.preview-section-header { padding-bottom: 6px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); }
.preview-label { display: flex; align-items: center; color: var(--ink); font-size: .95rem; font-weight: 600; }
.preview-content { padding: 12px 0 0; color: #22343d; font-size: 1rem; line-height: 1.7; user-select: text; }
.preview-description { white-space: pre-wrap; }

@media (max-width: 1100px) {
  .library-search { grid-template-columns: 1fr 1fr auto; }
  .keyword-field { grid-column: 1 / -1; }
}
@media (max-width: 860px) {
  .library-body { grid-template-columns: minmax(0, 1fr); gap: 20px; }
  .organ-list { position: static; }
  /* While searching, the results come first; the organ filter above does the same job. */
  .organ-list.searching { display: none; }
  .organ-list ul { display: flex; flex-wrap: wrap; gap: 7px; }
  .organ-list button { width: auto; min-height: 38px; grid-template-columns: auto auto; gap: 8px; background: #fff; border: 1px solid var(--line); }
  .organ-list button .v-icon { display: none; }
}
@media (max-width: 560px) {
  .library-search { grid-template-columns: 1fr; }
  .case-list li { padding: 16px; grid-template-columns: minmax(0, 1fr); }
  .case-list li .v-btn { justify-self: start; }
}
</style>
