export type Placement = 'HOME' | 'APARTMENT' | 'RANKING' | 'REPORT';

export function manualSlot(
  placement: Placement,
  live: boolean,
  config: Record<string, string | undefined>,
  trades = 0,
) {
  if (!live || config.APT_ADS_ENABLED !== '1') return null;
  if (placement === 'APARTMENT' && trades < 10) return null;
  const id = config['APT_AD_SLOT_' + placement];
  return id && /^\d{10}$/.test(id) ? id : null;
}

export function adsEnabled(live: boolean, config: Record<string, string | undefined>) {
  if (!live || config.APT_ADS_ENABLED !== '1') return false;
  const placements: Placement[] = ['HOME', 'APARTMENT', 'RANKING', 'REPORT'];
  const slots = placements.map((name) => manualSlot(name, live, config, 10));
  if (slots.includes(null) || new Set(slots).size !== placements.length) {
    throw Error('광고 단위 네 개에 서로 다른 10자리 번호가 필요합니다.');
  }
  return true;
}
