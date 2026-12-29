/** Rules behind the ICD-O lookup page. Kept free of Vue so scripts/verify-icdo4.mjs can test them. */

export type IcdoChange = { type: string; Term?: string; 'ICDO3.2'?: string }
export type IcdoMorphology = {
  code: string
  legacyCode: string
  extension: string
  behaviour: string
  preferred: string
  terms: { type: string; term: string }[]
  codeReferences: string[]
  changes: IcdoChange[]
}
type DeletedCode = { 'ICDO3.2'?: string; Reason?: string }

const sameTerm = (a?: string, b?: string) => (a || '').toLowerCase() === (b || '').toLowerCase()
const isNewStem = (entry: IcdoMorphology) => entry.changes.some(change => change.type === 'new-four-digit')

/** Four-digit codes that already existed before ICD-O-4. */
export const existingStems = (entries: IcdoMorphology[]) => {
  const recorded = entries.flatMap(entry => entry.changes.map(change => change['ICDO3.2'] || ''))
  const unchanged = entries.filter(entry => entry.extension === '0' && !isNewStem(entry)).map(entry => entry.legacyCode)
  return new Set([...recorded, ...unchanged].filter(Boolean))
}

export type PreviousCode = {
  codes: string[]
  /** same: the term had this code. near: the term is new, this is the closest older group. none: no older code. */
  kind: 'same' | 'near' | 'none'
}

/**
 * The ICD-O-3.2 code of a term. Cutting the fifth character off is not enough:
 * some terms moved to another number or changed behaviour in ICD-O-4.
 */
export const previousCodes = (entry: IcdoMorphology, stems: Set<string>): PreviousCode => {
  const recorded = (matches: (change: IcdoChange) => boolean) => [...new Set(entry.changes
    .filter(change => change['ICDO3.2'] && matches(change))
    .map(change => change['ICDO3.2'] as string))]

  const own = recorded(change => sameTerm(change.Term, entry.preferred))
  if (own.length) return { codes: own, kind: 'same' }

  const stemExisted = stems.has(entry.legacyCode) && !isNewStem(entry)
  const isNewTerm = entry.changes.some(change => ['new-term', 'new-five-digit', 'new-four-digit'].includes(change.type) && sameTerm(change.Term, entry.preferred))
  if (stemExisted && !isNewTerm) return { codes: [entry.legacyCode], kind: 'same' }

  const related = recorded(() => true)
  if (related.length) return { codes: related, kind: 'near' }
  return stemExisted ? { codes: [entry.legacyCode], kind: 'near' } : { codes: [], kind: 'none' }
}

const compact = (value: string) => value.toUpperCase().replace(/[^A-Z0-9/]/g, '')

/** ICD-O-4 codes that took over a code withdrawn from ICD-O-3.2, e.g. 8210/3 -> 8211_/3. */
export const withdrawnTargets = (deleted: DeletedCode[]) => new Map(deleted.flatMap((item) => {
  const target = item.Reason?.match(/(\d{4})_\/(\d)/)
  return item['ICDO3.2'] && target ? [[item['ICDO3.2'], `${target[1]}/${target[2]}`] as [string, string]] : []
}))

/** The code inside a stored text such as "ICD-O: 8932/ 0." as "8932/0", or '' when there is none. */
export const cleanIcdoCode = (value: unknown) => {
  const found = String(value ?? '').toUpperCase().match(/(?<![A-Z0-9])(\d{4}[0-9A-Z]?)\s*\/\s*(\d)(?!\d)/)
  return found ? `${found[1]}/${found[2]}` : ''
}

/** Every morphology code of ICD-O-4 and the older codes it replaced, with the term each one stands for. */
export const icdoCodeTerms = (morphology: IcdoMorphology[], deleted: DeletedCode[]) => {
  const terms = new Map<string, string>()
  const add = (code?: string, term = '') => { if (code && !terms.has(code)) terms.set(code, term) }
  for (const entry of morphology) add(entry.code, entry.preferred)
  for (const entry of morphology) if (entry.extension === '0') add(entry.legacyCode, entry.preferred)
  for (const entry of morphology) for (const change of entry.changes) add(change['ICDO3.2'], change.Term)
  // Some older codes live on only in detailed codes: 8261/2 is now 82611/2.
  for (const entry of morphology) add(entry.legacyCode, entry.preferred)
  for (const item of deleted) add(item['ICDO3.2'])
  return terms
}

/** The term of a code, or undefined when there is no such code. /6 and /9 may follow any malignant code, so the table does not list them all. */
export const icdoTermOf = (terms: Map<string, string>, code: string) => terms.get(code) ?? terms.get(code.replace(/\/[69]$/, '/3'))

/** True when the query is a code, in the new or the old form, that leads to this entry. */
export const matchesCode = (entry: IcdoMorphology, query: string, withdrawn: Map<string, string>) => {
  const text = compact(query)
  if (!/^\d{3,4}[0-9A-Z]?(\/\d?)?$/.test(text)) return false
  const moved = withdrawn.get(text)
  if (moved && entry.legacyCode === moved) return true
  return entry.code.startsWith(text) || entry.legacyCode.startsWith(text)
    || entry.changes.some(change => (change['ICDO3.2'] || '').startsWith(text))
}

/** Whether the source table lists this site as a usual one for any term of the code. */
export const isUsualSite = (entry: IcdoMorphology, site: string) => {
  const group = site.slice(0, 3)
  return entry.codeReferences.some(reference => [...reference.matchAll(/(C\d\d)(?:\.(\d))?/g)]
    .some(match => match[1] === group && (!match[2] || match[2] === site.slice(4, 5))))
}

/** Site tiles. `site` is the code used until a more exact part is chosen. */
export type CommonSite = { group: string; site: string; name: string; icon: string; diagnoses: (string | [string, string])[] }

// [code, site]: this diagnosis belongs to a more exact site than the tile.
export const COMMON_SITES: CommonSite[] = [
  { group: 'C16', site: 'C16.9', name: 'Dạ dày', icon: 'stomach', diagnoses: ['81400/3', '82112/3', '84901/3', '84900/3', '84800/3', '81480/2', '89360/3', '96991/3', '96800/3', '82400/3'] },
  { group: 'C18', site: 'C18.9', name: 'Đại tràng', icon: 'colon', diagnoses: ['81400/3', '84800/3', '84900/3', '82110/0', '82630/0', '82610/0', '82130/0', '82131/0', '82200/0', '82400/3'] },
  { group: 'C22', site: 'C22.0', name: 'Gan', icon: 'liver', diagnoses: ['81700/3', ['81600/3', 'C22.1'], '81800/3', '81700/0', '89700/3', '91200/0', '91200/3', '81400/6'] },
  { group: 'C25', site: 'C25.9', name: 'Tụy', icon: 'hpb', diagnoses: ['85000/3', '84520/3', '84531/0', '84531/3', '84701/0', '84414/0', '85500/3', '82400/3'] },
  { group: 'C34', site: 'C34.9', name: 'Phổi', icon: 'lung', diagnoses: ['81400/3', '80700/3', '80410/3', '80130/3', '82400/3', '80120/3', '82500/3', '85600/3', '81400/6'] },
  { group: 'C44', site: 'C44.9', name: 'Da', icon: 'skin', diagnoses: ['80900/3', '80700/3', '80700/2', '87200/3', '87431/3', '87440/3', '87200/0', '80525/0', '80700/0', '88320/0', '88320/1'] },
  { group: 'C49', site: 'C49.9', name: 'Mô mềm', icon: 'soft', diagnoses: ['88500/0', '88510/3', '88520/3', '88020/3', '88900/3', '90400/3', '88110/3', '95600/0', '95400/0', '93640/3'] },
  { group: 'C50', site: 'C50.9', name: 'Vú', icon: 'breast', diagnoses: ['85000/3', '85200/3', '84800/3', '85750/3', '85000/2', '85200/2', ['85400/3', 'C50.0'], '85030/0', '90100/0', '90200/0', '90200/3'] },
  { group: 'C53', site: 'C53.9', name: 'Cổ tử cung', icon: 'gyn', diagnoses: ['80850/3', '80700/3', '80770/2', '80770/0', '84830/3', '84830/2', '81400/3', '85600/3', '80410/3'] },
  { group: 'C56', site: 'C56.9', name: 'Buồng trứng', icon: 'gyn', diagnoses: ['84610/3', '84600/3', '83800/3', '83100/3', '84800/3', '84420/1', '84720/1', '84410/0', '84700/0', '90840/0', '90600/3', '86200/3'] },
  { group: 'C61', site: 'C61.9', name: 'Tuyến tiền liệt', icon: 'gu', diagnoses: ['8140A/3', '81480/2', '80410/3', '81200/3'] },
  { group: 'C64', site: 'C64.9', name: 'Thận', icon: 'kidney', diagnoses: ['83101/3', '82602/3', '83170/3', '83120/3', '82900/0', '88600/0', '89600/3'] },
  { group: 'C67', site: 'C67.9', name: 'Bàng quang', icon: 'urinary_male', diagnoses: ['81200/3', '81303/2', '81301/2', '81200/2', '81300/1', '80700/3', '81400/3'] },
  { group: 'C71', site: 'C71.9', name: 'Não', icon: 'cns', diagnoses: ['94402/3', '94007/3', '94501/3', '94210/1', '93910/3', ['94700/3', 'C71.6'], ['95300/0', 'C70.0'], '96808/3', '81400/6'] },
  { group: 'C73', site: 'C73.9', name: 'Tuyến giáp', icon: 'thyroid', diagnoses: ['82603/3', '83400/3', '83300/3', '83450/3', '82900/3', '80202/3', '83300/0', '83490/1'] },
  { group: 'C77', site: 'C77.9', name: 'Hạch', icon: 'heme', diagnoses: ['96800/3', '96900/3', '96501/3', '96730/3', '96870/3', '98230/3', '97020/3', '97140/3', '81400/6', '80700/6'] },
]

/** Lower case, with one spelling for tone marks that people place differently (tuỵ/tụy, hoá/hóa). */
const TONE_PLACEMENT: Record<string, string> = {
  'oà': 'òa', 'oá': 'óa', 'oả': 'ỏa', 'oã': 'õa', 'oạ': 'ọa',
  'uỳ': 'ùy', 'uý': 'úy', 'uỷ': 'ủy', 'uỹ': 'ũy', 'uỵ': 'ụy',
}
export const spokenText = (value: string) => ` ${value.normalize('NFC').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  .replace(/(?<!q)(o[àáảãạ]|u[ỳýỷỹỵ])(?= |$)/gu, match => TONE_PLACEMENT[match] || match)} `

/** Vietnamese words that differ only by tone (dày, đáy) are different words when the reader typed the marks. */
export const matchesTones = (spokenNames: string, query: string) => spokenText(query).trim().split(' ')
  .filter(word => /[^a-z0-9]/.test(word))
  .every(word => spokenNames.includes(` ${word} `))
