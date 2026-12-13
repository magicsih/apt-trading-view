import { choice, save } from '../lib/preferences.ts';

const banner = document.querySelector<HTMLElement>('[data-analytics-notice]');
const settings = document.querySelector<HTMLFormElement>('[data-preferences]');
function loadAnalytics() {
  const w = window as Window & { dataLayer?: unknown[] };
  const layer = (w.dataLayer ??= []);
  layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-NRT3QJ8Z';
  document.head.append(script);
}
const live = document.querySelector('meta[name="google-adsense-account"]') !== null;
if (live && choice('analytics') === 'allow') loadAnalytics();
if (banner) {
  banner.hidden = choice('analytics') !== null;
  for (const button of banner.querySelectorAll('button')) {
    button.onclick = () => {
      const yes = button.dataset.answer === 'allow';
      if (!save('analytics', yes)) {
        banner.querySelector('p')!.textContent =
          '이 브라우저에서는 설정을 저장할 수 없어 방문 분석을 사용하지 않습니다.';
        banner.querySelectorAll('button').forEach((b) => (b.hidden = true));
        return;
      }
      banner.hidden = true;
      if (yes && live) loadAnalytics();
    };
  }
}
if (settings) {
  const analytics = settings.querySelector<HTMLInputElement>('[name=analytics]')!;
  const comments = settings.querySelector<HTMLInputElement>('[name=comments]')!;
  const message = settings.querySelector('output')!;
  const reset = () => {
    analytics.checked = choice('analytics') === 'allow';
    comments.checked = choice('comments') !== 'deny';
  };
  reset();
  settings.hidden = false;
  settings.onsubmit = (e) => {
    e.preventDefault();
    const before = choice('analytics');
    if (!save('analytics', analytics.checked) || !save('comments', comments.checked)) {
      reset();
      message.textContent = '설정을 저장하지 못했습니다. 브라우저의 사이트 저장 권한을 확인하세요.';
      return;
    }
    if (before === 'allow' && !analytics.checked) {
      location.reload();
      return;
    }
    if (before !== 'allow' && analytics.checked && live) loadAnalytics();
    message.textContent = '이 브라우저에 저장했습니다.';
  };
}
const initialSettings = () => [choice('analytics'), choice('comments')].join(':');
let currentSettings = initialSettings();
window.addEventListener('pagehide', () => {
  currentSettings = initialSettings();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted && currentSettings !== initialSettings()) location.reload();
});
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === 'apt.analytics.v1' || e.key === 'apt.comments.v1') location.reload();
});
