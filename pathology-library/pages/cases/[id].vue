<script setup lang="ts">
import { ref, computed, onMounted } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useSupabaseClient } from "~/composables/useSupabaseClient";
import { useCatalogs } from "~/composables/useCatalogs";
import { useCases } from "~/composables/useCases";
import { useVietnameseFilter } from "~/composables/useVietnameseFilter";
import { usePermissions } from "~/composables/usePermissions";
import { diagnosisParts, diagnosisSearchTerm, diagnosisText } from "~/utils/diagnosisTitle";

definePageMeta({ layout: "library", middleware: "auth" });

const { vietnameseFilter } = useVietnameseFilter();
const { english, label, tr } = useLibraryLanguage();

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
  search,
} = useCases();
const { organs, diagnoses, tags, loadAll, organChoices, resolveDiagnosisId } = useCatalogs();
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

// The code column decides the code. Until it is loaded, the code in the name is used.
const storedCode = computed(() => {
  const { diagnosis, diagnosis_id: diagnosisId } = caseDetail.value ?? {};
  return (diagnosis ?? diagnoses.value?.find((d: any) => d.id === diagnosisId))?.icdo_code;
});
// Shown in parts, and quoted whole below.
const title = computed(() => diagnosisParts(diagnosisName.value, storedCode.value));
const fullDiagnosis = computed(() => diagnosisText(diagnosisName.value, storedCode.value));
const isSplit = computed(() => !!(title.value.english || title.value.icdo));
const caseText = computed(() =>
  [fullDiagnosis.value, caseDetail.value?.microscopic_description, caseDetail.value?.note]
    .map(text => String(text || "").trim()).filter(Boolean).join("\n"),
);
const statusShown = computed(() => caseDetail.value?.status !== "published");
const organCases = computed(() => ({
  path: "/library",
  query: { ...(embedded && { embed: "1" }), organs: String(caseDetail.value?.organ_id ?? "") },
}));
const tagNames = computed(() =>
  tags.value.filter((tag: any) => selectedTagIds.value.includes(tag.id)).map((tag: any) => tag.name),
);

// The same disease in the other sources.
const sourceLinks = computed(() => {
  const q = diagnosisSearchTerm(title.value.english);
  const embed = embedded ? { embed: "1" } : {};
  return [
    ...(q
      ? [
          { text: tr("Atlas giải phẫu bệnh"), to: { path: "/atlas", query: { ...embed, q } } },
          { text: tr("Phân loại WHO"), to: { path: "/atlas", query: { ...embed, view: "who", q } } },
          { text: tr("Kho ảnh"), to: { path: "/atlas", query: { ...embed, view: "images", q } } },
        ]
      : []),
    ...(title.value.icdo
      ? [{ text: `${tr("Mã ICD-O")} ${title.value.icdo}`, to: { path: "/icdo", query: { ...embed, code: title.value.icdo } } }]
      : []),
  ];
});

const relatedCases = ref<{ id: string; name: string }[]>([]);
const loadRelated = async () => {
  relatedCases.value = [];
  const { organ_id: organId, case_id: caseId } = caseDetail.value ?? {};
  if (!organId) return;
  try {
    const rows = (await search({ organIds: [organId], status: ["published"], limit: 7 })) || [];
    relatedCases.value = rows
      .filter((row: any) => row.version_id && row.version_id !== id && row.case_id !== caseId)
      .slice(0, 5)
      .map((row: any) => ({
        id: row.version_id,
        name: diagnosisParts(
          row.diagnosis_name || row.diagnosis?.name ||
            diagnoses.value.find((item: any) => item.id === row.diagnosis_id)?.name,
        ).name,
      }))
      .filter((row: any) => row.name);
  } catch {
    // The list is only a shortcut; the case itself is complete without it.
  }
};

useHead({
  title: () =>
    `${caseDetail.value?.diagnosis_id ? title.value.name : tr("Ca bệnh")} · PathologyLib`,
});

onMounted(async () => {
  // The case query already includes its organ and diagnosis names. Catalogs only
  // feed the edit form, so they must not delay the case itself.
  if (editRequested.value && !profile.value) await loadProfile();
  await loadData();
  await loadAll().catch(console.error);
  await loadRelated();
});

const loadData = async () => {
  loading.value = true;
  loadError.value = false;
  try {
    const { data, error } = await supabase
      .from("case_versions")
      .select("*, organ:organs(id, name), diagnosis:diagnoses(id, name, icdo_code)")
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
          icdo_code: diagData.icdo_code,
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
  <div class="case-page">
    <div v-if="loading" class="message">{{ tr('Đang tải...') }}</div>
    <div v-else-if="!caseDetail && loadError" class="message" role="alert">
      <p>{{ tr('Không tải được ca bệnh. Vui lòng kiểm tra kết nối mạng.') }}</p>
      <button class="btn btn-cancel" @click="loadData">{{ tr('Thử lại') }}</button>
    </div>
    <div v-else-if="!caseDetail" class="message">
      <p>{{ tr('Không tìm thấy ca bệnh') }}</p>
      <NuxtLink :to="libraryPath">{{ tr('Về Thư viện ca bệnh') }}</NuxtLink>
    </div>
    <template v-else>
      <div class="case-bar">
        <nav :aria-label="tr('Vị trí trang')">
          <NuxtLink :to="libraryPath" class="back-link">
            <v-icon size="18">mdi-arrow-left</v-icon>{{ tr('Quay lại danh sách ca') }}
          </NuxtLink>
        </nav>
        <template v-if="canEditCase || isEditing">
          <button v-if="!isEditing" @click="toggleEdit" class="btn btn-edit">
            {{ openVersion ? tr('Mở bản nháp') : tr('Chỉnh sửa') }}
          </button>
          <button v-else @click="toggleEdit" class="btn btn-cancel">{{ tr('Hủy') }}</button>
        </template>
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

      <div v-if="!isEditing" class="case-layout">
        <!-- DETAIL VIEW -->
        <article class="case-main">
          <span v-if="statusShown" class="status-badge">{{ tr(caseStatusLabel(caseDetail.status)) }}</span>
          <h1>{{ english && title.english ? title.english : title.name }}</h1>
          <p v-if="title.english" class="case-english">{{ english ? title.name : title.english }}</p>
          <CopyButton :text="caseText" :label="tr('Sao chép tất cả')" class="copy-all" />

          <section>
            <header><h2>{{ tr('Mô tả vi thể') }}</h2><CopyButton :text="caseDetail.microscopic_description || ''" variant="text" /></header>
            <div class="content">{{ caseDetail.microscopic_description || tr('Không có mô tả') }}</div>
          </section>

          <section v-if="isSplit">
            <header><h2>{{ tr('Kết luận') }}</h2><CopyButton :text="fullDiagnosis" variant="text" /></header>
            <div class="content">{{ fullDiagnosis }}</div>
          </section>

          <section v-if="caseDetail.note">
            <header><h2>{{ tr('Ghi chú') }}</h2><CopyButton :text="caseDetail.note" variant="text" /></header>
            <div class="content">{{ caseDetail.note }}</div>
          </section>
        </article>

        <aside class="case-side">
          <dl>
            <div>
              <dt>{{ tr('Cơ quan') }}</dt>
              <dd><NuxtLink :to="organCases">{{ organName }}</NuxtLink></dd>
            </div>
            <div v-if="title.icdo">
              <dt>{{ tr('Mã ICD-O') }}</dt>
              <dd>{{ title.icdo }}</dd>
            </div>
            <div v-if="tagNames.length">
              <dt>{{ tr('Thẻ') }}</dt>
              <dd>{{ tagNames.join(', ') }}</dd>
            </div>
            <div>
              <dt>{{ tr('Ngày cập nhật') }}</dt>
              <dd>{{ new Date(caseDetail.updated_at).toLocaleDateString("vi-VN") }}</dd>
            </div>
          </dl>

          <section v-if="sourceLinks.length">
            <h2>{{ tr('Tra tiếp bệnh này') }}</h2>
            <ul>
              <li v-for="link in sourceLinks" :key="link.text"><NuxtLink :to="link.to">{{ link.text }}</NuxtLink></li>
            </ul>
          </section>

          <section v-if="relatedCases.length">
            <h2>{{ label(`Ca khác ở ${organName}`, `Other cases: ${organName}`) }}</h2>
            <ul>
              <li v-for="item in relatedCases" :key="item.id"><NuxtLink :to="casePath(item.id)">{{ item.name }}</NuxtLink></li>
            </ul>
            <NuxtLink :to="organCases" class="see-all">{{ tr('Xem tất cả ca cùng cơ quan') }}</NuxtLink>
          </section>
        </aside>
      </div>
      <div v-else class="edit-card">
        <!-- EDIT VIEW -->
        <h1 class="page-title">
          Chỉnh sửa ca bệnh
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
                  :items="organChoices(caseDetail.organ_id)"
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
                {{ saving ? "Đang lưu..." : caseDetail.status === "in_review" ? "Lưu" : "Lưu nháp" }}
              </button>
              <button
                v-if="caseDetail.status !== 'in_review'"
                @click="handleSubmitReview"
                :disabled="saving"
                class="btn btn-submit"
              >
                Gửi duyệt
              </button>
              <button
                v-if="isAdmin"
                @click="handlePublishNow"
                :disabled="saving"
                class="btn btn-publish"
              >
                Xuất bản ngay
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
                Xóa ca bệnh
              </button>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.case-page { width: min(var(--page-width), 100%); margin: 0 auto; padding: 22px var(--page-gutter) 56px; }
.message { padding: 40px; color: var(--ink-muted); background: #fff; border-radius: 16px; font-size: 1.0625rem; }
.message .btn { padding: 8px 16px; }
.case-bar { min-height: 40px; margin-bottom: 16px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.case-page a { color: #0b5f73; }
.case-page a:hover { text-decoration: underline; text-underline-offset: 3px; }
.case-page .back-link { color: #fff; }
.back-link { display: inline-flex; align-items: center; gap: 7px; font-size: 1rem; font-weight: 600; }
.version-note { margin: 0 0 20px; padding: 12px 16px; background: #fff6df; border: 1px solid #ecd590; border-radius: 6px; white-space: pre-line; }

.case-layout { display: grid; grid-template-columns: minmax(0, 1000px) minmax(280px, 340px); justify-content: space-between; align-items: start; gap: 24px; }
.case-main { padding: 34px 40px 40px; background: #fff; border-radius: 20px; box-shadow: 0 18px 44px rgba(2, 14, 26, .3); }
.status-badge { display: inline-block; margin-bottom: 10px; padding: 3px 10px; color: #6b4a00; background: #fdf0c8; border-radius: 4px; font-size: .85rem; font-weight: 600; }
.case-main h1 { margin: 0; color: var(--ink); font-size: clamp(1.6rem, 3vw, 2.1rem); line-height: 1.28; overflow-wrap: anywhere; }
.case-english { margin: 6px 0 0; color: #3b5a69; font-size: 1.125rem; font-style: italic; line-height: 1.45; }
.case-main section { margin-top: 30px; }
.copy-all { margin-top: 14px; }
.case-main section header { margin-bottom: 6px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.case-main h2 { margin: 0; color: var(--ink); font-size: 1.3rem; }
.content { max-width: 74ch; color: #1f313a; font-size: 1.0625rem; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }

.case-side { padding: 26px; display: grid; gap: 30px; background: #f5f8f9; border-radius: 20px; box-shadow: 0 18px 44px rgba(2, 14, 26, .3); }
.case-side dl { margin: 0; display: grid; gap: 14px; }
.case-side dt { color: var(--ink-muted); font-size: .9rem; }
.case-side dd { margin: 1px 0 0; color: var(--ink); font-weight: 600; }
.case-side h2 { margin: 0 0 4px; color: var(--ink); font-size: 1.15rem; }
.case-side ul { margin: 0; padding: 0; list-style: none; }
.case-side li { padding: 9px 0; border-top: 1px solid var(--line); font-size: .95rem; line-height: 1.5; }
.case-side .see-all { display: inline-block; margin-top: 6px; font-size: .95rem; font-weight: 600; }
.edit-card { padding: 28px 32px; background: #fff; border-radius: 20px; }

@media (max-width: 940px) {
  .case-layout { grid-template-columns: minmax(0, 1fr); gap: 32px; }
}
@media (max-width: 600px) {
  .case-main { padding: 22px 18px 26px; }
  .edit-card { padding: 20px 16px; }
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

.btn-edit,
.btn-save {
  color: #17455c;
  background: #fff;
  border: 1px solid #17455c;
}

.btn-submit {
  color: #fff;
  background: #17455c;
}

.btn-publish {
  color: #fff;
  background: var(--teal);
}

.btn-cancel {
  color: var(--ink);
  background: #fff;
  border: 1px solid #b9c9d0;
}

.btn-delete {
  color: #b42318;
  background: transparent;
  border: 1px solid #e3b9b5;
}

.btn-edit,
.btn-cancel {
  padding: 8px 16px;
}

.btn-edit:hover,
.btn-save:hover,
.btn-cancel:hover {
  background: #eef3f5;
}

.btn-delete:hover {
  background: #fdf1f0;
}
</style>
