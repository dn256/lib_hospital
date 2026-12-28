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
const totalOrgans = ref<number | null>(null);
const totalDiagnoses = ref<number | null>(null);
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
      totalOrgans.value = organs.value.length;
      totalDiagnoses.value = diagnoses.value.length;
      return loadCategoryCounts();
    }).catch(() => { catalogError.value = true; }),
    count({ status: ["published"] }).then(result => {
      totalCases.value = result;
    }).catch(() => { catalogError.value = true; }),
    latestPublished(4).then(result => {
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

// The results sit under the search panel. Move there only when they are off screen.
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

const searchFor = async (term: string) => {
  clearFilters();
  keyword.value = term;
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
const caseName = (row: any) => (english.value && parts(row).english) || parts(row).name;

// Preview dialog
const previewDialog = ref(false);
const previewCase = ref<any>(null);
const previewLoading = ref(false);
const previewNoteError = ref(false);
let previewRequest = 0;

const openPreview = async (row: any) => {
  const request = ++previewRequest;
  previewCase.value = { ...row };
  previewDialog.value = true;
  previewNoteError.value = false;
  previewLoading.value = true;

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
  } finally {
    if (request === previewRequest) previewLoading.value = false;
  }
};

// The whole row opens the full text. Selecting text in it, or opening the title
// in a new tab, keeps working as usual.
const openRow = (event: MouseEvent, row: any) => {
  const link = (event.target as HTMLElement).closest("a, button");
  if (event.ctrlKey || event.metaKey || event.shiftKey || (link && !link.matches(".case-title"))) return;
  if (!link && window.getSelection()?.toString()) return;
  event.preventDefault();
  void openPreview(row);
};
const previewText = computed(() => {
  const item = previewCase.value;
  if (!item) return "";
  return [getDiagnosisName(item), item.microscopic_description, item.note]
    .map(text => String(text || "").trim()).filter(Boolean).join("\n");
});

// Each card groups organs by their name in the organs catalog. A card without
// names takes every organ that no other card lists, so no case is left out.
const featuredCategories = [
  {
    icon: "mdi-heart-pulse",
    title: "Tim mạch",
    color: "#e74c3c",
    organs: ["Tim"],
  },
  {
    icon: "mdi-lungs",
    title: "Hô hấp",
    color: "#3498db",
    organs: ["Phế quản - Phổi"],
  },
  {
    icon: "mdi-stomach",
    title: "Tiêu hóa",
    color: "#27ae60",
    organs: ["Thực quản", "Dạ dày", "Đại tràng", "Tiêu hoá chung", "Gan - Mật", "Tuyến tuỵ"],
  },
  {
    icon: "mdi-brain",
    title: "Thần kinh",
    color: "#9b59b6",
    organs: ["Thần kinh trung ương"],
  },
  {
    icon: "mdi-bone",
    title: "Cơ xương khớp",
    color: "#f39c12",
    organs: ["Xương", "Sụn", "Mô mềm"],
  },
  {
    icon: "mdi-water",
    title: "Tiết niệu - Nam khoa",
    color: "#1abc9c",
    organs: ["Thận - Niệu quản", "Sinh thiết thận", "Bàng quang", "Tuyến tiền liệt", "Tinh hoàn", "Dương vật"],
  },
  {
    icon: "mdi-ribbon",
    title: "Vú - Phụ khoa",
    color: "#d6457f",
    organs: ["Tuyến vú", "Tử cung", "Buồng trứng", "Âm hộ - Âm đạo"],
  },
  {
    icon: "mdi-hand-back-left-outline",
    title: "Da",
    color: "#c0785a",
    organs: ["Da & TP phụ thuộc"],
  },
  {
    icon: "mdi-ear-hearing",
    title: "Đầu cổ - Mắt",
    color: "#4f6bd8",
    organs: ["Tai mũi họng", "Răng hàm mặt", "Tuyến nước bọt", "Mắt"],
  },
  {
    icon: "mdi-butterfly-outline",
    title: "Nội tiết",
    color: "#7f8c2d",
    organs: ["Tuyến giáp", "Tuyến thượng thận", "Tuyến yên"],
  },
  {
    icon: "mdi-blood-bag",
    title: "Hạch - Lách - Ức",
    color: "#a93226",
    organs: ["Hạch", "Lách", "Tuyến ức"],
  },
  {
    icon: "mdi-dots-horizontal",
    title: "Khác",
    color: "#64748b",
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

// The organ filter offers each group as one choice, and shows a fully selected
// group as one chip. selectedOrgans always holds the single organs.
const organGroups = computed(() => featuredCategories
  .map((category, index) => ({ id: `group-${index}`, name: tr(category.title), ids: categoryOrganIds(category.organs) }))
  .filter(group => group.ids.length > 1));
const organChoices = computed(() => [
  ...organGroups.value.map(group => ({
    id: group.id,
    name: group.name,
    members: group.ids.map(id => getOrganName(id)).join(", "),
  })),
  ...organs.value.map(organ => ({ id: organ.id, name: organ.name, members: undefined })),
]);
const organFilter = computed<(string | number)[]>({
  get: () => {
    const chosen = new Set(selectedOrgans.value);
    const groups = organGroups.value.filter(group => group.ids.every(id => chosen.has(id)));
    const grouped = new Set(groups.flatMap(group => group.ids));
    return [...groups.map(group => group.id), ...selectedOrgans.value.filter(id => !grouped.has(id))];
  },
  set: (values) => {
    const shown = organFilter.value;
    const single = values.filter((value): value is number => typeof value === "number");
    const added = single.filter(id => !shown.includes(id));
    // Picking one organ of a chosen group narrows the filter to that organ.
    const groups = organGroups.value.filter(group => values.includes(group.id) && !group.ids.some(id => added.includes(id)));
    selectedOrgans.value = [...new Set([...groups.flatMap(group => group.ids), ...single])];
  },
});

const latestCases = ref<any[]>([]);
const popularSearches = ["Ung thư phổi", "Viêm gan", "U lympho"];

const highlights = [
  { icon: "mdi-magnify", label: "Tìm được cả khi gõ không dấu" },
  { icon: "mdi-filter-variant", label: "Lọc theo cơ quan, chẩn đoán" },
  { icon: "mdi-school-outline", label: "Dùng cho học tập" },
];
</script>

<template>
  <div class="pathology-library" :class="{ embedded }">
    <div class="main-content">
      <!-- Hero Section -->
      <section class="hero-section">
        <v-container>
          <v-row align="center" class="hero-row">
            <!-- Left: Content -->
            <v-col cols="12" lg="6" class="hero-content">
              <!-- Trust badges -->
              <div class="trust-badges mb-6 animate-fade-in">
                <div
                  class="trust-badge"
                  v-for="(t, i) in highlights"
                  :key="i"
                >
                  <v-icon size="14" color="accent" class="mr-1">{{
                    t.icon
                  }}</v-icon>
                  <span>{{ tr(t.label) }}</span>
                </div>
              </div>

              <h1 class="hero-title animate-slide-up">
                {{ tr('Thư viện') }}<br />
                <span class="highlight">{{ tr('Mô Bệnh Học') }}</span>
              </h1>

              <p class="hero-description animate-slide-up delay-1">
                {{ tr('Tra cứu ca mô bệnh học đã công bố theo cơ quan, chẩn đoán hoặc mô tả vi thể.') }}
              </p>

              <!-- Quick Search -->
              <div class="quick-search animate-slide-up delay-2">
                <v-text-field
                  v-model="keyword"
                  :placeholder="tr('Tìm kiếm mẫu bệnh, chẩn đoán, mô tả...')"
                  variant="solo"
                  bg-color="white"
                  hide-details
                  rounded="pill"
                  class="search-field hero-field"
                  @keyup.enter="handleQuickSearch"
                >
                  <template #prepend-inner>
                    <v-icon color="grey" class="ml-2">mdi-magnify</v-icon>
                  </template>
                  <template #append-inner>
                    <v-btn
                      color="primary"
                      rounded="pill"
                      class="search-btn"
                      size="small"
                      @click="handleQuickSearch"
                    >
                      {{ tr('Tìm kiếm') }}
                    </v-btn>
                  </template>
                </v-text-field>

                <!-- Popular searches -->
                <div class="popular-searches mt-4">
                  <span class="label">{{ tr('Phổ biến:') }}</span>
                  <v-chip
                    v-for="popular in popularSearches"
                    :key="popular"
                    size="small"
                    variant="tonal"
                    color="white"
                    class="mx-1"
                    @click="searchFor(popular)"
                    >{{ popular }}</v-chip
                  >
                </div>
              </div>

              <!-- Stats Row -->
              <div class="stats-row animate-slide-up delay-3">
                <div class="stat-box">
                  <div class="stat-value">{{ totalCases?.toLocaleString("vi-VN") ?? "–" }}</div>
                  <div class="stat-label">{{ tr('Mẫu bệnh phẩm') }}</div>
                </div>
                <div class="stat-divider"></div>
                <div class="stat-box">
                  <div class="stat-value">{{ totalOrgans?.toLocaleString("vi-VN") ?? "–" }}</div>
                  <div class="stat-label">{{ tr('Hệ cơ quan') }}</div>
                </div>
                <div class="stat-divider"></div>
                <div class="stat-box">
                  <div class="stat-value">{{ totalDiagnoses?.toLocaleString("vi-VN") ?? "–" }}</div>
                  <div class="stat-label">{{ tr('Chẩn đoán') }}</div>
                </div>
              </div>
            </v-col>

            <!-- Right: Featured Cards -->
            <v-col cols="12" lg="6" class="hero-visual">
              <div class="featured-grid">
                <p v-if="latestCases.length" class="latest-heading">{{ tr('Ca mới cập nhật') }}</p>
                <a
                  v-for="(latest, idx) in latestCases"
                  :key="latest.version_id"
                  :href="casePath(latest.version_id)"
                  class="case-title specimen-card animate-pop"
                  :style="{ animationDelay: `${0.3 + idx * 0.1}s` }"
                  aria-haspopup="dialog"
                  @click="openRow($event, latest)"
                >
                  <div class="specimen-icon">
                    <v-icon color="white">mdi-flask</v-icon>
                  </div>
                  <div class="specimen-info">
                    <div class="specimen-title">{{ caseName(latest) }}</div>
                    <div class="specimen-meta">
                      <v-icon size="14">mdi-folder</v-icon>
                      {{ getOrganName(latest) }}
                      <v-icon size="14" class="ml-2">mdi-calendar</v-icon>
                      {{ new Date(latest.updated_at).toLocaleDateString("vi-VN") }}
                    </div>
                  </div>
                  <v-icon size="20" color="white" class="arrow-icon">mdi-chevron-right</v-icon>
                </a>
              </div>
            </v-col>
          </v-row>
        </v-container>
      </section>

      <!-- Categories Section -->
      <section class="categories-section" id="categories">
        <v-container>
          <div class="section-header">
            <div>
              <h2 class="section-title">{{ tr('Khám phá theo Hệ cơ quan') }}</h2>
              <p class="section-subtitle">
                {{ tr('Chọn danh mục để xem các mẫu bệnh phẩm liên quan') }}
              </p>
            </div>
            <v-btn
              variant="text"
              color="white"
              append-icon="mdi-arrow-right"
              class="d-none d-sm-flex"
              @click="showAllCases"
            >
              {{ tr('Xem tất cả') }}
            </v-btn>
          </div>

          <OrganTiles
            :items="featuredCategories.map((category, index) => ({ id: index, title: tr(category.title), icon: category.icon, color: category.color, count: categoryCounts[index] == null ? null : label(`${categoryCounts[index]} mẫu`, `${categoryCounts[index]} cases`) }))"
            :active="activeCategory"
            :label="tr('Hệ cơ quan')"
            @select="showCategory(Number($event))"
          />
        </v-container>
      </section>

      <!-- Advanced Search Section -->
      <section class="search-section">
        <v-container>
          <v-card class="search-panel" elevation="8">
            <v-card-text class="pa-6 pa-md-8">
              <div class="d-flex align-center mb-6">
                <div class="search-panel-icon">
                  <v-icon color="white" size="24">mdi-filter-variant</v-icon>
                </div>
                <div class="ml-4">
                  <div class="text-h6 font-weight-bold">{{ tr('Tìm kiếm nâng cao') }}</div>
                  <div class="text-caption text-grey-darken-2">
                    {{ tr('Lọc theo nhiều tiêu chí để tìm chính xác mẫu bệnh phẩm bạn cần') }}
                  </div>
                </div>
              </div>

              <v-row>
                <v-col cols="12" md="3">
                  <v-text-field
                    v-model="keyword"
                    :label="tr('Từ khóa')"
                    :placeholder="tr('Nhập từ khóa...')"
                    prepend-inner-icon="mdi-magnify"
                    variant="outlined"
                    density="comfortable"
                    hide-details
                    clearable
                  />
                </v-col>
                <v-col cols="12" sm="6" md="4">
                  <v-autocomplete
                    v-model="organFilter"
                    multiple
                    chips
                    closable-chips
                    :items="organChoices"
                    item-title="name"
                    item-value="id"
                    :item-props="(item: any) => ({ subtitle: item.members })"
                    :label="tr('Cơ quan')"
                    prepend-inner-icon="mdi-human"
                    variant="outlined"
                    density="comfortable"
                    hide-details
                    clearable
                    :custom-filter="vietnameseFilter"
                  />
                </v-col>
                <v-col cols="12" sm="6" md="3">
                  <v-autocomplete
                    v-model="selectedDiagnosis"
                    :items="diagnoses"
                    item-title="name"
                    item-value="id"
                    :label="tr('Chẩn đoán')"
                    prepend-inner-icon="mdi-bacteria"
                    variant="outlined"
                    density="comfortable"
                    hide-details
                    clearable
                    :custom-filter="vietnameseFilter"
                  />
                </v-col>
                <v-col cols="12" md="2">
                  <v-btn
                    color="primary"
                    size="large"
                    block
                    rounded="lg"
                    :loading="loading"
                    @click="performSearch"
                  >
                    <v-icon start>mdi-magnify</v-icon>
                    {{ tr('Tìm kiếm') }}
                  </v-btn>
                </v-col>
              </v-row>

              <div v-if="hasCriteria" class="mt-4 d-flex align-center">
                <v-chip
                  color="error"
                  variant="tonal"
                  size="small"
                  @click="clearFilters"
                  prepend-icon="mdi-close"
                >
                  {{ tr('Xóa tất cả bộ lọc') }}
                </v-chip>
                <v-chip
                  color="primary"
                  variant="flat"
                  size="small"
                  class="ml-2"
                >
                  {{ resultCountLabel }}
                </v-chip>
              </div>
            </v-card-text>
          </v-card>
        </v-container>
      </section>

      <v-container v-if="catalogError">
        <v-alert type="warning" color="#ffcc80" variant="tonal" density="compact">
          {{ tr('Một phần danh mục hoặc thống kê chưa tải được. Bạn vẫn có thể thử tìm theo từ khóa.') }}
        </v-alert>
      </v-container>

      <!-- Results Section -->
      <section v-if="showResults" id="results" class="results-section" aria-live="polite">
        <v-container>
          <div class="results-header">
            <h2 class="section-title">{{ resultHeading }}</h2>
            <span>{{ resultCountLabel }}</span>
          </div>

          <v-alert v-if="!loading && searchError" type="error" role="alert">
            {{ tr('Không thể tải kết quả tìm kiếm.') }}
            <v-btn variant="text" @click="performSearch">{{ tr('Thử lại') }}</v-btn>
          </v-alert>
          <v-progress-linear v-if="loading" indeterminate color="accent" :aria-label="tr('Đang tìm ca bệnh')" />

          <v-row v-if="!loading && !searchError && rows.length > 0">
            <v-col v-for="row in rows" :id="`case-${row.version_id}`" :key="row.version_id || row.id" cols="12" sm="6" lg="4">
              <article class="result-card" @click="openRow($event, row)">
                <v-chip size="small" color="teal-darken-3" variant="tonal" prepend-icon="mdi-human">{{ getOrganName(row) }}</v-chip>
                <h3><a :href="casePath(row.version_id)" class="case-title" aria-haspopup="dialog">{{ caseName(row) }}</a></h3>
                <p v-if="parts(row).english" class="result-english">{{ english ? parts(row).name : parts(row).english }}</p>
                <p v-if="row.microscopic_description" class="result-description">{{ row.microscopic_description.slice(0, 320) }}</p>
                <footer>
                  <span>{{ parts(row).icdo && `ICD-O ${parts(row).icdo}` }}</span>
                  <v-btn variant="text" color="primary" size="small" :to="casePath(row.version_id)" @click="rememberCase(row.version_id)">{{ tr('Mở trang ca') }}</v-btn>
                </footer>
              </article>
            </v-col>
          </v-row>

          <div v-if="!loading && hasMore" class="text-center mt-8">
            <v-alert v-if="loadMoreError" type="error" role="alert" class="mb-4 text-left">
              {{ tr('Không tải thêm được kết quả. Vui lòng thử lại.') }}
            </v-alert>
            <v-btn color="accent" size="large" rounded="pill" :loading="loadingMore" @click="loadMore">
              {{ tr('Xem thêm ca') }}
            </v-btn>
          </div>

          <div v-if="!loading && !searchError && rows.length === 0" class="empty-state">
            <h3>{{ tr('Không có ca nào khớp') }}</h3>
            <p>{{ tr('Thử từ khóa ngắn hơn, bỏ bớt bộ lọc, hoặc tìm trong các kho khác.') }}</p>
            <v-btn variant="outlined" color="primary" @click="clearFilters">{{ tr('Xóa bộ lọc') }}</v-btn>
            <v-btn v-if="keyword?.trim() && !embedded" variant="text" color="primary" :to="{ path: '/search', query: { q: keyword.trim() } }">
              {{ tr('Tìm trong mọi kho') }}
            </v-btn>
          </div>
        </v-container>
      </section>
    </div>

  <!-- Full text of a case, ready to copy -->
  <v-dialog v-model="previewDialog" max-width="860" scrollable>
    <v-card v-if="previewCase" class="preview-dialog">
      <v-card-title class="preview-title">
        <span>{{ getOrganName(previewCase) }}</span>
        <v-btn icon="mdi-close" variant="text" size="small" :aria-label="tr('Đóng')" @click="previewDialog = false" />
      </v-card-title>

      <v-card-text class="preview-body">
        <section class="preview-section">
          <header><h3>{{ tr('Chẩn đoán') }}</h3><CopyButton :text="getDiagnosisName(previewCase)" /></header>
          <p>{{ getDiagnosisName(previewCase) }}</p>
        </section>
        <section class="preview-section">
          <header><h3>{{ tr('Mô tả vi thể') }}</h3><CopyButton :text="previewCase.microscopic_description || ''" /></header>
          <p>{{ previewCase.microscopic_description || tr('Không có mô tả') }}</p>
        </section>
        <section class="preview-section">
          <header><h3>{{ tr('Ghi chú') }}</h3><CopyButton v-if="previewCase.note" :text="previewCase.note" /></header>
          <p>{{ previewLoading ? tr('Đang tải...') : previewNoteError ? tr('Không thể tải ghi chú.') : previewCase.note || tr('Không có ghi chú') }}</p>
        </section>
      </v-card-text>

      <v-divider />
      <v-card-actions class="preview-actions">
        <CopyButton :text="previewText" :label="tr('Sao chép tất cả')" :disabled="previewLoading" variant="flat" />
        <v-spacer />
        <v-btn variant="text" color="primary" :to="casePath(previewCase.version_id)" @click="rememberCase(previewCase.version_id)">{{ tr('Mở trang ca') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
  </div>
</template>

<style scoped>
/* ===========================
   BASE & LAYOUT
   =========================== */
.pathology-library :deep(.v-container) { max-width: var(--page-width); padding-inline: var(--page-gutter); }

.main-content {
  position: relative;
  z-index: 10;
}

/* ===========================
   HERO SECTION
   =========================== */
.hero-section {
  padding-top: 72px;
  padding-bottom: 60px;
  min-height: calc(100vh - 68px);
  display: flex;
  align-items: center;
}

.pathology-library.embedded .hero-section {
  min-height: 720px;
  padding-top: 38px;
}

.pathology-library.embedded .hero-content {
  padding-top: 8px;
}

.hero-content {
  padding-right: 40px;
}

.trust-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.trust-badge {
  display: inline-flex;
  align-items: center;
  padding: 6px 14px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 50px;
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.8);
}

.hero-title {
  font-family: var(--font-heading);
  font-size: clamp(2.5rem, 5vw, 4rem);
  font-weight: 700;
  color: white;
  line-height: 1.1;
  margin-bottom: 24px;
}

.hero-title .highlight {
  background: linear-gradient(135deg, #c9a227, #f6d365);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.hero-description {
  font-size: 1.1rem;
  color: rgba(255, 255, 255, 0.82);
  line-height: 1.8;
  margin-bottom: 32px;
  max-width: 500px;
}

/* Quick Search */
.quick-search {
  max-width: 520px;
  margin-bottom: 40px;
}

.search-field :deep(.v-field) {
  padding-right: 8px;
}

.search-btn {
  padding: 0 20px !important;
}

.popular-searches {
  color: rgba(255, 255, 255, 0.78);
  font-size: 0.85rem;
}

.popular-searches .label {
  margin-right: 8px;
}

/* Stats Row */
.stats-row {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 24px 32px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  max-width: fit-content;
}

.stat-box {
  text-align: center;
}

.stat-value {
  font-family: var(--font-heading);
  font-size: 2rem;
  font-weight: 700;
  color: #c9a227;
}

.stat-label {
  font-size: 0.875rem;
  color: rgba(255, 255, 255, 0.78);
  margin-top: 4px;
}

.stat-divider {
  width: 1px;
  height: 40px;
  background: rgba(255, 255, 255, 0.2);
}

/* Featured Grid */
.featured-grid {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-left: 40px;
}

.latest-heading {
  margin: 0;
  color: rgba(255, 255, 255, 0.82);
  font-size: 0.9rem;
  font-weight: 600;
}

.specimen-card {
  display: flex;
  align-items: center;
  padding: 16px 20px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 16px;
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  transition: all 0.3s ease;
}

.specimen-card:hover {
  background: rgba(255, 255, 255, 0.15);
  transform: translateX(8px);
}

.specimen-icon {
  width: 48px;
  height: 48px;
  background: linear-gradient(135deg, #c9a227, #d4af37);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.specimen-info {
  flex: 1;
  margin-left: 16px;
}

.specimen-title {
  font-weight: 600;
  color: white;
  font-size: 0.95rem;
  margin-bottom: 4px;
}

.specimen-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.875rem;
  color: rgba(255, 255, 255, 0.75);
}

.arrow-icon {
  opacity: 0.5;
  transition: all 0.3s ease;
}

.specimen-card:hover .arrow-icon {
  opacity: 1;
  transform: translateX(4px);
}

/* ===========================
   CATEGORIES SECTION
   =========================== */
.categories-section {
  padding: 80px 0;
  background: rgba(255, 255, 255, 0.02);
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 40px;
}

.section-title {
  font-family: var(--font-heading);
  font-size: 1.8rem;
  font-weight: 600;
  color: white;
  margin-bottom: 8px;
}

.section-subtitle {
  font-size: 0.95rem;
  color: rgba(255, 255, 255, 0.78);
}

/* ===========================
   SEARCH SECTION
   =========================== */
.search-section {
  padding: 60px 0;
}

.search-panel .text-h6 { font-family: var(--font-heading) !important; font-size: 1.4rem !important; }
.search-panel .text-caption { font-family: var(--font-body) !important; font-size: .9rem !important; }
.search-panel {
  background: white;
  border-radius: 24px !important;
}

.search-panel-icon {
  width: 48px;
  height: 48px;
  background: linear-gradient(135deg, #1a365d, #2d4a3e);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* ===========================
   RESULTS SECTION
   =========================== */
.results-section { padding: 20px 0 80px; scroll-margin-top: 66px; }
.results-header { margin-bottom: 20px; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; color: rgba(255, 255, 255, 0.82); }
.results-header .section-title { margin: 0; overflow-wrap: anywhere; }
.result-card { height: 100%; padding: 18px 20px 12px; display: flex; flex-direction: column; align-items: flex-start; background: #fff; border-radius: 14px; cursor: pointer; transition: transform 0.2s ease, box-shadow 0.2s ease; }
.result-card:hover { transform: translateY(-3px); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18); }
.result-card h3 { margin: 10px 0 0; font: 600 1.2rem/1.4 var(--font-heading); }
.result-card h3 a { color: #1a365d; }
.result-card h3 a:hover { text-decoration: underline; text-underline-offset: 3px; }
.result-english { margin: 2px 0 0; color: #3b5a69; font-style: italic; line-height: 1.5; }
.result-description { margin: 8px 0 0; display: -webkit-box; overflow: hidden; color: #42505f; font-size: 0.95rem; line-height: 1.65; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.result-card footer { width: 100%; margin-top: auto; padding-top: 10px; display: flex; align-items: center; justify-content: space-between; color: var(--ink-muted); font-size: 0.875rem; }
.empty-state { padding: 36px 24px; background: #fff; border-radius: 14px; }
.empty-state h3 { margin: 0; font-size: 1.3rem; }
.empty-state p { margin: 6px 0 16px; color: var(--ink-muted); }

.preview-title { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid var(--line); font: 700 1.2rem var(--font-heading); }
.preview-body { padding: 18px 24px 4px !important; }
.preview-section { margin-bottom: 20px; }
.preview-section header { min-height: 34px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.preview-section h3 { margin: 0; color: var(--ink); font: 600 1rem var(--font-body); letter-spacing: 0; }
.preview-section p { margin: 4px 0 0; color: #22343d; font-size: 1rem; line-height: 1.7; white-space: pre-wrap; }
.preview-actions { padding: 12px 24px; }


/* ===========================
   ANIMATIONS
   =========================== */
.animate-fade-in {
  animation: fadeIn 0.8s ease forwards;
}

.animate-slide-up {
  opacity: 0;
  transform: translateY(30px);
  animation: slideUp 0.8s ease forwards;
}

.animate-slide-up.delay-1 {
  animation-delay: 0.15s;
}

.animate-slide-up.delay-2 {
  animation-delay: 0.3s;
}

.animate-slide-up.delay-3 {
  animation-delay: 0.45s;
}

.animate-pop {
  opacity: 0;
  transform: scale(0.95);
  animation: popIn 0.5s ease forwards;
}

@keyframes fadeIn {
  to {
    opacity: 1;
  }
}

@keyframes slideUp {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes popIn {
  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* ===========================
   RESPONSIVE
   =========================== */
@media (max-width: 960px) {
  .hero-content {
    padding-right: 12px;
    text-align: center;
  }

  .trust-badges {
    justify-content: center;
  }

  .hero-description {
    margin-left: auto;
    margin-right: auto;
  }

  .quick-search {
    margin-left: auto;
    margin-right: auto;
  }

  .stats-row {
    margin: 0 auto;
    padding: 18px;
    gap: 16px;
  }

  .featured-grid {
    padding-left: 0;
    text-align: left;
  }

  .popular-searches {
    text-align: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .animate-fade-in, .animate-slide-up, .animate-pop { opacity: 1; transform: none; animation: none; }
}
</style>
