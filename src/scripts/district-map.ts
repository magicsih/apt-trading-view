import { scales, type Metric } from '../lib/district-map.ts';
import { DISTRICTS, type District } from '../lib/market.ts';

type Cell = { label:string; detail:string; rank:string; color:string; ink:string };
const root = document.querySelector<HTMLElement>('#district-map')!;
const find = <T extends HTMLElement = HTMLElement>(key:string) => root.querySelector<T>('[data-'+key+']')!;
const views: Record<string, Record<District,Cell>> = JSON.parse(find('views').textContent!);
const band = find<HTMLSelectElement>('band');
const choose = find<HTMLSelectElement>('choose');
const metrics = root.querySelectorAll<HTMLButtonElement>('[data-metric]');
const groups = root.querySelectorAll<SVGGElement>('[data-gu]');
let metric:Metric = 'price';

function render() {
  const selected = choose.value as District;
  band.hidden = metric === 'count';
  const cells = views[metric + (band.hidden ? '' : band.value)];
  const scale = scales[metric];
  for (const button of metrics) button.setAttribute('aria-pressed', String(button.dataset.metric === metric));
  for (const group of groups) {
    const code = group.dataset.gu as District;
    const cell = cells[code];
    group.setAttribute('aria-pressed', String(selected === code));
    group.setAttribute('aria-label', DISTRICTS[code]+' '+cell.label);
    group.querySelector('path')!.setAttribute('fill',cell.color);
    group.querySelector('text')!.setAttribute('fill',cell.ink);
    group.querySelector('text')!.setAttribute('stroke',cell.color);
  }
  root.querySelectorAll<HTMLElement>('.gu-key span span').forEach((item,i) => {
    item.textContent = scale.labels[i];
    item.previousElementSibling!.setAttribute('style','background:'+scale.colors[i]);
  });
  const current = cells[selected];
  find('title').textContent = DISTRICTS[selected]+' · '+(band.hidden ? '' : band.value+'㎡대 ')+scale.title;
  find('figure').textContent = current.label;
  find('place').textContent = current.rank;
  find('explain').textContent = current.detail;
  const visit = find<HTMLAnchorElement>('visit');
  visit.href = choose.selectedOptions[0].dataset.url!;
  visit.textContent = DISTRICTS[selected]+' 단지 보기';
}
for (const button of metrics) button.onclick = () => {
  metric = button.dataset.metric as Metric;
  render();
};
for (const group of groups) {
  const select = () => { choose.value = group.dataset.gu!; render(); };
  group.onclick = select;
  group.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  };
}
band.onchange = choose.onchange = render;
render();
