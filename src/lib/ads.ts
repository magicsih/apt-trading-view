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
