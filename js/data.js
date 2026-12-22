// Content data + strings (schema v2: base 60 + Niveau 10 / 3.-4. Klasse ZH 40 = 100 nouns).
const ESZ = String.fromCharCode(0xdf), ESZ_CAP = String.fromCharCode(0x1e9e);
export let NOUNS = [], BY_ID = {}, LEVELS = [], STR = {}, STR_DE = {}, STR_EN = {}, LANG = 'de';
async function json(p) { const r = await fetch(new URL('../' + p, import.meta.url)); if (!r.ok) throw new Error('missing ' + p); return r.json(); }
export async function loadData() {
  const [n, l, de, en] = await Promise.all([json('data/nouns.json'), json('data/levels.json'), json('strings.de.json'), json('strings.en.json')]);
  const bad = checkNouns(n); if (bad.length) throw new Error('nouns.json: ' + bad.join('; '));
  NOUNS = n.nouns; BY_ID = Object.fromEntries(NOUNS.map((x) => [x.id, x])); LEVELS = l.levels; STR_DE = de; STR_EN = en; setLang('de');
}
export function checkNouns(d) {
  const bad = []; const N = d.nouns || [];
  if (d.signedOff !== true) bad.push('not signed off');
  if (N.length !== 103) bad.push('rows ' + N.length);
  if (new Set(N.map((x) => x.id)).size !== N.length) bad.push('ids not unique');
  const forbid = new Set(['rakete', 'haeschen', 'huetchen']);
  for (let lv = 1; lv <= 10; lv++) {
    const rows = N.filter((x) => x.level === lv);
    if (rows.length < 10) bad.push(`level ${lv} has ${rows.length}`);
  }
  for (const x of N) {
    if (forbid.has(x.id)) bad.push('forbidden id ' + x.id);
    if (!['der', 'die', 'das'].includes(x.article)) bad.push('bad article ' + x.id);
    if (!['rule', 'memory', 'rulebreaker', 'compound'].includes(x.type)) bad.push('bad type ' + x.id);
    const txt = x.noun + (x.stem || '') + (x.grundwort || '');
    if (txt.includes(ESZ) || txt.includes(ESZ_CAP)) bad.push('eszett in ' + x.id);
    if (x.ending && x.stem + x.ending.slice(1) !== x.noun) bad.push('stem+ending != noun for ' + x.id);
    if (x.type === 'compound' && (!x.grundwort || !x.noun.toLowerCase().endsWith(x.grundwort.toLowerCase()))) bad.push('bad grundwort for ' + x.id);
    if (x.noun !== x.noun.normalize('NFC')) bad.push('not NFC ' + x.id);
  }
  return bad;
}
export function setLang(l) { LANG = l === 'en' ? 'en' : 'de'; STR = LANG === 'en' ? STR_EN : STR_DE; document.documentElement.lang = LANG === 'de' ? 'de-CH' : 'en'; }
export function t(key, vars = {}) {
  let s = STR[key]; if (s === undefined) s = STR_DE[key]; if (s === undefined) s = key;
  if (typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return safeText(s);
}
export function safeText(s) { s = String(s); if (s.includes(ESZ) || s.includes(ESZ_CAP)) throw new Error('sharp s in text'); return s; }
export const chunk = (n) => n.article + ' ' + n.noun;
export const levelWords = (lv) => NOUNS.filter((x) => x.level === lv);
export const ruleKey = (ending) => ({
  '-chen': 'rule.chen', '-e': 'rule.e', '-er': 'rule.er', '-ung': 'rule.ung',
  '-heit': 'rule.heit', '-keit': 'rule.keit', '-schaft': 'rule.schaft', '-nis': 'rule.nis', '-tum': 'rule.tum',
  compound: 'rule.compound',
})[ending];

export const SILENT_WORDS = new Set([
  'lesen', 'klettern', 'schwimmen', 'maerchen', 'zeichen',
  'abzeichen', 'leibchen', 'haekchen', 'kennzeichen', 'faehnchen', 'raedchen', 'teilchen',
]);
export const hasWordAudio = (id) => !SILENT_WORDS.has(id);
