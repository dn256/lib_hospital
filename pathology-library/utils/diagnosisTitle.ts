export type DiagnosisParts = { name: string; english: string; icdo: string }

const VIETNAMESE = /[À-ỹĐđ]/
// Grades, stages and scores stay in the name: only a disease name becomes the English line.
const NOT_A_NAME = /[:<>%]|^(?:grade|stage|class|type|typ|low|high)\b/i

const ICDO = /ICD-?O(?:-\d)?\s*:?\s*(\d{4,5})\s*\/\s*(\d)/gi

const tidy = (text: string) => text
  .replace(/\s+/g, ' ')
  .replace(/\s+([.,;])/g, '$1')
  .replace(/\.(?:\s*\.)+/g, '.')
  .replace(/^[\s.,;-]+|[\s.,;-]+$/g, '')

const parentheses = (text: string) => {
  const found: { start: number; end: number; inner: string }[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < text.length; index++) {
    if (text[index] === '(' && depth++ === 0) start = index
    if (text[index] === ')' && depth > 0 && --depth === 0) {
      found.push({ start, end: index + 1, inner: text.slice(start + 1, index).trim() })
    }
  }
  return found
}

/**
 * Splits a diagnosis such as "U cơ trơn. (Leiomyoma). ICD-O: 8890/0." into its parts, for display only.
 * Text that does not follow this pattern is returned whole as the name.
 */
export const diagnosisParts = (value: unknown): DiagnosisParts => {
  const full = String(value ?? '').trim()
  const codes = [...full.matchAll(ICDO)].map(match => `${match[1]}/${match[2]}`)
  const icdo = codes[0] ?? ''
  // A second, different code stays in the name so that it is not lost.
  let name = full.replace(ICDO, (text, code, behaviour) => `${code}/${behaviour}` === icdo ? '' : text)
  const english = parentheses(name)
    .filter(({ inner }) => !VIETNAMESE.test(inner) && !NOT_A_NAME.test(inner) && /[a-z]{6,}/i.test(inner))
    .pop()
  if (english) name = `${name.slice(0, english.start)} ${name.slice(english.end)}`
  name = tidy(name)
  if (!name) return { name: full, english: '', icdo: '' }
  return { name, english: english?.inner ?? '', icdo }
}

/** The part of the English name that other sources are likely to list. */
export const diagnosisSearchTerm = (english: string) => english
  .replace(/\([^()]*\)/g, ' ')
  .split(/[,;(/]|\s-\s/)[0]!
  .replace(/^(?:invasive|infiltrating|conventional)\s+/i, '')
  .replace(/\s+(?:WHO\s+)?grade\s+\S+$/i, '')
  .replace(/\s+of\s+(?:the\s+)?[a-z]+\.?$/i, '')
  .replace(/\s+/g, ' ')
  .trim()
