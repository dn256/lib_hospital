import { computed } from 'vue'
import { UI_ENGLISH } from '~/utils/uiEnglish'

const STORAGE_KEY = 'pathologylib-language'

export const useLibraryLanguage = () => {
  const locale = useState<'vi' | 'en'>(STORAGE_KEY, () => 'vi')
  const english = computed(() => locale.value === 'en')
  const label = (vi: string, en: string) => english.value ? en : vi
  /** Interface text: the English version when there is one, otherwise the text itself. */
  const tr = (vi: string) => english.value ? UI_ENGLISH[vi] ?? vi : vi

  const restoreLanguage = () => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === 'en') locale.value = 'en'
    } catch {
      // The current session can still switch languages.
    }
  }
  const changeLanguage = () => {
    locale.value = english.value ? 'vi' : 'en'
    try {
      localStorage.setItem(STORAGE_KEY, locale.value)
    } catch {
      // Keep the current selection in memory if storage is unavailable.
    }
  }
  return { locale, english, label, tr, restoreLanguage, changeLanguage }
}
