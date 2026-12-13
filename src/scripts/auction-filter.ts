interface Entry {
  name: string;
  id: string;
  code: string;
  href: string;
  size: string;
  state: string;
  info: string;
  soon: boolean;
  closed: boolean;
}
const entries: Entry[] = JSON.parse(document.getElementById('bid-index')!.textContent!);
const area = document.querySelector<HTMLSelectElement>('#bid-area')!;
const stage = document.querySelector<HTMLSelectElement>('#bid-stage')!;
const query = document.querySelector<HTMLInputElement>('#bid-query')!;
const list = document.getElementById('bid-list')!;
const more = document.getElementById('bid-more')!;
const groups = document.querySelectorAll<SVGGElement>('[data-area]');
const compact = (s: string) => s.replace(/[\s-]/g, '').toLowerCase();
let limit = 5;
function show() {
  const q = compact(query.value);
  const matches = entries.filter(
    (e) =>
      (!area.value || e.code === area.value) &&
      compact(e.name + e.id).includes(q) &&
      (stage.value === 'all' ||
        (stage.value === 'soon' ? e.soon : stage.value === 'past' ? e.closed : !e.closed)),
  );
  for (const g of groups) g.setAttribute('aria-pressed', String(g.dataset.area === area.value));
  document.getElementById('bid-count')!.textContent = matches.length
    ? matches.length.toLocaleString('ko-KR') + '개 물건'
    : '일치하는 물건이 없습니다. 지역이나 상태를 바꿔 보세요.';
  list.replaceChildren();
  for (const e of matches.slice(0, limit)) {
    const link = document.createElement('a');
    const title = document.createElement('strong');
    const detail = document.createElement('span');
    title.textContent = e.name + ' · ' + e.size + ' · ' + e.id;
    detail.textContent = e.state + ' · ' + e.info;
    link.href = e.href;
    link.append(title, detail);
    list.append(link);
  }
  more.hidden = limit >= matches.length;
}
function apply() {
  limit = 5;
  history.replaceState({ ...history.state, auction: [area.value, stage.value, query.value] }, '');
  show();
}
for (const g of groups) {
  const select = () => {
    area.value = g.dataset.area!;
    apply();
  };
  g.onclick = select;
  g.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      select();
    }
  };
}
document.getElementById('bid-reset')!.onclick = () => {
  area.value = query.value = '';
  stage.value = 'open';
  apply();
};
document.getElementById('show-history')!.onclick = () => {
  stage.value = 'past';
  area.value = query.value = '';
  apply();
};
more.onclick = () => {
  limit += 10;
  show();
};
query.oninput = stage.onchange = area.onchange = apply;
function restore() {
  if (history.state?.auction) [area.value, stage.value, query.value] = history.state.auction;
  show();
}
window.addEventListener('pageshow', restore);
restore();
