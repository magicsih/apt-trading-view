import { createChart, HistogramSeries, LineSeries, ColorType, type ISeriesApi, type Time } from 'lightweight-charts';
import { formatPrice, monthsEnding, RANGES, summarize, TRADE_TYPES, type Apartment, type Range } from '../lib/market.ts';

type ChartData = Pick<Apartment, 'areas' | 'defaultArea'> & { endMonth: string };
const page = document.querySelector<HTMLElement>('[data-apartment]')!;
const select = <T extends HTMLElement>(name: string) => page.querySelector<T>(`[data-${name}]`)!;
const { areas, defaultArea, endMonth } = JSON.parse(select('apartment-data').textContent!) as ChartData;
const areaInput = select<HTMLSelectElement>('area');
const monthInput = select<HTMLSelectElement>('month');
const monthsLabel = select('month-label');
const container = select('chart');
const empty = select('chart-empty');
const readout = select('chart-readout');
const more = select<HTMLButtonElement>('more');
const share = select<HTMLButtonElement>('share');
const table = select<HTMLTableSectionElement>('trades');
const rangeButtons = [...page.querySelectorAll<HTMLButtonElement>('[data-range]')];
const limit = 20;
let range: Range = '3y';
let selected = areas.find(({ area }) => area === defaultArea)!;
let month = '';
let visibleRows = limit;
let series: ISeriesApi<'Line'>[] = [];
let summary: ReturnType<typeof summarize> = [];
let chart: ReturnType<typeof createChart> | undefined;
let counts: ISeriesApi<'Histogram'> | undefined;
const priceLabel = (amount: number) => `${(amount / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 2 })}억`;
const rangeLabel = () => `${range[0]}년`;
const monthLabel = (value: string) => `${value.slice(0, 4)}년 ${Number(value.slice(5))}월`;

function readFilters() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const requestedRange = hash.get('range');
  range = requestedRange && Object.hasOwn(RANGES, requestedRange) ? requestedRange as Range : '3y';
  selected = areas.find(({ area }) => area === hash.get('area')) ?? areas.find(({ area }) => area === defaultArea)!;
}

function saveFilters() {
  const hash = new URLSearchParams({ area: selected.area, range });
  history.replaceState(null, '', `#${hash}`);
}

function renderTable() {
  const firstMonth = monthsEnding(endMonth, RANGES[range])[0];
  const filtered = selected.trades.filter(({ date }) => month ? date.startsWith(month) : date.slice(0, 7) >= firstMonth);
  select('table-summary').textContent = `전용 ${selected.area}㎡ · ${month ? monthLabel(month) : `최근 ${rangeLabel()}`} · ${filtered.length.toLocaleString('ko-KR')}건`;
  table.replaceChildren();
  for (const trade of filtered.slice(0, visibleRows)) {
    const row = table.insertRow();
    for (const value of [trade.date, `${formatPrice(trade.price)}원`, trade.floor ?? '–', TRADE_TYPES[trade.type]]) {
      row.insertCell().textContent = String(value);
    }
  }
  if (!filtered.length) {
    const cell = table.insertRow().insertCell();
    cell.colSpan = 4;
    cell.className = 'no-trades';
    cell.textContent = '선택한 기간에 거래 내역이 없습니다.';
  }
  more.hidden = filtered.length <= visibleRows;
}

function describeMonth(value: string) {
  const point = summary.find((point) => point.month === value);
  if (!point) return '차트 또는 아래 계약월 메뉴에서 월별 내역을 확인할 수 있습니다.';
  const label = monthLabel(point.month);
  if (point.median === null) return `${label} · 거래 0건`;
  return `${label} · 중위 ${formatPrice(point.median)}원 · 최저 ${formatPrice(point.low!)}원 · 최고 ${formatPrice(point.high!)}원 · ${point.count}건`;
}

function chooseMonth(value: string) {
  if (value && !summary.some((point) => point.month === value)) return;
  month = value;
  monthInput.value = value;
  visibleRows = limit;
  readout.textContent = describeMonth(value);
  renderTable();
}

function timeMonth(time: Time | undefined) {
  if (typeof time === 'string') return time.slice(0, 7);
  if (typeof time === 'object') return `${time.year}-${String(time.month).padStart(2, '0')}`;
  return '';
}

function renderChart() {
  for (const item of series) chart?.removeSeries(item);
  series = [];
  const hasTrades = summary.some((point) => point.count > 0);
  container.hidden = !hasTrades;
  empty.hidden = hasTrades;
  empty.textContent = '선택한 기간에 거래가 없습니다. 기간을 늘리거나 다른 전용면적을 선택하세요.';
  if (!hasTrades) return;
  if (!chart) {
    chart = createChart(container, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: '#ffffff' }, textColor: '#36495e', fontSize: 12, attributionLogo: true,
        panes: { separatorColor: '#e3eaf1', separatorHoverColor: '#dbe5ef' } },
      rightPriceScale: { borderColor: '#e3eaf1', minimumWidth: 60 },
      timeScale: { borderColor: '#e3eaf1', minBarSpacing: 4, fixLeftEdge: true, fixRightEdge: true },
      grid: { vertLines: { color: '#f0f3f7' }, horzLines: { color: '#f0f3f7' } },
      handleScroll: { vertTouchDrag: false, mouseWheel: false },
    });
    counts = chart.addSeries(HistogramSeries, { color: '#7696bb', priceFormat: { type: 'volume', precision: 0 }, priceLineVisible: false, lastValueVisible: false }, 1);
    chart.panes()[0].setPreserveEmptyPane(true);
    chart.panes()[1].setHeight(78);
    chart.subscribeCrosshairMove(({ time }) => { readout.textContent = describeMonth(timeMonth(time) || month); });
    chart.subscribeClick(({ time }) => { if (time) chooseMonth(timeMonth(time)); });
  }
  const barData = summary.map(({ month, count }) => ({ time: `${month}-01`, value: count }));
  counts!.setData(barData);
  for (const key of ['low', 'high'] as const) {
    const bound = chart.addSeries(LineSeries, { color: '#637a94', lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: 2,
      priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: priceLabel, minMove: 100 } });
    bound.setData(summary.map((point) => point[key] === null ? { time: `${point.month}-01` } : { time: `${point.month}-01`, value: point[key] }));
    series.push(bound);
  }

  // 빈 달을 가로질러 가격선을 잇지 않는다.
  let segment: { time: string; value: number }[] = [];
  for (const point of [...summary, null]) {
    if (point?.median != null) { segment.push({ time: `${point.month}-01`, value: point.median }); continue; }
    if (!segment.length) continue;
    const median = chart.addSeries(LineSeries, { color: '#1259af', lineWidth: 2, pointMarkersVisible: true, pointMarkersRadius: 3,
      priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: priceLabel, minMove: 100 } });
    median.setData(segment);
    series.push(median);
    segment = [];
  }
  chart.timeScale().fitContent();
}

function render() {
  areaInput.value = selected.area;
  for (const button of rangeButtons) button.setAttribute('aria-pressed', String(button.dataset.range === range));
  summary = summarize(selected.trades, endMonth, RANGES[range]);
  monthInput.replaceChildren(new Option('전체 월', ''), ...[...summary].reverse().map(({ month, count }) =>
    new Option(`${monthLabel(month)} · ${count}건`, month)));
  const latest = selected.trades[0];
  select('latest').textContent = `${formatPrice(latest.price)}원`;
  select('latest-date').textContent = `${latest.date} 계약`;
  select('area-metric').textContent = `${selected.area}㎡`;
  select('period-label').textContent = `최근 ${rangeLabel()} 거래`;
  select('period-count').textContent = `${summary.reduce((sum, point) => sum + point.count, 0).toLocaleString('ko-KR')}건`;
  chooseMonth('');
  renderChart();
}

readFilters();
render();
areaInput.disabled = false;
select<HTMLFieldSetElement>('periods').disabled = false;
share.hidden = false;
monthsLabel.hidden = false;
readout.hidden = false;
areaInput.addEventListener('change', () => {
  selected = areas.find(({ area }) => area === areaInput.value) ?? selected;
  saveFilters();
  render();
});
for (const button of rangeButtons) button.addEventListener('click', () => {
  range = button.dataset.range as Range;
  saveFilters();
  render();
});
monthInput.addEventListener('change', () => chooseMonth(monthInput.value));
more.addEventListener('click', () => { visibleRows += limit; renderTable(); });
window.addEventListener('hashchange', () => { readFilters(); render(); });
share.addEventListener('click', async () => {
  saveFilters();
  const status = select('share-status');
  const url = select<HTMLInputElement>('share-url');
  status.hidden = false;
  try {
    await navigator.clipboard.writeText(location.href);
    status.textContent = '이 전용면적과 기간을 담은 주소를 복사했습니다.';
    url.hidden = true;
  } catch {
    status.textContent = '아래 주소를 복사해 공유할 수 있습니다.';
    url.hidden = false;
    url.value = location.href;
    url.select();
  }
});
