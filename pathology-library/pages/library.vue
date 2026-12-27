<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed, nextTick } from "vue";
import { useCases } from "~/composables/useCases";
import { useCatalogs } from "~/composables/useCatalogs";
import { useVietnameseFilter } from "~/composables/useVietnameseFilter";

definePageMeta({ layout: "library", middleware: "auth" });

const { vietnameseFilter } = useVietnameseFilter();
const { label, tr } = useLibraryLanguage();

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

const stats = ref({
  totalCases: null as number | null,
  totalOrgans: null as number | null,
  totalDiagnoses: null as number | null,
});
const mounted = ref(false);
const activeCategory = ref<number | null>(null);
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
  mounted.value = true;
  void restoreSearch();
  await Promise.all([
    loadAll().then(() => {
      stats.value.totalOrgans = organs.value.length;
      stats.value.totalDiagnoses = diagnoses.value.length;
      return loadCategoryCounts();
    }).catch(() => { catalogError.value = true; }),
    count({ status: ["published"] }).then(result => {
      stats.value.totalCases = result;
    }).catch(() => { catalogError.value = true; }),
    latestPublished(4).then(result => {
      latestCases.value = result;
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

const scrollToResults = () => {
  nextTick(() => {
    const el = document.getElementById("results");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
};

const handleQuickSearch = async () => {
  await performSearch();
  if (showResults.value) scrollToResults();
};

const searchFor = async (term: string) => {
  clearFilters();
  keyword.value = term;
  await nextTick();
  await handleQuickSearch();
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

const resultCountLabel = computed(() => {
  if (loading.value) return tr("Đang tìm…");
  if (searchError.value) return tr("Lỗi tải");
  return hasMore.value
    ? label(`Đang hiện ${rows.value.length} ca, còn nữa`, `Showing ${rows.value.length} cases, more available`)
    : label(`${rows.value.length} kết quả`, `${rows.value.length} results`);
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
      .select("note")
      .eq("id", row.version_id)
      .single();
    if (error) throw error;
    if (request === previewRequest) previewCase.value.note = data.note;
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
    color: "#e74c3c",
  },
  {
    icon: "mdi-lungs",
    title: "Hô hấp",
    organs: ["Phế quản - Phổi"],
    color: "#3498db",
  },
  {
    icon: "mdi-stomach",
    title: "Tiêu hóa",
    organs: ["Thực quản", "Dạ dày", "Đại tràng", "Tiêu hoá chung", "Gan - Mật", "Tuyến tuỵ"],
    color: "#27ae60",
  },
  {
    icon: "mdi-brain",
    title: "Thần kinh",
    organs: ["Thần kinh trung ương"],
    color: "#9b59b6",
  },
  {
    icon: "mdi-bone",
    title: "Cơ xương khớp",
    organs: ["Xương", "Sụn", "Mô mềm"],
    color: "#f39c12",
  },
  {
    icon: "mdi-water",
    title: "Tiết niệu - Nam khoa",
    organs: ["Thận - Niệu quản", "Sinh thiết thận", "Bàng quang", "Tuyến tiền liệt", "Tinh hoàn", "Dương vật"],
    color: "#1abc9c",
  },
  {
    icon: "mdi-ribbon",
    title: "Vú - Phụ khoa",
    organs: ["Tuyến vú", "Tử cung", "Buồng trứng", "Âm hộ - Âm đạo"],
    color: "#d6457f",
  },
  {
    icon: "mdi-hand-back-left-outline",
    title: "Da",
    organs: ["Da & TP phụ thuộc"],
    color: "#c0785a",
  },
  {
    icon: "mdi-ear-hearing",
    title: "Đầu cổ - Mắt",
    organs: ["Tai mũi họng", "Răng hàm mặt", "Tuyến nước bọt", "Mắt"],
    color: "#4f6bd8",
  },
  {
    icon: "mdi-butterfly-outline",
    title: "Nội tiết",
    organs: ["Tuyến giáp", "Tuyến thượng thận", "Tuyến yên"],
    color: "#7f8c2d",
  },
  {
    icon: "mdi-blood-bag",
    title: "Hạch - Lách - Ức",
    organs: ["Hạch", "Lách", "Tuyến ức"],
    color: "#a93226",
  },
  {
    icon: "mdi-dots-horizontal",
    title: "Khác",
    organs: [],
    color: "#64748b",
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
const popularSearches = ["Ung thư phổi", "Viêm gan", "U lympho"];

const highlights = [
  { icon: "mdi-magnify", label: "Tìm được cả khi gõ không dấu" },
  { icon: "mdi-filter-variant", label: "Lọc theo cơ quan, chẩn đoán" },
  { icon: "mdi-school-outline", label: "Dùng cho học tập" },
];
</script>

<template>
  <div class="pathology-library" :class="{ embedded }">
    <!-- Animated Background - CSS based, no WebGL -->
    <AnimatedBackground />

    <!-- Gradient Overlay -->
    <div class="gradient-overlay"></div>

    <!-- Main Content -->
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
                  class="search-field"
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
                  <div class="stat-value">{{ stats.totalCases ?? "—" }}</div>
                  <div class="stat-label">{{ tr('Mẫu bệnh phẩm') }}</div>
                </div>
                <div class="stat-divider"></div>
                <div class="stat-box">
                  <div class="stat-value">{{ stats.totalOrgans ?? "—" }}</div>
                  <div class="stat-label">{{ tr('Hệ cơ quan') }}</div>
                </div>
                <div class="stat-divider"></div>
                <div class="stat-box">
                  <div class="stat-value">{{ stats.totalDiagnoses ?? "—" }}</div>
                  <div class="stat-label">{{ tr('Chẩn đoán') }}</div>
                </div>
              </div>
            </v-col>

            <!-- Right: Featured Cards -->
            <v-col cols="12" lg="6" class="hero-visual d-none d-lg-block">
              <div class="featured-grid">
                <p v-if="latestCases.length" class="latest-heading">{{ tr('Ca mới cập nhật') }}</p>
                <NuxtLink
                  v-for="(latest, idx) in latestCases"
                  :key="latest.id"
                  :to="casePath(latest.id)"
                  class="specimen-card animate-pop"
                  :style="{ animationDelay: `${0.3 + idx * 0.1}s` }"
                >
                  <div class="specimen-icon">
                    <v-icon color="white">mdi-flask</v-icon>
                  </div>
                  <div class="specimen-info">
                    <div class="specimen-title">{{ latest.diagnosis?.name || tr('Chưa có chẩn đoán') }}</div>
                    <div class="specimen-meta">
                      <v-icon size="12">mdi-folder</v-icon>
                      {{ latest.organ?.name || tr('Chưa rõ cơ quan') }}
                      <span class="dot">•</span>
                      <v-icon size="12">mdi-calendar</v-icon>
                      {{ new Date(latest.updated_at).toLocaleDateString("vi-VN") }}
                    </div>
                  </div>
                  <v-icon size="20" color="white" class="arrow-icon"
                    >mdi-chevron-right</v-icon
                  >
                </NuxtLink>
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

          <v-row class="category-grid">
            <v-col
              v-for="(cat, index) in featuredCategories"
              :key="index"
              cols="6"
              sm="4"
              md="2"
            >
              <div
                class="category-card"
                role="button"
                tabindex="0"
                @click="showCategory(index)"
                @keydown.enter="showCategory(index)"
                @keydown.space.prevent="showCategory(index)"
                :class="{ active: activeCategory === index }"
                @mouseenter="activeCategory = index"
                @mouseleave="activeCategory = null"
              >
                <div class="category-icon" :style="{ background: cat.color }">
                  <v-icon color="white" size="28">{{ cat.icon }}</v-icon>
                </div>
                <div class="category-name">{{ tr(cat.title) }}</div>
                <div class="category-count">{{ categoryCounts[index] ?? "—" }} {{ tr('mẫu') }}</div>
                <div class="category-arrow">
                  <v-icon size="20">mdi-arrow-right</v-icon>
                </div>
              </div>
            </v-col>
          </v-row>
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
                <v-col cols="12" sm="6" md="3">
                  <v-autocomplete
                    v-model="selectedOrgans"
                    multiple
                    chips
                    closable-chips
                    :items="organs"
                    item-title="name"
                    item-value="id"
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
                <v-col cols="12" md="3">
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
      <section v-if="showResults" id="results" class="results-section">
        <v-container>
          <div class="section-header mb-6">
            <h2 class="section-title">{{ tr('Kết quả tìm kiếm') }}</h2>
          </div>

          <v-alert v-if="!loading && searchError" type="error" variant="tonal" role="alert">
            {{ tr('Không thể tải kết quả tìm kiếm.') }}
            <v-btn variant="text" @click="performSearch">{{ tr('Thử lại') }}</v-btn>
          </v-alert>
          <v-progress-linear v-if="loading" indeterminate :aria-label="tr('Đang tìm ca bệnh')" />

          <v-row v-if="!loading && !searchError && rows.length > 0">
            <v-col
              v-for="row in rows"
              :id="`case-${row.version_id}`"
              :key="row.version_id || row.id"
              cols="12"
              sm="6"
              lg="4"
            >
              <v-card
                class="result-card"
                elevation="2"
                @click="openPreview(row)"
              >
                <div class="result-header">
                  <v-chip size="small" color="teal-darken-3" variant="tonal">
                    <v-icon start size="14">mdi-human</v-icon>
                    {{ getOrganName(row) }}
                  </v-chip>
                </div>
                <v-card-text class="result-body">
                  <div class="result-diagnosis">
                    {{ getDiagnosisName(row) }}
                  </div>
                  <p class="result-description">
                    {{ row.microscopic_description?.substring(0, 100) }}...
                  </p>
                </v-card-text>
                <v-card-actions class="result-actions">
                  <NuxtLink :to="casePath(row.version_id)" @click.stop="rememberCase(row.version_id)">
                    <v-btn
                      variant="text"
                      color="primary"
                      size="small"
                      append-icon="mdi-arrow-right"
                    >
                      {{ tr('Xem chi tiết') }}
                    </v-btn>
                  </NuxtLink>
                </v-card-actions>
              </v-card>
            </v-col>
          </v-row>

          <div v-if="!loading && hasMore" class="text-center mt-8">
            <v-alert v-if="loadMoreError" type="error" variant="tonal" role="alert" class="mb-4 text-left">
              {{ tr('Không tải thêm được kết quả. Vui lòng thử lại.') }}
            </v-alert>
            <v-btn color="accent" size="large" rounded="pill" :loading="loadingMore" @click="loadMore">
              {{ tr('Xem thêm ca') }}
            </v-btn>
          </div>

          <div
            v-if="!loading && !searchError && rows.length === 0"
            class="empty-state text-center py-12"
          >
            <v-icon size="80" color="grey-lighten-2" class="mb-4"
              >mdi-folder-search</v-icon
            >
            <h3 class="text-h6 text-grey">{{ tr('Không tìm thấy kết quả phù hợp') }}</h3>
            <p class="text-body-2 text-grey-darken-1">
              {{ tr('Hãy thử với từ khóa khác hoặc mở rộng bộ lọc') }}
            </p>
          </div>
        </v-container>
      </section>

      <!-- Quick Preview Dialog -->
      <v-dialog v-model="previewDialog" max-width="700" scrollable>
        <v-card v-if="previewCase" class="preview-dialog">
          <v-card-title class="preview-title">
            <div class="d-flex align-center gap-2">
              <span>Xem nhanh</span>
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
            <!-- Organ & Diagnosis chips -->
            <div class="d-flex flex-wrap gap-2 mb-5 justify-space-between">
              <v-chip color="teal-darken-3" variant="tonal" size="small">
                <v-icon start size="14">mdi-human</v-icon>
                {{ getOrganName(previewCase) }}
              </v-chip>
              <!-- <v-chip color="deep-purple" variant="tonal" size="small">
                                <v-icon start size="14">mdi-bacteria</v-icon>
                                {{ getDiagnosisName(previewCase) }}
                            </v-chip> -->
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
                  {{ copiedField === "diagnosis" ? tr('Đã copy!') : "Copy" }}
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
                  {{ copiedField === "description" ? tr('Đã copy!') : "Copy" }}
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
                  {{ copiedField === "note" ? tr('Đã copy!') : "Copy" }}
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
              {{ copiedField === "all" ? tr('Đã copy tất cả!') : tr('Copy tất cả') }}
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
  </div>
</template>

<style scoped>
/* ===========================
   BASE & LAYOUT
   =========================== */
.pathology-library {
  min-height: 100vh;
  position: relative;
  background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 50%, #1a365d 100%);
}

.gradient-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background:
    radial-gradient(
      circle at 20% 80%,
      rgba(201, 162, 39, 0.15) 0%,
      transparent 50%
    ),
    radial-gradient(
      circle at 80% 20%,
      rgba(45, 74, 62, 0.2) 0%,
      transparent 50%
    );
  pointer-events: none;
  z-index: 0;
}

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
  font-size: 0.75rem;
  color: rgba(255, 255, 255, 0.8);
}

.hero-title {
  font-family: "Crimson Pro", serif;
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
  color: rgba(255, 255, 255, 0.7);
  line-height: 1.8;
  margin-bottom: 32px;
  max-width: 500px;
}

.hero-description strong {
  color: #c9a227;
}

/* Quick Search */
.quick-search {
  max-width: 520px;
  margin-bottom: 40px;
}

.search-field {
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
}

.search-field :deep(.v-field) {
  padding-right: 8px;
}

.search-btn {
  padding: 0 20px !important;
}

.popular-searches {
  color: rgba(255, 255, 255, 0.6);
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
  font-family: "Crimson Pro", serif;
  font-size: 2rem;
  font-weight: 700;
  color: #c9a227;
}

.stat-label {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.6);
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
  color: rgba(255, 255, 255, 0.7);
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
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.5);
}

.specimen-meta .dot {
  opacity: 0.5;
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
  font-family: "Crimson Pro", serif;
  font-size: 1.8rem;
  font-weight: 600;
  color: white;
  margin-bottom: 8px;
}

.section-subtitle {
  font-size: 0.95rem;
  color: rgba(255, 255, 255, 0.6);
}

.category-card {
  text-align: center;
  padding: 28px 16px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.3s ease;
  position: relative;
  overflow: hidden;
}

.category-card:hover,
.category-card.active {
  background: rgba(255, 255, 255, 0.12);
  transform: translateY(-8px);
  border-color: rgba(201, 162, 39, 0.5);
}

.category-icon {
  width: 64px;
  height: 64px;
  margin: 0 auto 16px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.3s ease;
}

.category-card:hover .category-icon {
  transform: scale(1.1);
}

.category-name {
  font-weight: 600;
  color: white;
  font-size: 1rem;
  margin-bottom: 4px;
}

.category-count {
  font-size: 0.8rem;
  color: rgba(255, 255, 255, 0.5);
}

.category-arrow {
  position: absolute;
  bottom: 12px;
  right: 12px;
  opacity: 0;
  transform: translateX(-8px);
  transition: all 0.3s ease;
  color: #c9a227;
}

.category-card:hover .category-arrow {
  opacity: 1;
  transform: translateX(0);
}

/* ===========================
   SEARCH SECTION
   =========================== */
.search-section {
  padding: 60px 0;
}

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
.results-section {
  padding: 40px 0 80px;
}

.result-card {
  background: white;
  border-radius: 16px !important;
  overflow: hidden;
  transition: all 0.3s ease;
  height: 100%;
}

.result-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15) !important;
}

.result-header {
  padding: 16px 16px 0;
  display: flex;
  justify-content: space-between;
}

.result-description {
  font-size: 0.9rem;
  color: #475569;
  line-height: 1.6;
}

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
    padding-right: 0;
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
  }

  .popular-searches {
    text-align: center;
  }
}

/* ===========================
   PREVIEW DIALOG
   =========================== */
.result-card {
  cursor: pointer;
  transition: all 0.2s ease;
  border-radius: 14px !important;
  overflow: hidden;
}

.result-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18) !important;
}

.result-header {
  padding: 16px 20px 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.result-body {
  padding: 12px 20px 16px !important;
}

.result-diagnosis {
  font-family: "Crimson Pro", serif;
  font-size: 1.15rem;
  font-weight: 600;
  color: #1a365d;
  margin-bottom: 10px;
  line-height: 1.4;
}

.result-description {
  font-size: 0.95rem;
  line-height: 1.7;
  color: #4a5568;
  margin: 0;
}

.result-actions {
  padding: 8px 16px 12px;
  justify-content: flex-end;
}

.preview-dialog {
  border-radius: 16px !important;
}

.preview-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #e5e7eb;
  font-family: "Crimson Pro", serif;
  font-size: 1.2rem;
}

.preview-section {
  margin-bottom: 20px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  overflow: hidden;
}

.preview-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  background: #f8f9fa;
  border-bottom: 1px solid #e5e7eb;
}

.preview-label {
  display: flex;
  align-items: center;
  font-weight: 600;
  font-size: 0.85rem;
  color: #1a365d;
}

.preview-content {
  padding: 16px;
  font-size: 0.95rem;
  line-height: 1.7;
  color: #333;
  user-select: text;
}

.preview-description {
  max-height: 300px;
  overflow-y: auto;
  white-space: pre-wrap;
}
</style>
