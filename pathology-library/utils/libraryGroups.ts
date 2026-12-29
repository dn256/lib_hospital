import { spokenText } from './icdoLookup'

export type LibraryGroup = { icon: string; title: string; color: string; organs: string[] }

// Each Library card groups organs by their name in the organs catalog. The last
// group takes every organ that no other group lists, so no case is left out.
export const LIBRARY_GROUPS: LibraryGroup[] = [
  {
    icon: 'mdi-heart-pulse',
    title: 'Tim mạch',
    color: '#e74c3c',
    organs: ['Tim'],
  },
  {
    icon: 'mdi-lungs',
    title: 'Hô hấp',
    color: '#3498db',
    organs: ['Phế quản - Phổi'],
  },
  {
    icon: 'mdi-stomach',
    title: 'Tiêu hóa',
    color: '#27ae60',
    organs: ['Thực quản', 'Dạ dày', 'Đại tràng', 'Tiêu hoá chung', 'Gan - Mật', 'Tuyến tuỵ'],
  },
  {
    icon: 'mdi-brain',
    title: 'Thần kinh',
    color: '#9b59b6',
    organs: ['Thần kinh trung ương'],
  },
  {
    icon: 'mdi-bone',
    title: 'Cơ xương khớp',
    color: '#f39c12',
    organs: ['Xương', 'Sụn', 'Mô mềm'],
  },
  {
    icon: 'mdi-water',
    title: 'Tiết niệu - Nam khoa',
    color: '#1abc9c',
    organs: ['Thận - Niệu quản', 'Sinh thiết thận', 'Bàng quang', 'Tuyến tiền liệt', 'Tinh hoàn', 'Dương vật'],
  },
  {
    icon: 'mdi-ribbon',
    title: 'Vú - Phụ khoa',
    color: '#d6457f',
    organs: ['Tuyến vú', 'Tử cung', 'Buồng trứng', 'Âm hộ - Âm đạo'],
  },
  {
    icon: 'mdi-hand-back-left-outline',
    title: 'Da',
    color: '#c0785a',
    organs: ['Da & TP phụ thuộc'],
  },
  {
    icon: 'mdi-ear-hearing',
    title: 'Đầu cổ - Mắt',
    color: '#4f6bd8',
    organs: ['Tai mũi họng', 'Răng hàm mặt', 'Tuyến nước bọt', 'Mắt'],
  },
  {
    icon: 'mdi-butterfly-outline',
    title: 'Nội tiết',
    color: '#7f8c2d',
    organs: ['Tuyến giáp', 'Tuyến thượng thận', 'Tuyến yên'],
  },
  {
    icon: 'mdi-blood-bag',
    title: 'Hạch - Lách - Ức',
    color: '#a93226',
    organs: ['Hạch', 'Lách', 'Tuyến ức'],
  },
  {
    icon: 'mdi-dots-horizontal',
    title: 'Khác',
    color: '#64748b',
    organs: [],
  },
]

const groupByOrgan = new Map(LIBRARY_GROUPS.flatMap(group => group.organs.map(organ => [spokenText(organ), group] as const)))

/** The group of an organ. Capitals, spacing, punctuation and the place of a tone mark (tuỵ/tụy) do not matter. */
export const libraryGroupOf = (organName: string) => groupByOrgan.get(spokenText(organName)) ?? LIBRARY_GROUPS.at(-1)!
