import type { Lease } from '../lib/housing.ts';
import { formatPrice, monthsEnding, type Apartment } from '../lib/market.ts';
import { median } from '../lib/insights.ts';
import { LEASE_PAGE, leaseCells, leaseSummary } from '../lib/leases.ts';
const root = document.querySelector<HTMLElement>('[data-residence]')!;
const sales = document.querySelector<HTMLElement>('[data-sales]');
const data = JSON.parse(document.querySelector('[data-apartment-data]')!.textContent!) as Pick<
  Apartment,
  'areas'
>;
const endMonth = document.documentElement.dataset.month!;
let request: Promise<Record<string, Lease[]>> | undefined;
const middle = (values: number[]) => median(values.sort((a, b) => a - b));
async function display(panel: HTMLElement) {
  const kind = panel.dataset.panel!;
  const monthly = kind === '월세';
  const size = panel.querySelector<HTMLSelectElement>('[data-size]')!;
  const area = size.value;
  const band = panel.querySelector<HTMLSelectElement>('[data-deposit]')?.value;
  const summary = panel.querySelector<HTMLElement>('[data-summary]')!;
  const body = panel.querySelector('tbody')!;
  const chart = panel.querySelector<HTMLElement>('[data-trend]')!;
  const legend = panel.querySelector<HTMLElement>('[data-legend]')!;
  const note = panel.querySelector<HTMLElement>('[data-readout]')!;
  const next = panel.querySelector<HTMLButtonElement>('[data-next]')!;
  // 처음 고른 면적의 계약은 HTML에 들어 있으므로 자료를 받는 동안 그대로 둔다.
  const prepared = size.selectedOptions[0].defaultSelected && !band;
  if (!prepared || !body.rows.length) {
    body.replaceChildren();
    summary.textContent = '계약을 불러오는 중입니다.';
  }
  try {
    request ??= fetch(root.dataset.url!).then((r) => {
      if (!r.ok) throw Error();
      return r.json();
    });
    const all = (await request)[root.dataset.residence!];
    const matches = all.filter(
      (r) =>
        r.kind === kind &&
        r.area === area &&
        (!band || [5000, 10000, 30000, Infinity].findIndex((max) => r.deposit < max) === Number(band)),
    );
    const months = monthsEnding(endMonth, 36);
    const byMonth = Map.groupBy(matches, (r) => r.date.slice(0, 7));
    const trades = data.areas.find((a) => a.area === area)?.trades ?? [];
    const points = months.map((m) => {
      const rows = byMonth.get(m) ?? [];
      const sale = trades.filter((r) => r.date.startsWith(m));
      return {
        m,
        count: rows.length,
        price: rows.length ? middle(rows.map((r) => (monthly ? r.rent : r.deposit))) : 0,
        sale: !monthly && sale.length ? middle(sale.map((r) => r.price)) : 0,
      };
    });
    const high = Math.max(1, ...points.flatMap((p) => [p.price, p.sale]));
    const hasSales = points.some((p) => p.sale > 0);
    const ratio = points.findLast((p) => p.sale && p.price);
    summary.textContent = leaseSummary(matches, monthly);
    legend.textContent = matches.length
      ? `월별 ${monthly ? '월세' : hasSales ? '전세보증금(파랑)과 매매가(청록)' : '전세보증금'} 중위값` +
        (ratio ? ` · ${ratio.m} 전세가율 ${((100 * ratio.price) / ratio.sale).toFixed(1)}%` : '')
      : '';
    chart.replaceChildren();
    chart.className = matches.length ? 'bars' : '';
    note.textContent = '';
    for (const p of matches.length ? points : []) {
      const label =
        p.m +
        ' · ' +
        p.count +
        '건 · ' +
        (p.price ? formatPrice(p.price) + '원' : '계약 없음') +
        (p.sale ? ' · 매매 ' + formatPrice(p.sale) + '원' : '');
      for (const [series, value] of (hasSales ? [p.price, p.sale] : [p.price]).entries()) {
        const button = document.createElement('button');
        button.style.height = (value ? Math.max(2, (100 * value) / high) : 1) + '%';
        if (!value) button.style.background = 'var(--line)';
        else if (series === 1) button.style.background = '#008275';
        button.title = label;
        button.setAttribute('aria-label', label);
        button.onclick = button.onfocus = () => {
          note.textContent = label;
        };
        chart.append(button);
      }
      if (p.price) note.textContent = label;
    }
    body.replaceChildren();
    let count = 0;
    function more() {
      for (const r of matches.slice(count, count + LEASE_PAGE)) {
        const tr = body.insertRow();
        for (const value of leaseCells(r, monthly)) tr.insertCell().textContent = value;
      }
      count += LEASE_PAGE;
      next.hidden = count >= matches.length;
    }
    next.onclick = more;
    more();
  } catch {
    request = undefined;
    const message = '불러오지 못했습니다. 탭을 다시 선택하세요.';
    if (body.rows.length) note.textContent = '월별 차트와 나머지 계약을 ' + message;
    else summary.textContent = '계약을 ' + message;
  }
}
function activate(kind: string) {
  if (sales) sales.hidden = kind !== '매매';
  for (const tab of root.querySelectorAll<HTMLElement>('[data-tab]'))
    tab.setAttribute('aria-pressed', String(tab.dataset.tab === kind));
  for (const panel of root.querySelectorAll<HTMLElement>('[data-panel]')) {
    panel.hidden = panel.dataset.panel !== kind;
    if (!panel.hidden && panel.querySelector('[data-size]')) void display(panel);
  }
  if (kind !== '매매')
    (window as Window & { dataLayer?: object[] }).dataLayer?.push({
      event:
        kind === '관리비' ? 'management_compare' : kind === '청약' ? 'subscription_history' : 'rental_view',
      kind,
    });
}
for (const tab of root.querySelectorAll<HTMLButtonElement>('[data-tab]'))
  tab.onclick = () => activate(tab.dataset.tab!);
for (const input of root.querySelectorAll('select'))
  input.onchange = () => void display(input.closest('section')!);
if (!sales) activate(root.querySelector<HTMLElement>('[data-tab]')!.dataset.tab!);

const share = document.querySelector<HTMLButtonElement>('[data-share]')!;
share.hidden = false;
share.addEventListener('click', async () => {
  const status = document.querySelector<HTMLElement>('[data-share-status]')!;
  const url = document.querySelector<HTMLInputElement>('[data-share-url]')!;
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(location.href);
    status.textContent = sales && !sales.hidden ? '이 전용면적과 기간을 담은 주소를 복사했습니다.' : '단지 주소를 복사했습니다.';
    url.hidden = true;
  } catch {
    status.textContent = '아래 주소를 복사해 공유할 수 있습니다.';
    url.hidden = false;
    url.value = location.href;
    url.select();
  }
});
