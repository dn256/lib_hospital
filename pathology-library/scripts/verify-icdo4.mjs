import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { cleanIcdoCode, COMMON_SITES, existingStems, icdoCodeTerms, icdoTermOf, isUsualSite, matchesCode, matchesTones, previousCodes, spokenText, withdrawnTargets } from '../utils/icdoLookup.ts'
import { ICDO_MORPHOLOGY_NAMES, ICDO_TOPOGRAPHY_NAMES } from '../utils/icdoVietnameseNames.ts'

const data = JSON.parse(await readFile(new URL('../public/icdo-data/icdo4-catalog.json', import.meta.url), 'utf8'))

const normalize = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .toLowerCase()
  .replace(/[^a-z0-9/]+/g, ' ')
  .trim()

const aliases = {
  bcc: 'basal cell carcinoma',
  scc: 'squamous cell carcinoma',
  hcc: 'hepatocellular carcinoma',
  ptc: 'papillary thyroid carcinoma',
  gist: 'gastrointestinal stromal tumour',
  dlbcl: 'diffuse large b cell lymphoma',
}

const morphologySearch = (query) => {
  const normalized = normalize(aliases[normalize(query)] || query)
  const compact = normalize(query).replace(/[^a-z0-9/]/g, '')
  return data.morphology.filter((entry) => {
    const fields = [entry.code, entry.legacyCode, ...entry.terms.map(term => term.term)].map(normalize).join(' ')
    return fields.includes(normalized)
      || entry.code.replace(/[^A-Z0-9/]/g, '').toLowerCase().includes(compact)
      || entry.legacyCode.replace(/[^A-Z0-9/]/g, '').toLowerCase().includes(compact)
  })
}

const topographySearch = (query) => {
  const normalized = normalize(query)
  return data.topography.filter(entry => normalize([entry.code, ...entry.terms.map(term => term.term)].join(' ')).includes(normalized))
}

assert.equal(data.meta.edition, 'ICD-O-4')
assert.equal(data.meta.releaseDate, '2026-07-20')
assert.equal(data.morphology.length, data.meta.morphologyCodeCount)
assert.ok(data.morphology.length > 2300)
assert.equal(data.topography.length, 337)
assert.equal(data.optionalTopography.length, 381)
assert.equal(new Set(data.morphology.map(entry => entry.code)).size, data.morphology.length)
assert.equal(new Set(data.topography.map(entry => entry.code)).size, data.topography.length)
assert.ok(data.morphology.every(entry => /^\d{4}[0-9A-Z]\/[0-9A-Z]$/.test(entry.code)))
assert.ok(data.topography.every(entry => /^C[0-9]{2}(?:\.[0-9])?$/.test(entry.code)))

const expectedMorphology = {
  bcc: '80900/3',
  scc: '80700/3',
  hcc: '81700/3',
  ptc: '82603/3',
  gist: '89360/3',
  dlbcl: '96800/3',
  '8140/3': '81400/3',
}
for (const [query, code] of Object.entries(expectedMorphology)) {
  assert.ok(morphologySearch(query).some(entry => entry.code === code), `${query} must resolve to ${code}`)
}
assert.equal(morphologySearch('bcc')[0]?.code, '80900/3', 'BCC must rank basal cell carcinoma first')

for (const [query, code] of Object.entries({ lung: 'C34.9', breast: 'C50.9', stomach: 'C16.9', liver: 'C22.0', thyroid: 'C73.9' })) {
  assert.ok(topographySearch(query).some(entry => entry.code === code), `${query} must resolve to ${code}`)
}

// Lookup rules: ICD-O-3.2 codes, retired codes, site tiles and Vietnamese names.
const byCode = new Map(data.morphology.map(entry => [entry.code, entry]))
const siteCodes = new Set(data.topography.map(entry => entry.code))
const stems = existingStems(data.morphology)
const previous = code => previousCodes(byCode.get(code), stems)
assert.deepEqual(previous('81400/3'), { codes: ['8140/3'], kind: 'same' })
assert.deepEqual(previous('80710/1'), { codes: ['8071/3'], kind: 'same' }, 'keratoacanthoma was 8071/3, never 8071/1')
assert.deepEqual(previous('82110/3'), { codes: ['8210/3'], kind: 'same' })
assert.equal(previous('80202/3').kind, 'near')
assert.equal(previous('80850/2').kind, 'none')

const withdrawn = withdrawnTargets(data.deletedMorphologyCodes)
const byOldCode = query => data.morphology.filter(entry => matchesCode(entry, query, withdrawn)).map(entry => entry.code)
for (const [query, code] of Object.entries({ '8140/3': '81400/3', '8081/2': '80700/2', '8042/3': '80410/3', '8071/3': '80710/1', '8210/3': '82110/3', '8140a/3': '8140A/3' })) {
  assert.ok(byOldCode(query).includes(code), `${query} must lead to ${code}`)
}
assert.deepEqual(byOldCode('81400/3'), ['81400/3'])
assert.equal(byOldCode('gist').length, 0)
assert.ok(matchesTones(spokenText('Ung thư biểu mô tế bào đáy'), 'ung thư đáy'))
assert.ok(!matchesTones(spokenText('Ung thư biểu mô tế bào đáy của da'), 'ung thư dạ dày'))
assert.equal(spokenText('Tuỵ, hoá'), ' tụy hóa ')
assert.ok(isUsualSite(byCode.get('81700/3'), 'C22.0'))

// Codes as they are written in the diagnosis catalog
for (const [text, code] of Object.entries({ 'ICD-O: 8932/ 0': '8932/0', 'ICD-O: 90845/ 0.': '90845/0', '8140a/3': '8140A/3', 'ICD-O: 8---/ 6': '', 'ICD-O:': '', '18932/01': '' })) {
  assert.equal(cleanIcdoCode(text), code, `"${text}"`)
}
const codeTerms = icdoCodeTerms(data.morphology, data.deletedMorphologyCodes)
for (const code of ['8071/3', '80710/3', '90845/0', '8042/3', '8600/3']) assert.ok(codeTerms.has(code), `${code} must be known`)
for (const code of ['9992/0', '9994/0', '9995/0', '8721/0', '8640/0', '9670/3']) assert.ok(!codeTerms.has(code), `${code} is not an ICD-O code`)
assert.equal(codeTerms.get('8600/3'), 'Thecoma, malignant')
assert.equal(codeTerms.get('8261/2'), 'Villous adenoma, high-grade')
assert.equal(codeTerms.get('8263/2'), 'Tubulovillous adenoma, high-grade')
assert.ok(icdoTermOf(codeTerms, '8144/6'), 'metastatic behaviour may follow any malignant code')
assert.equal(icdoTermOf(codeTerms, '8721/0'), undefined)

for (const item of COMMON_SITES) {
  assert.ok(siteCodes.has(item.site), `${item.site} must exist`)
  for (const [code, site] of item.diagnoses.map(value => [value].flat())) {
    assert.ok(byCode.has(code), `${code} must exist`)
    assert.ok(!site || siteCodes.has(site), `${site} must exist`)
  }
}
for (const [names, entries] of [[ICDO_MORPHOLOGY_NAMES, data.morphology], [ICDO_TOPOGRAPHY_NAMES, data.topography]]) {
  const terms = new Set(entries.map(entry => entry.preferred.toLowerCase()))
  for (const name of Object.keys(names)) assert.ok(terms.has(name), `"${name}" must be a preferred term`)
}

console.log(`ICD-O-4 verified: ${data.morphology.length} morphology codes, ${data.topography.length} standard topography codes, ${data.optionalTopography.length} optional topography codes.`)
