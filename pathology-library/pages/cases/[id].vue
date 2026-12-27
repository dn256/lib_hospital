<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useSupabaseClient } from "~/composables/useSupabaseClient";
import { useCatalogs } from "~/composables/useCatalogs";
import { useCases } from "~/composables/useCases";
import { useVietnameseFilter } from "~/composables/useVietnameseFilter";
import { usePermissions } from "~/composables/usePermissions";

definePageMeta({ layout: "library", middleware: "auth" });

const { vietnameseFilter } = useVietnameseFilter();
const { tr } = useLibraryLanguage();

const route = useRoute();
const router = useRouter();
const id = route.params.id as string;
const supabase = useSupabaseClient();
const {
  saveVersion,
  submitForReview,
  publishNow,
  discardDraft,
  publishedVersionFor,
  deleteCase,
} = useCases();
const { organs, diagnoses, tags, loadAll, resolveDiagnosisId } = useCatalogs();
const { isAdmin, isReviewer, canEditCase } = usePermissions();
const { profile, loadProfile } = useAuth();

const caseDetail = ref<any>(null);
const selectedTagIds = ref<number[]>([]);

const loading = ref(true);
const loadError = ref(false);
const editRequested = ref(route.query.edit === "true");
// The address alone must not open the form: a viewer could not save anything.
// Reviewers have no edit button, but correct cases from the review queue.
const isEditing = computed({
  get: () => editRequested.value && isReviewer.value,
  set: (value) => {
    editRequested.value = value;
  },
});
const saving = ref(false);

const { hasChanges, markSaved } = useUnsavedChanges(() => {
  if (!isEditing.value || !caseDetail.value) return null;
  const { organ_id, diagnosis_id, microscopic_description, note } =
    caseDetail.value;
  return [
    organ_id ?? null,
    diagnosis_id?.id ?? diagnosis_id ?? null,
    microscopic_description || "",
    note || "",
    [...selectedTagIds.value].sort((a, b) => a - b),
  ];
});

// Other versions of this case that the reader may see.
const otherVersions = ref<{ id: string; status: string; version_no: number }[]>(
  [],
);
const isOpenStatus = (status?: string) =>
  status === "draft" || status === "in_review";
// Saving a published or archived version creates a draft; the original stays.
const savesAsDraft = computed(
  () => !!caseDetail.value && !isOpenStatus(caseDetail.value.status),
);
const openVersion = computed(() =>
  savesAsDraft.value
    ? otherVersions.value.find((version) => isOpenStatus(version.status))
    : undefined,
);
const publicVersion = computed(() =>
  caseDetail.value?.status === "published"
    ? undefined
    : otherVersions.value.find((version) => version.status === "published"),
);
// Inside the split-screen workspace, every link must stay in embedded mode.
const embedded = route.query.embed === "1";
// Go back to the search that led here, when there was one.
const libraryPath = useState("library-return", () =>
  embedded ? "/library?embed=1" : "/library",
);
const casePath = (versionId: string, edit = false) => {
  const query = [edit && "edit=true", embedded && "embed=1"].filter(Boolean);
  return `/cases/${versionId}${query.length ? `?${query.join("&")}` : ""}`;
};

const organName = computed(() => {
  if (!caseDetail.value?.organ_id) return "N/A";
  // Prioritize the joined data
  if (caseDetail.value?.organ?.name) return caseDetail.value.organ.name;
  if (caseDetail.value?.organs?.name) return caseDetail.value.organs.name;
  // Fallback to catalogs
  return (
    organs.value?.find((o: any) => o.id === caseDetail.value.organ_id)?.name ||
    caseDetail.value.organ_id
  );
});

const diagnosisName = computed(() => {
  if (!caseDetail.value?.diagnosis_id) return "N/A";
  // Prioritize the joined data
  if (caseDetail.value?.diagnosis?.name) return caseDetail.value.diagnosis.name;
  if (caseDetail.value?.diagnoses?.name) return caseDetail.value.diagnoses.name;
  // Fallback to catalogs
  return (
    diagnoses.value?.find((d: any) => d.id === caseDetail.value.diagnosis_id)
      ?.name || caseDetail.value.diagnosis_id
  );
});

useHead({
  title: () =>
    `${caseDetail.value?.diagnosis_id ? diagnosisName.value : tr("Ca bệnh")} · PathologyLib`,
});

onMounted(async () => {
  // The case query already includes its organ and diagnosis names. Catalogs only
  // feed the edit form, so they must not delay the case itself.
  if (editRequested.value && !profile.value) await loadProfile();
  await loadData();
  loadAll().catch(console.error);
});

const loadData = async () => {
  loading.value = true;
  loadError.value = false;
  try {
    const { data, error } = await supabase
      .from("case_versions")
      .select("*, organ:organs(id, name), diagnosis:diagnoses(id, name)")
      .eq("id", id)
      .maybeSingle();
    // 22P02: the address does not contain a valid case id.
    if (error && error.code !== "22P02") throw error;
    if (!data) {
      caseDetail.value = null;
      // An older link may point to a version that has since been replaced.
      const current = error ? null : await publishedVersionFor(id);
      if (current && current !== id) await router.replace(casePath(current));
      return;
    }
    const dbId = data.id;

    const { data: versions, error: versionsError } = await supabase
      .from("case_versions")
      .select("id, status, version_no")
      .eq("case_id", data.case_id)
      .neq("id", dbId)
      .order("version_no", { ascending: false });
    if (versionsError) throw versionsError;
    otherVersions.value = versions ?? [];
    caseDetail.value = { ...data };

    // Continue in the draft that already exists instead of starting another one.
    if (isEditing.value && openVersion.value) {
      await router.replace(casePath(openVersion.value.id, true));
      return;
    }

    // Add to catalogs if missing (so that v-autocomplete can show the name)
    if (caseDetail.value.organ_id) {
      const organData = caseDetail.value.organ || caseDetail.value.organs;
      if (
        organData &&
        !organs.value.some((o: any) => o.id === caseDetail.value.organ_id)
      ) {
        organs.value.push({
          id: caseDetail.value.organ_id,
          name: organData.name,
        });
      }
    }

    if (caseDetail.value.diagnosis_id) {
      const diagData = caseDetail.value.diagnosis || caseDetail.value.diagnoses;
      if (
        diagData &&
        !diagnoses.value.some(
          (d: any) => d.id === caseDetail.value.diagnosis_id,
        )
      ) {
        diagnoses.value.push({
          id: caseDetail.value.diagnosis_id,
          name: diagData.name,
        });
      }
    }

    // Fetch tags
    const { data: tagData } = await supabase
      .from("case_version_tags")
      .select("tag_id")
      .eq("version_id", dbId);

    if (tagData) {
      selectedTagIds.value = tagData.map((t: any) => t.tag_id);
    }
  } catch (e) {
    console.error(e);
    loadError.value = true;
  } finally {
    loading.value = false;
    markSaved();
  }
};

const onSave = async (): Promise<string> => {
  saving.value = true;
  try {
    // Check this first: a new diagnosis must not be left behind by a refused save.
    if (!caseDetail.value.microscopic_description?.trim())
      throw new Error("Cần nhập mô tả vi thể.");
    const diagnosisId = await resolveDiagnosisId(caseDetail.value.diagnosis_id);
    if (!caseDetail.value.organ_id || !diagnosisId)
      throw new Error("Cần chọn cơ quan và chẩn đoán.");
    caseDetail.value.diagnosis_id = diagnosisId;

    const versionId = await saveVersion(caseDetail.value.id, {
      organId: caseDetail.value.organ_id,
      diagnosisId,
      description: caseDetail.value.microscopic_description,
      note: caseDetail.value.note,
      tagIds: selectedTagIds.value,
    });
    markSaved();
    return versionId;
  } catch (e: any) {
    throw new Error(e.message || "Lỗi khi lưu");
  } finally {
    saving.value = false;
  }
};

// Leave the form for the version that now holds the changes.
const showVersion = async (versionId: string, edit = false) => {
  if (versionId !== id) {
    await router.push(casePath(versionId, edit));
    return;
  }
  isEditing.value = edit;
  await loadData();
};

const handleSave = async () => {
  try {
    const versionId = await onSave();
    alert(
      versionId !== id
        ? "Đã lưu thành bản nháp mới. Nội dung đang công khai chưa thay đổi."
        : "Đã lưu nháp",
    );
    await showVersion(versionId);
  } catch (e: any) {
    alert(e.message);
  }
};

// Save, then submit or publish. When only the second step fails, continue in the
// saved draft so that the changes stay on screen.
const saveThen = async (
  action: (versionId: string) => Promise<void>,
  failure: string,
) => {
  let savedId: string | null = null;
  try {
    savedId = await onSave();
    saving.value = true;
    await action(savedId);
    return savedId;
  } catch (e: any) {
    alert(failure + e.message);
    if (savedId) await showVersion(savedId, true);
    return null;
  } finally {
    saving.value = false;
  }
};

const handleSubmitReview = async () => {
  if (
    !confirm(
      "Gửi duyệt phiên bản này? Bạn sẽ không thể chỉnh sửa cho đến khi được duyệt hoặc yêu cầu sửa đổi.",
    )
  )
    return;
  if (!(await saveThen(submitForReview, "Lỗi gửi duyệt: "))) return;
  alert("Đã gửi duyệt thành công!");
  router.push("/");
};

const handlePublishNow = async () => {
  if (
    !confirm(
      "Xuất bản ngay phiên bản này? Ca bệnh sẽ hiển thị công khai cho người dùng.",
    )
  )
    return;
  const versionId = await saveThen(publishNow, "Lỗi xuất bản: ");
  if (!versionId) return;
  alert("Đã xuất bản thành công!");
  await showVersion(versionId);
};

const handleDiscardDraft = async () => {
  if (
    !confirm("Bỏ bản nháp này? Bản đang công khai của ca vẫn được giữ nguyên.")
  )
    return;
  try {
    await discardDraft(caseDetail.value.id);
    markSaved();
    await router.push(casePath(publicVersion.value!.id));
  } catch (e: any) {
    alert("Lỗi khi bỏ bản nháp: " + e.message);
  }
};

const handleDelete = async () => {
  if (
    !confirm(
      "Bạn có chắc muốn xóa ca bệnh này?\nMọi phiên bản của ca, kể cả bản đang công khai, sẽ bị xóa và không thể hoàn tác!",
    )
  )
    return;
  try {
    await deleteCase(caseDetail.value.case_id);
    markSaved();
    alert("Đã xóa ca bệnh thành công!");
    router.push("/");
  } catch (e: any) {
    alert("Lỗi khi xóa: " + e.message);
  }
};

const toggleEdit = () => {
  if (isEditing.value) {
    if (hasChanges.value && !confirm("Hủy bỏ các thay đổi?")) return;
    isEditing.value = false;
    loadData(); // reload discard changes
  } else if (openVersion.value) {
    router.push(casePath(openVersion.value.id, true));
  } else {
    isEditing.value = true;
    markSaved();
  }
};
</script>

<template>
  <div class="container">
    <div v-if="loading" class="loading">{{ tr('Đang tải...') }}</div>
    <div v-else-if="!caseDetail && loadError" class="error" role="alert">
      {{ tr('Không tải được ca bệnh. Vui lòng kiểm tra kết nối mạng.') }}
      <button class="btn" @click="loadData">{{ tr('Thử lại') }}</button>
    </div>
    <div v-else-if="!caseDetail" class="error">{{ tr('Không tìm thấy ca bệnh') }}</div>
    <div v-else class="detail-card">
      <div class="actions-header">
        <NuxtLink :to="libraryPath" class="back-link">{{ tr('← Quay lại danh sách') }}</NuxtLink>
        <div v-if="canEditCase || isEditing" class="edit-actions">
          <button v-if="!isEditing" @click="toggleEdit" class="btn btn-edit">
            {{ openVersion ? tr('Mở bản nháp') : tr('Chỉnh sửa') }}
          </button>
          <button v-else @click="toggleEdit" class="btn btn-cancel">{{ tr('Hủy') }}</button>
        </div>
      </div>

      <p v-if="publicVersion" class="version-note">
        {{ tr('Đây không phải bản đang công khai.') }}
        <NuxtLink :to="casePath(publicVersion.id)">{{ tr('Xem bản công khai') }}</NuxtLink>
      </p>
      <p
        v-if="caseDetail.status === 'draft' && caseDetail.review_comment"
        class="version-note"
      >
        <strong>{{ tr('Lý do trả lại:') }}</strong> {{ caseDetail.review_comment }}
      </p>

      <template v-if="!isEditing">
        <!-- DETAIL VIEW -->
        <div class="header">
          <h1 class="title">{{ diagnosisName }}</h1>
          <span class="status-badge">{{ tr(caseStatusLabel(caseDetail.status)) }}</span>
        </div>

        <div class="meta-grid">
          <div class="meta-item">
            <span class="label">{{ tr('Cơ quan:') }}</span>
            <span class="value">{{ organName }}</span>
          </div>
          <div class="meta-item">
            <span class="label">{{ tr('Ngày cập nhật:') }}</span>
            <span class="value">{{
              new Date(caseDetail.updated_at).toLocaleDateString("vi-VN")
            }}</span>
          </div>
        </div>

        <div class="section">
          <h2>{{ tr('Mô tả vi thể') }}</h2>
          <div class="content description-box">
            {{ caseDetail.microscopic_description }}
          </div>
        </div>

        <div class="section" v-if="caseDetail.note">
          <h2>{{ tr('Ghi chú') }}</h2>
          <div class="content">
            {{ caseDetail.note }}
          </div>
        </div>
      </template>
      <template v-else>
        <!-- EDIT VIEW -->
        <h1 class="page-title">
          Biên tập: {{ caseDetail.id?.substring(0, 8) }}...
        </h1>
        <div class="status-bar">
          Trạng thái hiện tại: <strong>{{ caseStatusLabel(caseDetail.status) }}</strong>
          <template v-if="savesAsDraft">
            · Khi lưu, thay đổi nằm trong bản nháp mới; bản này giữ nguyên.
          </template>
        </div>

        <div class="form-layout">
          <div class="main-column">
            <div class="form-group">
              <label for="case-description">Mô tả vi thể</label>
              <textarea
                id="case-description"
                v-model="caseDetail.microscopic_description"
                rows="15"
                class="input-control"
              ></textarea>
            </div>
            <div class="form-group">
              <label for="case-note">Ghi chú</label>
              <textarea
                id="case-note"
                v-model="caseDetail.note"
                rows="3"
                class="input-control"
              ></textarea>
            </div>
          </div>

          <div class="side-column">
            <div class="panel">
              <div class="form-group">
                <label>Cơ quan</label>
                <v-autocomplete
                  v-model="caseDetail.organ_id"
                  :items="organs"
                  item-title="name"
                  item-value="id"
                  placeholder="Chọn cơ quan"
                  variant="outlined"
                  density="comfortable"
                  hide-details
                  clearable
                  :custom-filter="vietnameseFilter"
                />
              </div>

              <div class="form-group">
                <label>Chẩn đoán</label>
                <v-combobox
                  v-model="caseDetail.diagnosis_id"
                  :items="diagnoses"
                  item-title="name"
                  item-value="id"
                  placeholder="Chọn hoặc nhập một chẩn đoán mới"
                  variant="outlined"
                  density="comfortable"
                  hide-details
                  clearable
                  :custom-filter="vietnameseFilter"
                />
              </div>

              <div class="form-group">
                <label>Thẻ</label>
                <TagSelector v-model="selectedTagIds" :tags="tags" />
              </div>
            </div>

            <div class="actions">
              <button
                @click="handleSave"
                :disabled="saving"
                class="btn btn-save"
              >
                {{ saving ? "Đang lưu..." : caseDetail.status === "in_review" ? "Lưu" : "Lưu Nháp" }}
              </button>
              <button
                v-if="caseDetail.status !== 'in_review'"
                @click="handleSubmitReview"
                :disabled="saving"
                class="btn btn-submit"
              >
                Gửi Duyệt
              </button>
              <button
                v-if="isAdmin"
                @click="handlePublishNow"
                :disabled="saving"
                class="btn btn-publish"
              >
                🚀 Xuất bản ngay
              </button>
              <button
                v-if="caseDetail.status === 'draft' && publicVersion"
                @click="handleDiscardDraft"
                :disabled="saving"
                class="btn btn-cancel"
              >
                Bỏ bản nháp
              </button>
              <button
                v-if="isAdmin"
                @click="handleDelete"
                :disabled="saving"
                class="btn btn-delete"
              >
                🗑 Xóa ca bệnh
              </button>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* Mix of styles from both components */
.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 40px 20px;
  font-family: sans-serif;
  color: #333;
}

.actions-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.version-note {
  margin: 0 0 20px;
  padding: 10px 14px;
  border-left: 4px solid #f59e0b;
  background: #fffbeb;
  white-space: pre-line;
}

.back-link {
  color: #666;
  text-decoration: none;
  font-size: 14px;
}

.back-link:hover {
  color: #000;
}

.detail-card {
  background: #fff;
  border-radius: 8px;
  padding: 24px;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 20px;
  border-bottom: 1px solid #eee;
  padding-bottom: 20px;
}

.title {
  margin: 0;
  font-size: 28px;
  color: #1a1a1a;
}

.status-badge {
  background: #eef2ff;
  color: #4f46e5;
  padding: 4px 12px;
  border-radius: 99px;
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  white-space: nowrap;
}

.meta-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 20px;
  margin-bottom: 30px;
  background: #f9fafb;
  padding: 20px;
  border-radius: 6px;
}

.meta-item {
  display: flex;
  flex-direction: column;
}

.label {
  font-size: 12px;
  text-transform: uppercase;
  color: #6b7280;
  margin-bottom: 4px;
  font-weight: 600;
}

.value {
  font-size: 16px;
  font-weight: 500;
}

.section {
  margin-bottom: 30px;
}

.section h2 {
  font-size: 18px;
  margin-bottom: 15px;
  color: #111;
  border-left: 4px solid #4f46e5;
  padding-left: 10px;
}

.content {
  line-height: 1.6;
  font-size: 16px;
  white-space: pre-wrap;
}

.description-box {
  background: #fff;
  border: 1px solid #e5e7eb;
  padding: 20px;
  border-radius: 6px;
}

.loading,
.error {
  text-align: center;
  padding: 40px;
  font-size: 18px;
  color: #666;
  background: #fff;
  border-radius: 8px;
}

/* Edit View styles */
.page-title {
  margin-bottom: 10px;
}

.status-bar {
  margin-bottom: 20px;
  background: #e0f2fe;
  color: #0369a1;
  padding: 8px 16px;
  border-radius: 4px;
}

.form-layout {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 30px;
}

@media (max-width: 768px) {
  .form-layout {
    grid-template-columns: 1fr;
  }
}

.input-control {
  width: 100%;
  padding: 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 15px;
}

.form-group {
  margin-bottom: 20px;
}

.form-group label {
  display: block;
  margin-bottom: 6px;
  font-weight: 600;
  color: #4b5563;
}

.panel {
  background: #f9fafb;
  padding: 20px;
  border-radius: 8px;
  border: 1px solid #e5e7eb;
  margin-bottom: 20px;
}

.actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.btn {
  padding: 12px;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-weight: 600;
}

.btn-edit {
  background: #047857;
  color: white;
  padding: 8px 16px;
}

.btn-save {
  background: #047857;
  color: white;
}

.btn-submit {
  background: #4f46e5;
  color: white;
}

.btn-publish {
  background: #15803d;
  color: white;
}

.btn-publish:hover {
  background: #166534;
}

.btn-cancel {
  background: white;
  border: 1px solid #ccc;
  padding: 8px 16px;
  color: #333;
}

.btn-delete {
  background: #dc2626;
  color: white;
}

.btn-delete:hover {
  background: #b91c1c;
}
</style>
