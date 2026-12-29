export interface IhcReferenceImage {
  label: string
  tissue: string
  finding: string
  antibody: string
  imageUrl: string
  sourceUrl: string
  source: 'Human Protein Atlas'
  license: 'CC BY 4.0'
}

export interface IhcMarkerImagePair {
  note: string
  positive: IhcReferenceImage
  negative?: IhcReferenceImage
  diagnosticGuide?: {
    title: string
    note: string
    url: string
  }
}

const hpa = (
  label: string,
  tissue: string,
  finding: string,
  antibody: string,
  imageUrl: string,
  genePage: string,
): IhcReferenceImage => ({
  label,
  tissue,
  finding,
  antibody,
  imageUrl,
  sourceUrl: genePage,
  source: 'Human Protein Atlas',
  license: 'CC BY 4.0',
})

const note = 'Ảnh mô người từ Human Protein Atlas dùng để học nhận biết tín hiệu và mô chứng. Đây không phải ảnh chuẩn để tự chấm điểm xét nghiệm dự báo hoặc để loại trừ chẩn đoán.'

export const IHC_MARKER_IMAGES: Record<string, IhcMarkerImagePair> = {
  er: {
    note,
    positive: hpa('Có biểu hiện', 'Tuyến vú', 'Tế bào tuyến bắt màu mức trung bình; tế bào mỡ và tế bào cơ-biểu mô không phát hiện.', 'CAB000037', 'https://images.proteinatlas.org/37/288_B_2_4.jpg', 'https://www.proteinatlas.org/ENSG00000091831-ESR1/tissue'),
    negative: hpa('Không phát hiện', 'Gan', 'Không phát hiện ở tế bào gan và tế bào đường mật trong mẫu tham chiếu.', 'CAB000037', 'https://images.proteinatlas.org/37/268_A_7_4.jpg', 'https://www.proteinatlas.org/ENSG00000091831-ESR1/tissue'),
  },
  her2: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Ung thư vú', 'Tế bào u được HPA chú giải mức biểu hiện cao.', 'CAB000043', 'https://images.proteinatlas.org/43/1051_A_4_1.jpg', 'https://www.proteinatlas.org/ENSG00000141736-ERBB2/tissue'),
    negative: hpa('Không phát hiện', 'Mô mỡ', 'Không phát hiện ở tế bào mỡ trong mẫu tham chiếu.', 'CAB000043', 'https://images.proteinatlas.org/43/1054_B_3_8.jpg', 'https://www.proteinatlas.org/ENSG00000141736-ERBB2/tissue'),
  },
  ki67: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Amidan', 'Nhân tế bào trung tâm mầm và biểu mô lát bắt màu mạnh; vùng ngoài trung tâm mầm bắt màu mức trung bình.', 'CAB000058', 'https://images.proteinatlas.org/58/155454_A_6_8.jpg', 'https://www.proteinatlas.org/ENSG00000148773-MKI67/tissue'),
    negative: hpa('Không phát hiện', 'Mô mỡ', 'Không phát hiện ở tế bào mỡ trong mẫu tham chiếu.', 'CAB000058', 'https://images.proteinatlas.org/58/155454_B_1_8.jpg', 'https://www.proteinatlas.org/ENSG00000148773-MKI67/tissue'),
  },
  ttf1: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Phổi', 'Phế bào týp I và týp II bắt màu mạnh; nội mô và đại thực bào không phát hiện.', 'CAB000078', 'https://images.proteinatlas.org/78/1897_A_1_4.jpg', 'https://www.proteinatlas.org/ENSG00000136352-NKX2-1/tissue'),
    negative: hpa('Không phát hiện', 'Đại tràng', 'Không phát hiện ở biểu mô tuyến, nội mô và mô thần kinh ngoại biên trong mẫu tham chiếu.', 'CAB000078', 'https://images.proteinatlas.org/78/1897_A_7_3.jpg', 'https://www.proteinatlas.org/ENSG00000136352-NKX2-1/tissue'),
  },
  napsina: {
    note,
    positive: hpa('Có biểu hiện', 'Phổi', 'Phế bào bắt màu mức trung bình; đại thực bào bắt màu mạnh.', 'CAB009591', 'https://images.proteinatlas.org/9591/27119_A_1_4.jpg', 'https://www.proteinatlas.org/ENSG00000131400-NAPSA/tissue'),
    negative: hpa('Không phát hiện', 'Gan', 'Không phát hiện ở tế bào gan và tế bào đường mật trong mẫu tham chiếu.', 'CAB009591', 'https://images.proteinatlas.org/9591/27119_A_7_4.jpg', 'https://www.proteinatlas.org/ENSG00000131400-NAPSA/tissue'),
  },
  p40: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Phế quản', 'Biểu mô hô hấp bắt màu mạnh trong mẫu tham chiếu.', 'CAB000083', 'https://images.proteinatlas.org/83/860_B_4_2.jpg', 'https://www.proteinatlas.org/ENSG00000073282-TP63/tissue'),
    negative: hpa('Không phát hiện', 'Gan', 'Không phát hiện ở tế bào gan và tế bào đường mật trong mẫu tham chiếu.', 'CAB000083', 'https://images.proteinatlas.org/83/860_A_9_4.jpg', 'https://www.proteinatlas.org/ENSG00000073282-TP63/tissue'),
  },
  pax8: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Tuyến giáp', 'Tế bào tuyến bắt màu mạnh trong mẫu tham chiếu.', 'CAB055097', 'https://images.proteinatlas.org/55097/120596_B_2_5.jpg', 'https://www.proteinatlas.org/ENSG00000125618-PAX8/tissue'),
    negative: hpa('Không phát hiện', 'Gan', 'Không phát hiện ở tế bào gan và tế bào đường mật trong mẫu tham chiếu.', 'CAB055097', 'https://images.proteinatlas.org/55097/120596_A_8_4.jpg', 'https://www.proteinatlas.org/ENSG00000125618-PAX8/tissue'),
  },
  melana: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Da', 'Tế bào hắc tố bắt màu mạnh; keratinocyte, tế bào Langerhans và nguyên bào sợi không phát hiện.', 'CAB000057', 'https://images.proteinatlas.org/57/155161_B_9_1.jpg', 'https://www.proteinatlas.org/ENSG00000120215-MLANA/tissue'),
    negative: hpa('Không phát hiện', 'Đại tràng', 'Không phát hiện ở biểu mô tuyến, nội mô và mô thần kinh ngoại biên trong mẫu tham chiếu.', 'CAB000057', 'https://images.proteinatlas.org/57/155161_A_7_3.jpg', 'https://www.proteinatlas.org/ENSG00000120215-MLANA/tissue'),
  },
}

const singleNote = 'Ảnh mô bình thường từ Human Protein Atlas, dùng để học vị trí bắt màu. Không dùng để chấm điểm hoặc loại trừ chẩn đoán.'
const lossNote = 'Đây là mô bình thường: nhân bắt màu là kết quả bình thường. Bất thường là khi nhân tế bào u mất màu, còn nhân mô đệm và lympho bên cạnh vẫn bắt màu.'
const tumourNote = 'Ảnh mô u từ Human Protein Atlas, dùng để học vị trí bắt màu. Không dùng để chấm điểm hoặc thay cho mô chứng của phòng xét nghiệm.'

/** Chosen by hand, keyed by marker name in the NordiQC catalogue. */
export const IHC_MARKER_EXTRA_IMAGES: Record<string, IhcMarkerImagePair> = {
  PAP: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Tuyến tiền liệt', 'Bào tương tế bào tuyến bắt màu mạnh, trên 75% tế bào.', 'HPA063916', 'https://images.proteinatlas.org/63916/145610_A_2_5_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000014257-ACP3/tissue'),
    negative: hpa('Không phát hiện', 'Đại tràng', 'Không phát hiện ở biểu mô tuyến, nội mô và thần kinh ngoại biên.', 'HPA004335', 'https://images.proteinatlas.org/4335/13310_A_7_3_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000014257-ACP3/tissue'),
  },
  S100: {
    note,
    positive: hpa('Có biểu hiện', 'Mô mềm có dây thần kinh ngoại biên', 'Bó thần kinh ngoại biên bắt màu nâu; nguyên bào sợi xung quanh không phát hiện.', 'CAB000073', 'https://images.proteinatlas.org/73/163243_B_1_7_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000160307-S100B/tissue'),
    negative: hpa('Không phát hiện', 'Gan', 'Không phát hiện ở tế bào gan và tế bào đường mật.', 'CAB000073', 'https://images.proteinatlas.org/73/163243_A_8_4_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000160307-S100B/tissue'),
  },
  FVIII: {
    note,
    positive: hpa('Biểu hiện mạnh', 'Đại tràng', 'Nội mô mạch máu bắt màu mạnh ở bào tương; biểu mô tuyến không phát hiện.', 'CAB001694', 'https://images.proteinatlas.org/1694/4967_A_9_3_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000110799-VWF/tissue'),
    negative: hpa('Không phát hiện', 'Gan', 'Không phát hiện ở tế bào gan và tế bào đường mật.', 'CAB001694', 'https://images.proteinatlas.org/1694/4967_A_7_4_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000110799-VWF/tissue'),
  },
  VIM: {
    note: singleNote,
    positive: hpa('Biểu hiện mạnh', 'Thận', 'Tế bào trong cầu thận bắt màu mạnh ở bào tương.', 'CAB000080', 'https://images.proteinatlas.org/80/1664_B_7_5_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000026025-VIM/tissue'),
  },
  MLH1: {
    note: lossNote,
    positive: hpa('Còn biểu hiện nhân', 'Đại tràng', 'Nhân tế bào tuyến và nội mô bắt màu mạnh.', 'CAB070868', 'https://images.proteinatlas.org/70868/152351_A_9_3_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000076242-MLH1/tissue'),
  },
  MSH2: {
    note: lossNote,
    positive: hpa('Còn biểu hiện nhân', 'Đại tràng', 'Nhân tế bào tuyến và nội mô bắt màu mức trung bình.', 'CAB009572', 'https://images.proteinatlas.org/9572/26473_A_8_3_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000095002-MSH2/tissue'),
  },
  MSH6: {
    note: lossNote,
    positive: hpa('Còn biểu hiện nhân', 'Đại tràng', 'Nhân tế bào tuyến bắt màu mạnh; nội mô bắt màu mức trung bình.', 'CAB070870', 'https://images.proteinatlas.org/70870/151813_A_7_3_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000116062-MSH6/tissue'),
  },
  BAP1: {
    note: lossNote,
    positive: hpa('Còn biểu hiện nhân', 'Đại tràng', 'Nhân tế bào tuyến bắt màu mức trung bình.', 'CAB004322', 'https://images.proteinatlas.org/4322/11864_A_8_3_rna_selected.jpg', 'https://www.proteinatlas.org/ENSG00000163930-BAP1/tissue'),
  },
  CyD1: {
    note: tumourNote,
    positive: hpa('Biểu hiện mạnh', 'U lympho', 'Trên 75% nhân tế bào u bắt màu mạnh. HPA không ghi týp u lympho của mẫu này.', 'CAB080462', 'https://images.proteinatlas.org/80462/172034_A_7_7_medium.jpg', 'https://www.proteinatlas.org/ENSG00000110092-CCND1/cancer'),
  },
  'OCT3/4': {
    note: tumourNote,
    positive: hpa('Biểu hiện mạnh', 'Ung thư tinh hoàn', 'Trên 75% tế bào u bắt màu mạnh ở nhân và bào tương.', 'CAB079773', 'https://images.proteinatlas.org/79773/168102_A_1_3_medium.jpg', 'https://www.proteinatlas.org/ENSG00000204531-POU5F1/cancer'),
  },
  p16: {
    note: tumourNote,
    positive: hpa('Biểu hiện mạnh', 'Ung thư cổ tử cung', 'Trên 75% tế bào u bắt màu mạnh ở nhân và bào tương.', 'CAB018232', 'https://images.proteinatlas.org/18232/41220_B_6_1_medium.jpg', 'https://www.proteinatlas.org/ENSG00000147889-CDKN2A/cancer'),
  },
  IgM: {
    note: tumourNote,
    positive: hpa('Biểu hiện mạnh', 'U lympho', 'Bào tương và màng của phần lớn tế bào u bắt màu mạnh.', 'CAB008643', 'https://images.proteinatlas.org/8643/24787_A_8_5_medium.jpg', 'https://www.proteinatlas.org/ENSG00000211899-IGHM/cancer'),
  },
}

export const HPA_IMAGE_METHOD_URL = 'https://www.proteinatlas.org/humanproteome/tissue/method/ih%2Bimaging'
export const HPA_LICENSE_URL = 'https://www.proteinatlas.org/about/licence'
