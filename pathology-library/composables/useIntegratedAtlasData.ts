const CASE_SCRIPTS = [
  '/atlas-data/integrated-atlas.js',
  '/atlas-data/medical-vi.js',
  '/atlas-data/search-assistant.js',
]
const CATALOG_SCRIPTS = [
  '/atlas-data/who-catalog.js',
  '/atlas-data/webpathology-catalog.js',
]
/** Openly licensed images for every case, and the cases added in this project. */
const EXTENSION_URL = '/atlas-data/atlas-extension.json'

/** The entry of the WHO Classification of Tumours that a case belongs to. */
export interface AtlasWhoLink {
  bookId: number
  chapterId: number
  url: string
  edition: string
  volumeVi?: string
  sectionEn?: string
  entityEn: string
  /** 'broader' when WHO describes the case inside a wider entry. */
  relation: 'exact' | 'broader'
}

export interface AtlasImage {
  thumb: string
  full: string
  page: string
  title?: string
  author?: string
  license?: string
  licenseUrl?: string
}

let pendingCases: Promise<void> | undefined
let pendingCatalogs: Promise<void> | undefined

export const useIntegratedAtlasData = () => {
  const loaded = useState('integrated-atlas-loaded', () => false)
  const loading = useState('integrated-atlas-loading', () => false)
  const catalogsLoaded = useState('integrated-atlas-catalogs-loaded', () => false)
  const error = useState<string | null>('integrated-atlas-error', () => null)
  const images = useState<Record<string, AtlasImage[]>>('integrated-atlas-images', () => ({}))
  const atlas = useState<any>('integrated-atlas-data', () => null)
  const whoCatalog = useState<any>('integrated-who-catalog', () => null)
  const webPathologyCatalog = useState<any>('integrated-webpathology-catalog', () => null)
  const medicalVi = useState<any>('integrated-medical-vi', () => null)
  const searchAssistant = useState<any>('integrated-search-assistant', () => null)

  const loadScript = (src: string) => new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-atlas-src="${src}"]`)
    if (existing?.dataset.loaded === 'true') return resolve()
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error(`Không tải được ${src}`)), { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = src
    script.defer = true
    script.dataset.atlasSrc = src
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true'
      resolve()
    }, { once: true })
    script.addEventListener('error', () => {
      script.remove()
      reject(new Error(`Không tải được ${src}`))
    }, { once: true })
    document.head.appendChild(script)
  })

  const fetchCases = async () => {
    loading.value = true
    error.value = null
    try {
      // The Atlas still opens with its original cases if the extension cannot be read.
      const [extension] = await Promise.all([
        $fetch<any>(EXTENSION_URL).catch(() => null),
        ...CASE_SCRIPTS.map(loadScript),
      ])
      const globalWindow = window as any
      const original = globalWindow.INTEGRATED_ATLAS_DATA
      images.value = extension?.images || {}
      // Sources, corrections and picture labels for the original cases.
      const patches: Record<string, any> = extension?.patches || {}
      atlas.value = original && {
        ...original,
        chapters: [...(original.chapters || []), ...(extension?.chapters || [])],
        cases: [
          ...(original.cases || []).map((item: any) => ({ ...item, ...patches[item.id] })),
          ...(extension?.cases || []),
        ],
        // Sites within each organ, and the WHO entry of each tumour.
        sites: extension?.sites || {},
        whoLinks: { ...original.whoLinks, ...extension?.whoLinks },
      }
      medicalVi.value = globalWindow.MEDICAL_VI
      searchAssistant.value = globalWindow.ATLAS_SEARCH_ASSISTANT
      if (!atlas.value?.cases?.length) throw new Error('Kho dữ liệu Atlas rỗng hoặc không hợp lệ.')
      loaded.value = true
    } catch (loadError: any) {
      error.value = loadError?.message || 'Không thể tải dữ liệu Atlas.'
      throw loadError
    } finally {
      loading.value = false
    }
  }

  /** The cases and what is needed to search them. */
  const loadCases = async () => {
    if (!import.meta.client || loaded.value) return
    pendingCases ??= fetchCases().finally(() => { pendingCases = undefined })
    return pendingCases
  }

  /** The WHO and WebPathology indexes: much larger, and only needed by their own views. */
  const loadCatalogs = async () => {
    if (!import.meta.client || catalogsLoaded.value) return
    pendingCatalogs ??= Promise.all(CATALOG_SCRIPTS.map(loadScript)).then(() => {
      const globalWindow = window as any
      whoCatalog.value = markRaw(globalWindow.WHO_ATLAS_CATALOG)
      webPathologyCatalog.value = markRaw(globalWindow.WEBPATHOLOGY_CATALOG)
      catalogsLoaded.value = true
    }).finally(() => { pendingCatalogs = undefined })
    return pendingCatalogs
  }

  const load = async () => { await Promise.all([loadCases(), loadCatalogs()]) }

  return {
    loaded,
    catalogsLoaded,
    loading,
    error,
    atlas,
    images,
    whoCatalog,
    webPathologyCatalog,
    medicalVi,
    searchAssistant,
    loadCases,
    loadCatalogs,
    load,
  }
}
