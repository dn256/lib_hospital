export interface IhcMarkerPhoto {
  /** tumour: stained tumour or lesion; control: normal tissue that stains; negative: tissue that does not stain; loss: tumour that lost a protein normal cells keep. */
  role: 'tumour' | 'control' | 'negative' | 'loss'
  imageUrl: string
  /** [tissue, what to look at] */
  vi: [string, string]
  en: [string, string]
  antibody: string
  source: string
  sourceUrl: string
  license: string
}

export const HPA_IMAGE_METHOD_URL = 'https://www.proteinatlas.org/humanproteome/tissue/method/ih%2Bimaging'
