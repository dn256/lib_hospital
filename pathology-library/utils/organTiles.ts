// Icon and colour of an organ tile, the same in every source. Keys are the organ
// ids of the Atlas and of the immunohistochemistry cases, and the organ names of
// the marker profiles.
const styles: [string, string, string[]][] = [
  ['mdi-view-grid-outline', '#8a6d10', ['all']],
  ['mdi-lungs', '#3498db', ['lung', 'mediastinum', 'Phổi']],
  ['mdi-stomach', '#27ae60', ['uppergi', 'colon', 'stomach', 'esophagus', 'small_bowel', 'colorectal', 'Dạ dày - thực quản']],
  ['mdi-water-outline', '#b7791f', ['hpb', 'liver', 'biliary_pancreas', 'Gan']],
  ['mdi-brain', '#9b59b6', ['cns', 'Thần kinh']],
  ['mdi-bone', '#f39c12', ['soft', 'bone_soft_tissue', 'peritoneum_retroperitoneum', 'Mô mềm']],
  ['mdi-water', '#1abc9c', ['gu', 'kidney', 'urinary_male', 'Thận', 'Tiết niệu', 'Tinh hoàn']],
  ['mdi-ribbon', '#d6457f', ['breast', 'Vú']],
  ['mdi-gender-female', '#c2417c', ['gyn', 'gynecologic', 'Phụ khoa']],
  ['mdi-hand-back-left-outline', '#c0785a', ['skin', 'Da']],
  ['mdi-ear-hearing', '#4f6bd8', ['headneck', 'head_neck', 'Đầu cổ']],
  ['mdi-eye-outline', '#4f6bd8', ['eye']],
  ['mdi-butterfly-outline', '#7f8c2d', ['thyroid', 'endocrine', 'Tuyến giáp', 'Thượng thận', 'Thần kinh nội tiết']],
  ['mdi-blood-bag', '#a93226', ['heme', 'hematolymphoid', 'Huyết học']],
  ['mdi-bacteria-outline', '#e74c3c', ['inflammation']],
  ['mdi-heart-pulse', '#b4434b', ['cardio']],
]
const byOrgan = new Map(styles.flatMap(([icon, color, ids]) => ids.map(id => [id, { icon, color }] as const)))

export const organTileStyle = (id: string) => byOrgan.get(id) || { icon: 'mdi-dots-horizontal', color: '#64748b' }
