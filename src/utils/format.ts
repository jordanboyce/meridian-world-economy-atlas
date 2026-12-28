export function formatUsdCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatBillionsUsd(billions: number | null | undefined): string {
  if (billions === null || billions === undefined || !Number.isFinite(billions)) return 'N/A';
  const abs = Math.abs(billions);
  const sign = billions < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(2)}T`;
  if (abs >= 10) return `${sign}$${abs.toFixed(0)}B`;
  return `${sign}$${abs.toFixed(1)}B`;
}

export function formatPct(
  value: number | null | undefined,
  decimals = 1,
  withSign = false
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  const sign = withSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(decimals)}%`;
}

export function formatNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function stabilityLabel(score: number): {
  label: string;
  tier: 'high' | 'moderate' | 'guarded' | 'fragile' | 'critical';
} {
  if (score >= 74) return { label: 'Resilient', tier: 'high' };
  if (score >= 60) return { label: 'Stable', tier: 'moderate' };
  if (score >= 48) return { label: 'Guarded', tier: 'guarded' };
  if (score >= 35) return { label: 'Fragile', tier: 'fragile' };
  return { label: 'Critical', tier: 'critical' };
}

export function sectorDisplayName(sector: string): string {
  switch (sector) {
    case 'services':
      return 'Services & Finance';
    case 'manufacturing':
      return 'Advanced Manufacturing';
    case 'extractive':
      return 'Energy & Extractives';
    case 'agriculture':
      return 'Agriculture & Primary';
    case 'industrial':
      return 'Heavy Industry';
    default:
      return sector;
  }
}

export function commodityDisplayName(cat: string): string {
  switch (cat) {
    case 'energy':
      return 'Oil, Gas & Fuels';
    case 'semiconductors':
      return 'Semiconductors & Electronics';
    case 'minerals':
      return 'Critical Minerals & Metals';
    case 'food':
      return 'Grains & Foodstuffs';
    case 'fertilizers':
      return 'Fertilizers & Crop Inputs';
    case 'manufacturing':
      return 'Industrial Manufacturing';
    case 'pharma':
      return 'Pharmaceuticals';
    default:
      return cat;
  }
}
