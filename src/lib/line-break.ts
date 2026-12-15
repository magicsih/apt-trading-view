// WebKit은 어절 단위 줄바꿈(word-break: keep-all)에서 숫자의 쉼표와 소수점 뒤에서도 줄을 바꾼다.
// 쉼표나 소수점이 든 숫자를 한 덩어리로 묶어 '4,/488'처럼 끊기지 않게 한다. 태그 안의 속성 값은 건드리지 않는다.
export function keepNumbers(html: string) {
  return html
    .split(/(<[^>]*>)/)
    .map((part) => (part.startsWith('<') ? part : part.replace(/\d+(?:[.,]\d+)+/g, '<span class="nobr">$&</span>')))
    .join('');
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (c) => entities[c]);
