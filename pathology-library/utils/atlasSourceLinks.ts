/**
 * Current PathologyOutlines pages for Atlas entries whose exported link is gone.
 * Each address was opened and its title compared with the entry on 2026-12-28.
 */
const BASE = 'https://www.pathologyoutlines.com/'

const ENTRY_PAGES: Record<string, string> = {
  'cervix-hsil': 'topic/cervixHSILCINIII.html',
  'endometrium-endometrioid': 'topic/uterusendometrioid.html',
  'gyn-endometrial-serous': 'topic/uterusserous.html',
  'gyn-ein': 'topic/uterusEIN.html',
  'gyn-leiomyoma': 'topic/uterusleiomyoma.html',
  'gyn-leiomyosarcoma': 'topic/uteruslms.html',
  'kidney-papillary1': 'topic/kidneytumormalignantrccpap.html',
  'gu-urothelial-high': 'bladder.html',
  'skin-bcc': 'topic/skintumornonmelanocyticbcc.html',
  'skin-scc': 'topic/skintumornonmelanocyticscc.html',
  'skin-melanoma': 'topic/skintumormelanocyticmelanoma.html',
  'skin-actinic-keratosis': 'topic/skintumornonmelanocyticactinickeratosis.html',
  'skin-sebk': 'topic/skintumornonmelanocyticSK.html',
  'skin-nevus': 'topic/skintumormelanocyticacquirednevus.html',
  'skin-dermatofibroma': 'topic/softtissuebfh.html',
  'heme-follicular': 'topic/lymphomafollicular.html',
  'heme-dlbcl': 'topic/lymphomadiffuse.html',
  'heme-cll-sll': 'topic/lymphomaCLL.html',
  'heme-mantle-cell': 'topic/lymphomaMCL.html',
  'heme-marginal-zone': 'lymphoma.html',
  'headneck-oral-scc': 'topic/oralcavitySCC.html',
  'headneck-oropharynx-scc-hpv': 'topic/oralcavityHPVrelatedoropharyngeal.html',
  'headneck-nasopharyngeal': 'topic/nasalnasopharyngealgeneral.html',
  'inflammation-granuloma': 'topic/lymphnodesgranulomatous.html',
  'infection-tb': 'topic/parasitologymtuberculosis.html',
  'infection-fungal-granuloma': 'parasitology.html',
  'uppergi-barrett-dysplasia': 'topic/esophagusdysplasia.html',
  'uppergi-esophagus-scc': 'topic/esophagusscc.html',
  'uppergi-esophagus-ogj-adeno': 'topic/esophagusadenocarcinoma.html',
  'uppergi-gastric-adeno': 'topic/stomachadenocarcinoma.html',
  'uppergi-gastric-dysplasia': 'topic/stomachdysplasia.html',
  'uppergi-gastric-neuroendocrine-neoplasms': 'topic/stomachneuroendocrineclassification.html',
}

const RETIRED_PAGES = /\/(femalegenital|genitourinary|skintumors|hematopathology|headneck|gastrointestinal|infectiousdisease)\.html$/

/** Replaces a retired chapter page with the entry's own page, or with the site's front page. */
export const currentPathologyOutlinesUrl = (entryId: string | undefined, url: string | undefined) => {
  if (!url || !RETIRED_PAGES.test(url)) return url || ''
  return BASE + (ENTRY_PAGES[entryId || ''] || '')
}
