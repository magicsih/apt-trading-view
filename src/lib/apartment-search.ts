export interface SearchEntry {
  id: string;
  auction?: boolean;
  notice?: boolean;
  name: string;
  district: string;
  neighborhood: string;
  lot: string;
}

const compact = (value: string) => value.normalize('NFKC').toLocaleLowerCase('ko').replace(/[^\p{L}\p{N}]/gu, '');
const genericWords = new Set(['전세','월세','분양','청약','관리비','서울', '서울시', '서울특별시', '아파트', '매매', '매매가', '매매아파트', '실거래', '실거래가']);

export function searchApartments(entries: readonly SearchEntry[], query: string) {
  const words = query.normalize('NFKC').trim().replace(/(\d)\s*-\s*(?=\d)/g, '$1-')
    .replace(/(^|\s)산\s+(?=\d)/g, '$1산').replace(/(\d)\s+번지(?=\s|$)/g, '$1번지')
    .split(/\s+/).map((word) => ({
      text: compact(word),
      lot: /^(산?\d+(?:-\d+)?)(?:번지)?$/.exec(word)?.[1],
    })).filter(({ text }) => text && !genericWords.has(text))
    .map(({ text, lot }) => ({ text: text.replace(/아파트$/, ''), lot }));
  if (!words.length) return null;
  const phrase = words.map(({ text }) => text).join('');
  const placeWords = words.filter(({ lot }) => !lot);
  const addressQuery = placeWords.length > 0 && placeWords.length < words.length &&
    placeWords.every(({ text }) => /[구동가]$/.test(text));
  return entries.flatMap((entry) => {
    const name = compact(entry.name).replace(/아파트$/, '');
    const location = compact(`${entry.district} ${entry.neighborhood}`);
    const addressLot = entry.lot.normalize('NFKC').replace(/\s+/g, '');
    if (!words.every(({ text, lot }) => (!addressQuery && name.includes(text)) ||
      (lot ? lot === addressLot : location.includes(text)))) return [];
    const exactName = name === phrase || words.some(({ text }) => text === name);
    const exactLot = words.some(({ lot }) => lot === addressLot);
    const prefixName = name.startsWith(phrase) || words.some(({ text }) => name.startsWith(text));
    const priority = exactName ? 0 : exactLot ? 1 : prefixName ? 2 : 3;
    return [{ entry, priority }];
  }).sort((a, b) => a.priority - b.priority).map(({ entry }) => entry);
}
