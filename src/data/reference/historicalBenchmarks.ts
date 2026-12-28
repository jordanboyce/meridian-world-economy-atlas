export interface HistoricalBenchmark {
  id: string;
  year: string;
  name: string;
  shortName: string;
  worldGdpDeltaPct: number;
  globalCpiShiftPp: number;
  polarity: 'shock' | 'boom';
  note: string;
}

/**
 * Calibrated real-world macro benchmarks (IMF WEO / World Bank / EIA)
 * so users can immediately grasp the scale of any simulated scenario.
 */
export const HISTORICAL_BENCHMARKS: HistoricalBenchmark[] = [
  {
    id: 'oil_1973',
    year: '1973–74',
    name: '1973 OPEC Oil Embargo',
    shortName: '1973 Oil Embargo',
    worldGdpDeltaPct: -1.8,
    globalCpiShiftPp: 4.2,
    polarity: 'shock',
    note: 'Quadrupled crude oil prices and triggered global stagflation across industrial importers.',
  },
  {
    id: 'gfc_2008',
    year: '2008–09',
    name: '2008 Global Financial Crisis',
    shortName: '2008 Financial Crisis',
    worldGdpDeltaPct: -2.1,
    globalCpiShiftPp: -1.4,
    polarity: 'shock',
    note: 'Synchronized credit freeze contracted global trade and output with disinflationary demand collapse.',
  },
  {
    id: 'covid_2020',
    year: '2020',
    name: '2020 COVID-19 Supply Freeze',
    shortName: '2020 COVID Freeze',
    worldGdpDeltaPct: -3.1,
    globalCpiShiftPp: -0.6,
    polarity: 'shock',
    note: 'Simultaneous port, factory, and mobility shutdowns caused the sharpest postwar global GDP drop.',
  },
  {
    id: 'ukraine_2022',
    year: '2022',
    name: '2022 Ukraine Gas & Grain Shock',
    shortName: '2022 Gas & Grain Shock',
    worldGdpDeltaPct: -0.9,
    globalCpiShiftPp: 3.1,
    polarity: 'shock',
    note: 'Black Sea grain halt and European gas severance spiked global food and energy inflation.',
  },
  {
    id: 'internet_1990s',
    year: '1995–2000',
    name: '1990s Internet & Trade Boom',
    shortName: '1990s Tech Boom',
    worldGdpDeltaPct: 1.4,
    globalCpiShiftPp: -0.8,
    polarity: 'boom',
    note: 'IT capital deepening and lower logistics costs drove disinflationary global productivity gains.',
  },
];

export interface BenchmarkComparison {
  closest: HistoricalBenchmark;
  gdpRatioText: string;
  summary: string;
}

export function compareToHistoricalBenchmark(
  worldGdpDeltaPct: number,
  globalCpiShiftPp: number
): BenchmarkComparison {
  const isBoom = worldGdpDeltaPct > 0.25;
  const pool = isBoom
    ? HISTORICAL_BENCHMARKS.filter((b) => b.polarity === 'boom')
    : HISTORICAL_BENCHMARKS.filter((b) => b.polarity === 'shock');

  let best = pool[0] ?? HISTORICAL_BENCHMARKS[0];
  let bestDist = Infinity;

  for (const b of pool) {
    const dGdp = (worldGdpDeltaPct - b.worldGdpDeltaPct) * 1.4;
    const dCpi = (globalCpiShiftPp - b.globalCpiShiftPp) * 0.7;
    const dist = Math.hypot(dGdp, dCpi);
    if (dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }

  const ratio = Math.abs(worldGdpDeltaPct) / Math.max(0.4, Math.abs(best.worldGdpDeltaPct));
  const roundedRatio = Math.max(0.2, Math.round(ratio * 10) / 10);
  const gdpRatioText = `${roundedRatio.toFixed(1)}× ${best.shortName}`;

  const cpiCompare =
    Math.abs(globalCpiShiftPp) >= Math.abs(best.globalCpiShiftPp) * 0.85
      ? 'with comparable or sharper price pressure'
      : 'with milder global price pressure';

  return {
    closest: best,
    gdpRatioText,
    summary: `Comparable to ${roundedRatio.toFixed(1)}× the ${best.name} (${best.worldGdpDeltaPct > 0 ? '+' : ''}${best.worldGdpDeltaPct}% GDP) ${cpiCompare}.`,
  };
}
