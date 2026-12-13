import { choice } from '../lib/preferences.ts';

let requested = false;
export function advertisingRevoked() {
  return requested && choice('ads') !== 'allow';
}
export function loadAdvertising() {
  if (choice('ads') !== 'allow') return;
  const template = document.querySelector<HTMLTemplateElement>('template[data-ad-template]');
  if (!template || requested) return;
  requested = true;
  const unit = template.content.querySelector('ins')!;
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + unit.dataset.adClient;
  script.onload = () => {
    if (choice('ads') !== 'allow') return;
    const ad = template.content.querySelector('aside')!;
    template.replaceWith(ad);
    const w = window as Window & { adsbygoogle?: object[] };
    try {
      (w.adsbygoogle ??= []).push({});
    } catch {
      ad.remove();
    }
  };
  document.head.append(script);
}
