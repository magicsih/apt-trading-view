import { choice, save } from '../lib/preferences.ts';

const banner = document.querySelector<HTMLElement>('[data-analytics-notice]');
const settings = document.querySelector<HTMLFormElement>('[data-preferences]');
let loaded = false;
function loadAnalytics() {
  if (loaded) return;
  loaded = true;
  const w = window as Window & { dataLayer?: unknown[] };
  const layer = (w.dataLayer ??= []);
  // Google consent commands must precede the container start event.
  function command(..._args: unknown[]) {
    layer.push(arguments);
  }
  command('consent', 'default', {
    analytics_storage: 'granted',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
  layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-NRT3QJ8Z';
  document.head.append(script);
}
const live = document.documentElement.hasAttribute('data-live');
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
let syncForm = () => {};
if (settings) {
  const analytics = settings.querySelector<HTMLInputElement>('[name=analytics]')!;
  const comments = settings.querySelector<HTMLInputElement>('[name=comments]')!;
  const message = settings.querySelector('output')!;
  syncForm = () => {
    analytics.checked = choice('analytics') === 'allow';
    comments.checked = choice('comments') !== 'deny';
  };
  syncForm();
  settings.hidden = false;
  settings.onsubmit = (e) => {
    e.preventDefault();
    const before = choice('analytics');
    if (!save('analytics', analytics.checked) || !save('comments', comments.checked)) {
      syncForm();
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
const commentsEnabled = choice('comments') !== 'deny';
function syncSettings() {
  const analytics = choice('analytics');
  // Executed third-party scripts can keep running after their script element is removed.
  if (
    (loaded && analytics !== 'allow') ||
    (document.querySelector('[data-apartment-comments]') &&
      commentsEnabled !== (choice('comments') !== 'deny'))
  ) {
    location.reload();
    return;
  }
  if (banner) banner.hidden = analytics !== null;
  syncForm();
  if (live && analytics === 'allow') loadAnalytics();
}
window.addEventListener('pageshow', (e) => {
  if (e.persisted) syncSettings();
});
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === 'apt.analytics.v1' || e.key === 'apt.comments.v1') syncSettings();
});
