export interface SearchEntry {
  id: string;
  name: string;
  district: string;
  neighborhood: string;
  lot: string;
}

const compact = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
const genericWords = new Set(['서울', '서울시', '서울특별시', '아파트', '매매', '실거래가']);

export function searchApartments(entries: readonly SearchEntry[], query: string) {
  const words = query.trim().split(/\s+/).map(compact).filter((word) => word && !genericWords.has(word))
    .map((word) => word.replace(/아파트$/, ''));
  if (!words.length) return [];
  const phrase = words.join('');
  return entries.flatMap((entry) => {
    const name = compact(entry.name).replace(/아파트$/, '');
    const location = compact(`${entry.district} ${entry.neighborhood} ${entry.lot}`);
    if (!words.every((word) => name.includes(word) || location.includes(word))) return [];
    const priority = name === phrase || words.includes(name) ? 0 : name.startsWith(phrase) || words.some((word) => name.startsWith(word)) ? 1 : 2;
    return [{ entry, priority }];
  }).sort((a, b) => a.priority - b.priority).map(({ entry }) => entry);
}
