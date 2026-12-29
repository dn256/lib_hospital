import { ICDO_MORPHOLOGY_NAMES, ICDO_TOPOGRAPHY_NAMES } from './icdoVietnameseNames'

export type TranslationStatus = 'curated' | 'source-only'

export type IcdoTranslation = {
  text: string
  status: TranslationStatus
}

const EXACT: Record<string, string> = {
  'neoplasm, benign': 'Tân sinh lành tính',
  'neoplasm, uncertain whether benign or malignant': 'Tân sinh chưa xác định lành tính hay ác tính',
  'neoplasm, malignant, nos': 'Tân sinh ác tính, không định loại khác (NOS)',
  'neoplasm, metastatic': 'Tân sinh di căn',
  'neoplasm, malignant, uncertain whether primary or metastatic': 'Tân sinh ác tính, chưa xác định nguyên phát hay di căn',
  'adenocarcinoma, nos': 'Ung thư biểu mô tuyến, không định loại khác (NOS)',
  'squamous cell carcinoma, nos': 'Ung thư biểu mô tế bào gai, không định loại khác (NOS)',
  'basal cell carcinoma, nos': 'Ung thư biểu mô tế bào đáy, không định loại khác (NOS)',
  'basal cell tumour': 'U tế bào đáy',
  'pigmented basal cell carcinoma': 'Ung thư biểu mô tế bào đáy sắc tố',
  'basal cell carcinoma with adnexal differentiation': 'Ung thư biểu mô tế bào đáy biệt hóa phần phụ da',
  'superficial basal cell carcinoma': 'Ung thư biểu mô tế bào đáy thể nông',
  'multifocal superficial basal cell carcinoma': 'Ung thư biểu mô tế bào đáy thể nông đa ổ',
  'infiltrating basal cell carcinoma, nos': 'Ung thư biểu mô tế bào đáy thể thâm nhiễm, không định loại khác (NOS)',
  'infiltrating basal cell carcinoma, non-sclerosing': 'Ung thư biểu mô tế bào đáy thể thâm nhiễm, không xơ hóa',
  'basal cell carcinoma, sclerosing/morphoeic': 'Ung thư biểu mô tế bào đáy thể xơ hóa/dạng xơ cứng',
  'basal cell carcinoma, sarcomatoid': 'Ung thư biểu mô tế bào đáy dạng sarcoma',
  'basosquamous carcinoma': 'Ung thư biểu mô đáy-vảy',
  'basal cell carcinoma, nodular': 'Ung thư biểu mô tế bào đáy thể nốt',
  'basal cell carcinoma, micronodular': 'Ung thư biểu mô tế bào đáy thể vi nốt',
  'hepatocellular carcinoma, nos': 'Ung thư biểu mô tế bào gan, không định loại khác (NOS)',
  'renal cell carcinoma, nos': 'Ung thư biểu mô tế bào thận, không định loại khác (NOS)',
  'urothelial carcinoma, nos': 'Ung thư biểu mô đường niệu, không định loại khác (NOS)',
  'papillary thyroid carcinoma, nos': 'Ung thư biểu mô tuyến giáp thể nhú, không định loại khác (NOS)',
  'papillary thyroid carcinoma': 'Ung thư biểu mô tuyến giáp thể nhú',
  'follicular thyroid carcinoma': 'Ung thư biểu mô tuyến giáp thể nang',
  'medullary thyroid carcinoma': 'Ung thư biểu mô tuyến giáp thể tủy',
  'anaplastic thyroid carcinoma': 'Ung thư biểu mô tuyến giáp không biệt hóa',
  'non-invasive follicular thyroid neoplasm with papillary-like nuclear features': 'Tân sinh tuyến giáp dạng nang không xâm nhập với đặc điểm nhân dạng nhú (NIFTP)',
  'invasive breast carcinoma of no special type': 'Ung thư biểu mô tuyến vú xâm nhập, týp không đặc hiệu (NST)',
  'infiltrating duct carcinoma, nos': 'Ung thư biểu mô tuyến thể ống xâm nhập, không định loại khác (NOS)',
  'ductal carcinoma in situ, nos': 'Ung thư biểu mô thể ống tại chỗ, không định loại khác (NOS)',
  'lobular carcinoma in situ, nos': 'Ung thư biểu mô thể thùy tại chỗ, không định loại khác (NOS)',
  'invasive lobular carcinoma, nos': 'Ung thư biểu mô thể thùy xâm nhập, không định loại khác (NOS)',
  'small cell carcinoma, nos': 'Ung thư biểu mô tế bào nhỏ, không định loại khác (NOS)',
  'large cell neuroendocrine carcinoma': 'Ung thư biểu mô thần kinh nội tiết tế bào lớn',
  'neuroendocrine tumour, nos': 'U thần kinh nội tiết, không định loại khác (NOS)',
  'neuroendocrine carcinoma, nos': 'Ung thư biểu mô thần kinh nội tiết, không định loại khác (NOS)',
  'gastrointestinal stromal tumour': 'U mô đệm dạ dày-ruột',
  'gastrointestinal stromal tumour, nos': 'U mô đệm dạ dày-ruột, không định loại khác (NOS)',
  'diffuse large b-cell lymphoma, nos': 'U lympho tế bào B lớn lan tỏa, không định loại khác (NOS)',
  'follicular lymphoma, nos': 'U lympho dạng nang, không định loại khác (NOS)',
  'mantle cell lymphoma': 'U lympho tế bào vỏ nang',
  'marginal zone lymphoma, nos': 'U lympho vùng rìa, không định loại khác (NOS)',
  'classical hodgkin lymphoma': 'U lympho Hodgkin cổ điển',
  'glioblastoma, nos': 'U nguyên bào thần kinh đệm, không định loại khác (NOS)',
  'meningioma, nos': 'U màng não, không định loại khác (NOS)',
  'schwannoma, nos': 'U bao Schwann, không định loại khác (NOS)',
  'leiomyoma, nos': 'U cơ trơn, không định loại khác (NOS)',
  'leiomyosarcoma, nos': 'Sarcoma cơ trơn, không định loại khác (NOS)',
  'lipoma, nos': 'U mỡ, không định loại khác (NOS)',
  'liposarcoma, nos': 'Sarcoma mỡ, không định loại khác (NOS)',
  'osteosarcoma, nos': 'Sarcoma xương, không định loại khác (NOS)',
  'chondrosarcoma, nos': 'Sarcoma sụn, không định loại khác (NOS)',
  'rhabdomyosarcoma, nos': 'Sarcoma cơ vân, không định loại khác (NOS)',
  'angiosarcoma, nos': 'Sarcoma mạch, không định loại khác (NOS)',
  'melanoma, nos': 'U hắc bào ác tính, không định loại khác (NOS)',
  'clear cell carcinoma, nos': 'Ung thư biểu mô tế bào sáng, không định loại khác (NOS)',
  'mucinous adenocarcinoma, nos': 'Ung thư biểu mô tuyến nhầy, không định loại khác (NOS)',
  'endometrioid carcinoma, nos': 'Ung thư biểu mô dạng nội mạc tử cung, không định loại khác (NOS)',
  'serous carcinoma, nos': 'Ung thư biểu mô thanh dịch, không định loại khác (NOS)',
  'carcinosarcoma, nos': 'Ung thư biểu mô-sarcoma, không định loại khác (NOS)',
  'external upper lip': 'Phần ngoài môi trên',
  'external lower lip': 'Phần ngoài môi dưới',
  'external lip, nos': 'Phần ngoài môi, không định vị khác (NOS)',
  'mucosa of upper lip': 'Niêm mạc môi trên',
  'mucosa of lower lip': 'Niêm mạc môi dưới',
  'mucosa of lip, nos': 'Niêm mạc môi, không định vị khác (NOS)',
  'commissure of lip': 'Mép môi',
  'lip, nos': 'Môi, không định vị khác (NOS)',
  'base of tongue, nos': 'Đáy lưỡi, không định vị khác (NOS)',
  'tongue, nos': 'Lưỡi, không định vị khác (NOS)',
  'parotid gland': 'Tuyến mang tai',
  'submandibular gland': 'Tuyến dưới hàm',
  'sublingual gland': 'Tuyến dưới lưỡi',
  'oesophagus, nos': 'Thực quản, không định vị khác (NOS)',
  'stomach, nos': 'Dạ dày, không định vị khác (NOS)',
  'cardia, nos': 'Tâm vị, không định vị khác (NOS)',
  'fundus of stomach': 'Đáy vị',
  'body of stomach': 'Thân vị',
  'gastric antrum': 'Hang vị',
  'pylorus': 'Môn vị',
  'small intestine, nos': 'Ruột non, không định vị khác (NOS)',
  'caecum': 'Manh tràng',
  'appendix': 'Ruột thừa',
  'colon, nos': 'Đại tràng, không định vị khác (NOS)',
  'rectum, nos': 'Trực tràng, không định vị khác (NOS)',
  'anus, nos': 'Hậu môn, không định vị khác (NOS)',
  'liver': 'Gan',
  'intrahepatic bile duct': 'Đường mật trong gan',
  'gallbladder': 'Túi mật',
  'pancreas, nos': 'Tụy, không định vị khác (NOS)',
  'larynx, nos': 'Thanh quản, không định vị khác (NOS)',
  'trachea': 'Khí quản',
  'main bronchus': 'Phế quản chính',
  'upper lobe, lung': 'Thùy trên phổi',
  'middle lobe, lung': 'Thùy giữa phổi',
  'lower lobe, lung': 'Thùy dưới phổi',
  'lung, nos': 'Phổi, không định vị khác (NOS)',
  'bone, nos': 'Xương, không định vị khác (NOS)',
  'skin, nos': 'Da, không định vị khác (NOS)',
  'breast, nos': 'Vú, không định vị khác (NOS)',
  'nipple': 'Núm vú',
  'central portion of breast': 'Vùng trung tâm của vú',
  'upper-inner quadrant of breast': 'Một phần tư trên-trong của vú',
  'lower-inner quadrant of breast': 'Một phần tư dưới-trong của vú',
  'upper-outer quadrant of breast': 'Một phần tư trên-ngoài của vú',
  'lower-outer quadrant of breast': 'Một phần tư dưới-ngoài của vú',
  'cervix uteri': 'Cổ tử cung',
  'corpus uteri': 'Thân tử cung',
  'uterus, nos': 'Tử cung, không định vị khác (NOS)',
  'ovary': 'Buồng trứng',
  'vagina, nos': 'Âm đạo, không định vị khác (NOS)',
  'vulva, nos': 'Âm hộ, không định vị khác (NOS)',
  'prostate gland': 'Tuyến tiền liệt',
  'testis, nos': 'Tinh hoàn, không định vị khác (NOS)',
  'kidney, nos': 'Thận, không định vị khác (NOS)',
  'renal pelvis': 'Bể thận',
  'ureter': 'Niệu quản',
  'bladder, nos': 'Bàng quang, không định vị khác (NOS)',
  'brain, nos': 'Não, không định vị khác (NOS)',
  'thyroid gland': 'Tuyến giáp',
  'adrenal gland, nos': 'Tuyến thượng thận, không định vị khác (NOS)',
  'lymph node, nos': 'Hạch lympho, không định vị khác (NOS)',
  'unknown primary site': 'Không rõ vị trí nguyên phát',
}

// Word-by-word Vietnamese, only good enough to find an entry. Never show it: the
// result is not a medical term.
const SEARCH_WORDS: Array<[RegExp, string]> = [
  [/uncertain whether benign or malignant\b/gi, 'chưa xác định lành tính hay ác tính'],
  [/uncertain malignant potential\b/gi, 'tiềm năng ác tính chưa xác định'],
  [/non-invasive\b/gi, 'không xâm nhập'],
  [/poorly differentiated\b/gi, 'biệt hóa kém'],
  [/well differentiated\b/gi, 'biệt hóa cao'],
  [/high[- ]grade\b/gi, 'độ cao'],
  [/low[- ]grade\b/gi, 'độ thấp'],
  [/squamous cell carcinoma\b/gi, 'ung thư biểu mô tế bào gai'],
  [/basal cell carcinoma\b/gi, 'ung thư biểu mô tế bào đáy'],
  [/hepatocellular carcinoma\b/gi, 'ung thư biểu mô tế bào gan'],
  [/renal cell carcinoma\b/gi, 'ung thư biểu mô tế bào thận'],
  [/urothelial carcinoma\b/gi, 'ung thư biểu mô đường niệu'],
  [/neuroendocrine carcinoma\b/gi, 'ung thư biểu mô thần kinh nội tiết'],
  [/neuroendocrine tumour\b/gi, 'u thần kinh nội tiết'],
  [/neuroendocrine tumor\b/gi, 'u thần kinh nội tiết'],
  [/adenocarcinoma\b/gi, 'ung thư biểu mô tuyến'],
  [/carcinoma\b/gi, 'ung thư biểu mô'],
  [/gastrointestinal stromal tumour\b/gi, 'u mô đệm dạ dày-ruột'],
  [/gastrointestinal stromal tumor\b/gi, 'u mô đệm dạ dày-ruột'],
  [/diffuse large b-cell lymphoma\b/gi, 'u lympho tế bào B lớn lan tỏa'],
  [/hodgkin lymphoma\b/gi, 'u lympho Hodgkin'],
  [/lymphoma\b/gi, 'u lympho'],
  [/leiomyosarcoma\b/gi, 'sarcoma cơ trơn'],
  [/rhabdomyosarcoma\b/gi, 'sarcoma cơ vân'],
  [/liposarcoma\b/gi, 'sarcoma mỡ'],
  [/osteosarcoma\b/gi, 'sarcoma xương'],
  [/chondrosarcoma\b/gi, 'sarcoma sụn'],
  [/angiosarcoma\b/gi, 'sarcoma mạch'],
  [/melanoma\b/gi, 'u hắc bào ác tính'],
  [/papillary\b/gi, 'dạng nhú'],
  [/follicular\b/gi, 'dạng nang'],
  [/mucinous\b/gi, 'dạng nhầy'],
  [/serous\b/gi, 'thanh dịch'],
  [/endometrioid\b/gi, 'dạng nội mạc tử cung'],
  [/clear cell\b/gi, 'tế bào sáng'],
  [/spindle cell\b/gi, 'tế bào hình thoi'],
  [/giant cell\b/gi, 'tế bào khổng lồ'],
  [/small cell\b/gi, 'tế bào nhỏ'],
  [/large cell\b/gi, 'tế bào lớn'],
  [/in situ\b/gi, 'tại chỗ'],
  [/invasive\b/gi, 'xâm nhập'],
  [/metastatic\b/gi, 'di căn'],
  [/malignant\b/gi, 'ác tính'],
  [/benign\b/gi, 'lành tính'],
  [/tumours\b/gi, 'các u'],
  [/tumors\b/gi, 'các u'],
  [/tumour\b/gi, 'u'],
  [/tumor\b/gi, 'u'],
  [/neoplasm\b/gi, 'tân sinh'],
  [/adenoma\b/gi, 'u tuyến'],
  [/sarcoma\b/gi, 'sarcoma'],
  [/upper lobe\b/gi, 'thùy trên'],
  [/middle lobe\b/gi, 'thùy giữa'],
  [/lower lobe\b/gi, 'thùy dưới'],
  [/lymph node\b/gi, 'hạch lympho'],
  [/bone marrow\b/gi, 'tủy xương'],
  [/soft tissue\b/gi, 'mô mềm'],
  [/bile duct\b/gi, 'đường mật'],
  [/salivary gland\b/gi, 'tuyến nước bọt'],
  [/urinary bladder\b/gi, 'bàng quang'],
  [/renal pelvis\b/gi, 'bể thận'],
  [/thyroid gland\b/gi, 'tuyến giáp'],
  [/adrenal gland\b/gi, 'tuyến thượng thận'],
  [/prostate gland\b/gi, 'tuyến tiền liệt'],
  [/uterine cervix\b/gi, 'cổ tử cung'],
  [/corpus uteri\b/gi, 'thân tử cung'],
  [/small intestine\b/gi, 'ruột non'],
  [/large intestine\b/gi, 'ruột già'],
  [/oesophagus\b/gi, 'thực quản'],
  [/esophagus\b/gi, 'thực quản'],
  [/stomach\b/gi, 'dạ dày'],
  [/colon\b/gi, 'đại tràng'],
  [/rectum\b/gi, 'trực tràng'],
  [/appendix\b/gi, 'ruột thừa'],
  [/liver\b/gi, 'gan'],
  [/pancreas\b/gi, 'tụy'],
  [/gallbladder\b/gi, 'túi mật'],
  [/lung\b/gi, 'phổi'],
  [/breast\b/gi, 'vú'],
  [/kidney\b/gi, 'thận'],
  [/ovary\b/gi, 'buồng trứng'],
  [/vagina\b/gi, 'âm đạo'],
  [/vulva\b/gi, 'âm hộ'],
  [/skin\b/gi, 'da'],
  [/brain\b/gi, 'não'],
  [/bone\b/gi, 'xương'],
  [/,?\s*nos\b/gi, ', không định loại khác (NOS)'],
  [/\btype\b/gi, 'týp'],
  [/\bof\b/gi, 'của'],
]

const ENGLISH_RESIDUE = /\b(the|with|without|cell|cells|gland|glands|lesion|disease|syndrome|associated|arising|specified|overlapping|portion|quadrant|wall|duct|lobe|cavity|pharynx|mouth|lip|tongue|palate|tonsil|nose|ear|eye|heart|pleura|peritoneum|mediastinum|testis|penis|ureter|bladder|urethra|placenta)\b/i

export const translateIcdoTerm = (value: unknown): IcdoTranslation => {
  const key = String(value || '').trim().toLowerCase()
  const text = EXACT[key] || ICDO_TOPOGRAPHY_NAMES[key] || ICDO_MORPHOLOGY_NAMES[key]
  return text ? { text, status: 'curated' } : { text: '', status: 'source-only' }
}

/** Names follow the wording of the case library. Readers also type these other Vietnamese words for the same thing. */
const OTHER_WORDS: Array<[RegExp, string]> = [
  [/tế bào gai/gi, 'tế bào vảy'],
  [/biểu mô gai/gi, 'biểu mô vảy'],
  [/nội biểu mô/gi, 'trong biểu mô'],
  [/đường niệu/gi, 'niệu mạc'],
  [/hắc bào/gi, 'hắc tố'],
  [/thể thùy/gi, 'tiểu thùy'],
  [/nội ống/gi, 'trong ống'],
  [/dạ dày-ruột/gi, 'đường tiêu hóa'],
  [/túi tuyến/gi, 'nang tuyến'],
  [/sao bào/gi, 'tế bào hình sao'],
  [/tế bào ống nội tủy/gi, 'màng ống nội tủy'],
  [/dạng nang/gi, 'thể nang'],
  [/vỏ nang/gi, 'vùng áo'],
  [/cổ điển/gi, 'kinh điển'],
  [/thoái sản/gi, 'bất thục sản'],
  [/bạch mạch/gi, 'mạch bạch huyết'],
  [/biệt hóa cao/gi, 'biệt hóa rõ, biệt hóa tốt'],
  [/quá sản/gi, 'tăng sản'],
  [/nevi/gi, 'nơvi, nốt ruồi'],
  [/týp/gi, 'típ'],
  [/vòi trứng/gi, 'vòi tử cung'],
  [/nhau thai/gi, 'rau thai'],
  [/tinh hoàn ẩn/gi, 'tinh hoàn không xuống bìu'],
]

/** The name, then the same name in the other words when there are any. */
const withOtherWords = (name: string): string[] => {
  const other = OTHER_WORDS.reduce((text, [pattern, word]) => text.replace(pattern, word), name)
  return other === name ? [name] : [name, other]
}

/** Every Vietnamese spelling of a reviewed term. */
export const icdoSpellings = (value: unknown): string[] => {
  const reviewed = translateIcdoTerm(value).text
  return reviewed ? withOtherWords(reviewed) : []
}

/** Vietnamese words that should find this term in a search, including unreviewed ones. */
export const icdoSearchTexts = (value: unknown): string[] => {
  const original = String(value || '').trim()
  const reviewed = icdoSpellings(original)
  if (reviewed.length) return reviewed

  let translated = original
  let replacementCount = 0
  for (const [pattern, replacement] of SEARCH_WORDS) {
    const next = translated.replace(pattern, ` ${replacement} `)
    if (next !== translated) replacementCount += 1
    translated = next
  }
  return replacementCount >= 2 && !ENGLISH_RESIDUE.test(translated) ? withOtherWords(translated) : []
}

export const icdoTranslationLabel = (status: TranslationStatus) => ({
  curated: 'Thuật ngữ Việt đã chuẩn hóa',
  'source-only': 'Giữ nguyên danh pháp WHO/IARC',
}[status])
