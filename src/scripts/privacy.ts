import { advertisingRevoked, loadAdvertising } from './advertising.ts';
import { choice, save } from '../lib/preferences.ts';

const banner = document.querySelector<HTMLElement>('[data-analytics-notice]');
const settings = document.querySelector<HTMLFormElement>('[data-preferences]');
let loaded = false;
function loadAnalytics() {
  if (loaded) return;
  const w = window as Window & {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  };
  if (!w.gtag || !w.dataLayer) return;
  loaded = true;
  w.gtag('consent', 'update', { analytics_storage: 'granted' });
  w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-NRT3QJ8Z';
  document.head.append(script);
}
const live = document.documentElement.hasAttribute('data-live');
if (live && choice('analytics') === 'allow') loadAnalytics();
const analyticsBox = banner?.querySelector<HTMLInputElement>('[name=analytics]');
const adsBox = banner?.querySelector<HTMLInputElement>('[name=ads]');
function syncBanner() {
  if (!banner) return;
  if (analyticsBox) analyticsBox.checked = choice('analytics') === 'allow';
  if (adsBox) adsBox.checked = choice('ads') === 'allow';
  banner.hidden = choice('analytics') !== null && (!adsBox || choice('ads') !== null);
}
syncBanner();
loadAdvertising();
if (banner) {
  for (const button of banner.querySelectorAll('button')) {
    button.onclick = () => {
      const answer = button.dataset.answer;
      const allowed = (box?: HTMLInputElement | null) =>
        answer === 'selected' ? !!box?.checked : answer === 'allow';
      if (!save('analytics', allowed(analyticsBox)) || (adsBox && !save('ads', allowed(adsBox)))) {
        banner.querySelector('p')!.textContent = '이 브라우저에서는 설정을 저장할 수 없습니다.';
        return;
      }
      syncSettings();
    };
  }
}
let syncForm = () => {};
if (settings) {
  const analytics = settings.querySelector<HTMLInputElement>('[name=analytics]')!;
  const ads = settings.querySelector<HTMLInputElement>('[name=ads]');
  const comments = settings.querySelector<HTMLInputElement>('[name=comments]')!;
  const message = settings.querySelector('output')!;
  syncForm = () => {
    analytics.checked = choice('analytics') === 'allow';
    if (ads) ads.checked = choice('ads') === 'allow';
    comments.checked = choice('comments') !== 'deny';
  };
  syncForm();
  settings.hidden = false;
  settings.onsubmit = (e) => {
    e.preventDefault();
    const before = choice('analytics');
    if (!save('analytics', analytics.checked) || !save('comments', comments.checked) ||
        (ads && !save('ads', ads.checked))) {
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
let reloading = false;
function syncSettings() {
  if (reloading) return;
  const analytics = choice('analytics');
  // Executed third-party scripts can keep running after their script element is removed.
  if (
    advertisingRevoked() ||
    (loaded && analytics !== 'allow') ||
    (document.querySelector('[data-apartment-comments]') &&
      commentsEnabled !== (choice('comments') !== 'deny'))
  ) {
    reloading = true;
    location.reload();
    return;
  }
  syncBanner();
  loadAdvertising();
  syncForm();
  if (live && analytics === 'allow') loadAnalytics();
}
window.addEventListener('pageshow', (e) => {
  if (e.persisted) syncSettings();
});
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === 'apt.ads.v1' || e.key === 'apt.analytics.v1' || e.key === 'apt.comments.v1') syncSettings();
});
