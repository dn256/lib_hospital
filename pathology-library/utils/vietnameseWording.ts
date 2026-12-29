/** Names follow the wording of the case library. Readers also type these other Vietnamese words for the same thing. */
const OTHER_WORDS: Array<[RegExp, string]> = [
  [/biệt hóa tế bào gai/gi, 'biệt hóa vảy, biệt hóa tế bào vảy'],
  [/tế bào gai/gi, 'tế bào vảy'],
  [/biểu mô gai/gi, 'biểu mô vảy'],
  [/nội biểu mô/gi, 'trong biểu mô'],
  [/đường niệu/gi, 'niệu mạc'],
  [/hắc bào/gi, 'hắc tố'],
  [/thể thùy/gi, 'tiểu thùy'],
  [/(?<=(?:tuyến|tân sinh|các u|dị sản) )nhầy/gi, 'dạng nhầy'],
  [/nội ống/gi, 'trong ống'],
  [/dạ dày-ruột/gi, 'đường tiêu hóa'],
  [/túi tuyến/gi, 'nang tuyến'],
  [/sao bào/gi, 'tế bào hình sao'],
  [/tế bào ống nội tủy/gi, 'màng ống nội tủy, màng não thất'],
  [/dạng nang/gi, 'thể nang'],
  [/vỏ nang/gi, 'vùng áo'],
  [/cổ điển/gi, 'kinh điển'],
  [/thoái sản/gi, 'bất thục sản'],
  [/bạch mạch/gi, 'mạch bạch huyết'],
  [/biệt hóa cao/gi, 'biệt hóa rõ, biệt hóa tốt'],
  [/liên quan đến HPV/gi, 'liên quan HPV'],
  [/quá sản/gi, 'tăng sản'],
  [/dị sản/gi, 'chuyển sản'],
  [/diệp thể/gi, 'dạng lá'],
  [/nevi/gi, 'nơvi, nơ vi, nốt ruồi'],
  [/týp/gi, 'típ'],
  [/vòi trứng/gi, 'vòi tử cung'],
  [/nhau thai/gi, 'rau thai'],
  [/tinh hoàn ẩn/gi, 'tinh hoàn không xuống bìu'],
]

/** The name, then the same name in the other words when there are any. */
export const withOtherWords = (name: string): string[] => {
  const other = OTHER_WORDS.reduce((text, [pattern, word]) => text.replace(pattern, word), name)
  return other === name ? [name] : [name, other]
}
