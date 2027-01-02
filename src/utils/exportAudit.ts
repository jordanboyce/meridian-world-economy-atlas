import type {
  GlobalSimulationResult,
  MarketSimulationResult,
  ProbabilisticSimulationResult,
  SimulationConfig,
  WorldEconomyDataset,
} from '../types/economy';

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildMarketsAuditCsv(
  marketSim: MarketSimulationResult,
  simConfig: SimulationConfig
): string {
  const headers = [
    'symbol',
    'name',
    'asset_class',
    'data_status',
    'spot_price',
    'unit',
    'change_1d_pct',
    'vol_3m_pct',
    'vol_1y_pct',
    'empirical_spx_beta_1y',
    'empirical_spx_corr_1y',
    'empirical_oil_corr_1y',
    'empirical_gold_corr_1y',
    'empirical_sample_days',
    'horizon_months',
    'pra_regime',
    'p10_return_or_yShift',
    'p50_return_or_yShift',
    'p90_return_or_yShift',
    'cvar10_tail',
    'p10_target_price',
    'p50_target_price',
    'p90_target_price',
    'cvar10_tail_price',
    'prob_drawdown_10pct',
    'prob_rally_10pct',
    'empirical_beta_component_pct',
    'structural_overlay_component_pct',
    'factor_profile',
    'top_drivers',
  ];

  const rows = marketSim.forecasts.map((f) => [
    f.quote.symbol,
    f.quote.name,
    f.quote.assetClass,
    f.quote.isLive ? 'LIVE_YAHOO' : 'FALLBACK_STALE',
    f.quote.price,
    f.quote.unit,
    f.quote.change1dPct,
    f.quote.empirical?.vol3mPct ?? f.quote.annualizedVolPct,
    f.quote.empirical?.vol1yPct ?? '',
    f.quote.empirical?.betaToSpx ?? '',
    f.quote.empirical?.corrToSpx ?? '',
    f.quote.empirical?.corrToOil ?? '',
    f.quote.empirical?.corrToGold ?? '',
    f.quote.empirical?.sampleDays ?? 0,
    simConfig.durationMonths,
    marketSim.uncertaintyRegime,
    f.returnDist.p10,
    f.returnDist.p50,
    f.returnDist.p90,
    f.returnDist.cvar10,
    f.priceDist.p10,
    f.priceDist.p50,
    f.priceDist.p90,
    f.priceDist.cvar10,
    f.probDrawdown10Pct,
    f.probRally10Pct,
    f.empiricalBetaComponentPct,
    f.structuralOverlayComponentPct,
    f.factorProfileLabel,
    f.topDrivers.map((d) => `${d.label} (${d.impactPct >= 0 ? '+' : ''}${d.impactPct})`).join(' | '),
  ]);

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
}

export function downloadMarketsAuditCsv(
  marketSim: MarketSimulationResult,
  simConfig: SimulationConfig
) {
  const csv = buildMarketsAuditCsv(marketSim, simConfig);
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(csv, `meridian-markets-pra-audit-${stamp}.csv`, 'text/csv;charset=utf-8');
}

export function downloadMarketsAuditJson(
  marketSim: MarketSimulationResult,
  simConfig: SimulationConfig,
  simulation: GlobalSimulationResult,
  dataset: WorldEconomyDataset
) {
  const bundle = {
    exportedAt: new Date().toISOString(),
    datasetProvenance: {
      generatedAt: dataset.provenance.generatedAt,
      sha256: dataset.provenance.integrity?.sha256 ?? null,
      sources: dataset.provenance.sources.map((s) => ({
        name: s.name,
        endpoint: s.endpoint,
        lastUpdated: s.lastUpdated,
      })),
    },
    scenarioConfig: simConfig,
    macroAnchor: {
      worldGdpDeltaPct: simulation.worldGdpDeltaPct,
      globalInflationSpikePct: simulation.globalInflationSpikePct,
      countriesInSevereStress: simulation.countriesInSevereStress,
      globalTradeAtRiskBillionUsd: simulation.globalTradeAtRiskBillionUsd,
    },
    marketSimulation: marketSim,
  };
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(
    JSON.stringify(bundle, null, 2),
    `meridian-markets-pra-audit-${stamp}.json`,
    'application/json;charset=utf-8'
  );
}

export function buildEconomyAuditCsv(
  dataset: WorldEconomyDataset,
  simulation?: GlobalSimulationResult,
  probabilistic?: ProbabilisticSimulationResult
): string {
  const headers = [
    'iso3',
    'country_name',
    'region',
    'gdp_usd',
    'gdp_year',
    'gdp_source',
    'gdp_growth_pct',
    'growth_year',
    'cpi_inflation_pct',
    'inflation_year',
    'imf_debt_to_gdp_pct',
    'debt_year',
    'import_cover_months',
    'baseline_stability',
    'wb_imf_reconciled_status',
    'wb_imf_discrepancies',
    'comtrade_status',
    'data_confidence_score',
    'sim_gdp_delta_pct',
    'sim_cpi_delta_pp',
    'sim_p10_gdp_pct',
    'sim_p90_gdp_pct',
    'world_bank_url',
  ];

  const rows = dataset.countries.map((c) => {
    const imp = simulation?.countryImpacts[c.iso3];
    const risk = probabilistic?.countryRisk[c.iso3];
    const audit = c.sourceAudit;
    const discText = (audit?.wbVsImfDiscrepancies ?? [])
      .map((d) => `${d.metric}: WB ${d.wbValue} (${d.wbYear}) vs IMF ${d.imfValue} (${d.imfYear})`)
      .join(' | ');

    return [
      c.iso3,
      c.name,
      c.region,
      c.metrics.gdpUsd ?? '',
      audit?.gdpYear ?? c.metrics.gdpYear ?? '',
      audit?.gdpSource ?? '',
      c.metrics.gdpGrowthPct ?? '',
      audit?.growthYear ?? '',
      c.metrics.inflationPct ?? '',
      audit?.inflationYear ?? '',
      c.metrics.debtToGdpPct ?? '',
      audit?.debtYear ?? '',
      c.importCoverMonths ?? '',
      c.stabilityScore,
      audit?.reconciledStatus ?? '',
      discText,
      audit?.comtradeStatus ?? '',
      risk?.confidence.score ?? '',
      imp?.gdpDeltaPct ?? '',
      imp?.inflationDeltaPct ?? '',
      risk?.gdp.p10 ?? '',
      risk?.gdp.p90 ?? '',
      `https://data.worldbank.org/country/${c.iso3}`,
    ];
  });

  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\n');
}

export function downloadEconomyAuditCsv(
  dataset: WorldEconomyDataset,
  simulation?: GlobalSimulationResult,
  probabilistic?: ProbabilisticSimulationResult
) {
  const csv = buildEconomyAuditCsv(dataset, simulation, probabilistic);
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(csv, `meridian-world-economy-audit-${stamp}.csv`, 'text/csv;charset=utf-8');
}
