// The Atlas names diseases the way the case library does. The source texts still use other words.
const word = (text) => new RegExp(`(?<!\\p{L})${text}(?!\\p{L})`, 'gu')

const TERMS = [
  // Whole names first, then single words.
  [word('Ung thư biểu mô vú xâm nhập, không thuộc típ đặc biệt'), 'Ung thư biểu mô tuyến vú xâm nhập, týp không đặc hiệu'],
  [word('Ung thư biểu mô vú dạng nhầy'), 'Ung thư biểu mô tuyến nhầy của vú'],
  [word('Ung thư biểu mô nhầy bì'), 'Ung thư biểu mô dạng biểu bì nhầy'],
  [word('Nơ vi tế bào hắc tố'), 'Nevi hắc bào'],
  [word('U dạng lá \\(phyllodes\\)'), 'U diệp thể (phyllodes)'],
  [word('Tăng sản lành tính tuyến tiền liệt'), 'Quá sản tuyến tiền liệt lành tính'],
  [word('Tăng sản nốt khu trú của gan'), 'Nốt tăng sản khu trú của gan'],
  [word('niệu mạc nhú'), 'đường niệu thể nhú'],
  [word('([Uu])ng thư biểu mô ống tại chỗ'), '$1ng thư biểu mô thể ống tại chỗ'],
  [word('([Uu])ng thư biểu mô ống xâm nhập'), '$1ng thư biểu mô tuyến thể ống xâm nhập'],
  [word('([Uu])ng thư biểu mô tiểu thùy'), '$1ng thư biểu mô thể thùy'],
  [word('Tiểu thùy(?= (thích|=))'), 'Thể thùy'],
  [word('([Uu]) mô đệm đường tiêu hóa'), '$1 mô đệm dạ dày-ruột'],
  [word('([Uu]) lympho thể nang'), '$1 lympho dạng nang'],
  [word('tế bào vùng áo'), 'tế bào vỏ nang'],
  [word('(Hodgkin|PTC) kinh điển'), '$1 cổ điển'],
  [word('Kinh điển(?= hay)'), 'Cổ điển'],
  [word('trong ống tụy'), 'nội ống tụy'],
  [word('tuyến dạng nhầy'), 'tuyến nhầy'],
  [word('mỡ biệt hóa rõ'), 'mỡ biệt hóa cao'],
  [word('biệt hóa rõ'), 'biệt hóa tốt'],
  [word('(Tế bào|tế bào|biểu mô) vảy'), '$1 gai'],
  [word('niệu mạc'), 'đường niệu'],
  [word('([Uu]) hắc tố'), '$1 hắc bào'],
  [word('vòi tử cung'), 'vòi trứng'],
  [word('(?<!loại trừ )liên quan HPV'), 'liên quan đến HPV'],
  [word('(?<!Polyp |polyp |Nốt |nốt )tăng sản(?! xuất)'), 'quá sản'],
  [word('Tăng sản'), 'Quá sản'],
  [word('típ'), 'týp'],
  [word('Típ'), 'Týp'],
]

export const useLibraryTerms = (value) => {
  if (typeof value === 'string') return TERMS.reduce((text, [pattern, name]) => text.replace(pattern, name), value.normalize('NFC'))
  if (Array.isArray(value)) return value.map(useLibraryTerms)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, useLibraryTerms(item)]))
  return value
}
