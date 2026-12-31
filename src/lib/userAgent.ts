// L'ordre compte : Edge et Opera contiennent « Chrome », Chrome contient « Safari »,
// Android contient « Linux » et iOS contient « Mac OS X ».
const BROWSERS: [RegExp, string][] = [
  [/Edg(e|A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/(Firefox|FxiOS)\//, 'Firefox'],
  [/(Chrome|CriOS)\//, 'Chrome'],
  [/Safari\//, 'Safari'],
  [/curl\//, 'curl'],
];

const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X/, 'macOS'],
  [/Linux/, 'Linux'],
];

const match = (rules: [RegExp, string][], ua: string) => rules.find(([pattern]) => pattern.test(ua))?.[1];

/** Résumé lisible d'un User-Agent (« Firefox · Linux »). Indicatif : cet en-tête est falsifiable. */
export function describeUserAgent(ua: string | null): { label: string; mobile: boolean } {
  const value = ua ?? '';
  const parts = [match(BROWSERS, value), match(SYSTEMS, value)].filter(Boolean);
  return {
    label: parts.join(' · ') || 'Appareil inconnu',
    mobile: /iPhone|iPad|Android/.test(value),
  };
}
