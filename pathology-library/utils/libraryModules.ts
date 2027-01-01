/** Every place that names a module uses these names, so a module is called the same everywhere. */
export const libraryModules = [
  { id: 'library', vi: 'Thư viện ca bệnh', en: 'Case library', icon: 'mdi-bookshelf', path: '/library' },
  { id: 'atlas', vi: 'Atlas giải phẫu bệnh', en: 'Pathology atlas', icon: 'mdi-microscope', path: '/atlas' },
  { id: 'hmmd', vi: 'Hóa mô miễn dịch', en: 'Immunohistochemistry', icon: 'mdi-test-tube', path: '/hmmd' },
  { id: 'icdo', vi: 'Tra mã ICD-O-4', en: 'ICD-O-4 codes', icon: 'mdi-code-tags', path: '/icdo' },
  { id: 'who', vi: 'Phân loại WHO', en: 'WHO classification', icon: 'mdi-book-open-page-variant', path: '/atlas?view=who' },
  { id: 'images', vi: 'Kho ảnh', en: 'Image galleries', icon: 'mdi-image-multiple-outline', path: '/atlas?view=images' },
  { id: 'documents', vi: 'Kho tài liệu', en: 'Document library', icon: 'mdi-file-document-multiple-outline', path: '/documents' },
] as const

export type LibraryModuleId = typeof libraryModules[number]['id']

export const libraryModule = (id: LibraryModuleId) => libraryModules.find(item => item.id === id)!
