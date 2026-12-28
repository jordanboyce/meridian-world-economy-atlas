import React, { useMemo, useState } from 'react';
import { Home } from 'lucide-react';
import type {
  CountryProfile,
  CountrySimulationImpact,
  SimulationConfig,
} from '../types/economy';

export type HouseholdIndustry =
  | 'general'
  | 'tech_services'
  | 'manufacturing'
  | 'energy'
  | 'agriculture'
  | 'healthcare';

const INDUSTRY_LABELS: Record<HouseholdIndustry, string> = {
  general: 'General Household',
  tech_services: 'Tech & Services',
  manufacturing: 'Manufacturing & Trades',
  energy: 'Energy & Utilities',
  agriculture: 'Food & Agriculture',
  healthcare: 'Healthcare & Bio',
};

const STORAGE_INDUSTRY_KEY = 'meridian_household_industry_v1';

function readStoredIndustry(): HouseholdIndustry {
  if (typeof window === 'undefined') return 'general';
  const raw = window.localStorage.getItem(STORAGE_INDUSTRY_KEY) as HouseholdIndustry | null;
  return raw && raw in INDUSTRY_LABELS ? raw : 'general';
}

interface SignalBadge {
  label: string;
  tone: 'good' | 'neutral' | 'warn' | 'bad';
}

function billSignal(pressureScore: number): SignalBadge {
  if (pressureScore >= 3.2) return { label: 'Sharp Rise', tone: 'bad' };
  if (pressureScore >= 1.2) return { label: 'Rising', tone: 'warn' };
  if (pressureScore <= -1.2) return { label: 'Easing / Lower', tone: 'good' };
  return { label: 'Near Normal', tone: 'neutral' };
}

function jobsSignal(sectorDeltaPct: number): SignalBadge {
  if (sectorDeltaPct >= 2.2) return { label: 'Hiring Tailwind', tone: 'good' };
  if (sectorDeltaPct >= 0.6) return { label: 'Mild Tailwind', tone: 'good' };
  if (sectorDeltaPct <= -3.0) return { label: 'Layoff Risk', tone: 'bad' };
  if (sectorDeltaPct <= -1.0) return { label: 'Squeeze / Slow', tone: 'warn' };
  return { label: 'Steady', tone: 'neutral' };
}

function rateSignal(cpiDelta: number, debtPct: number | null, gdpDelta: number): SignalBadge {
  const highDebt = (debtPct ?? 60) > 85;
  if (cpiDelta >= 2.2 || (cpiDelta >= 1.2 && highDebt)) {
    return { label: 'Higher for Longer', tone: 'bad' };
  }
  if (cpiDelta >= 0.8) return { label: 'Upward Pressure', tone: 'warn' };
  if (cpiDelta <= -0.9 && gdpDelta < 0) return { label: 'Rate Cuts Likely', tone: 'good' };
  if (cpiDelta <= -0.7 && gdpDelta > 0) return { label: 'Easier Credit', tone: 'good' };
  return { label: 'Steady Rates', tone: 'neutral' };
}

function toneColor(tone: SignalBadge['tone']): string {
  switch (tone) {
    case 'good':
      return '#38c48d';
    case 'warn':
      return '#e0a943';
    case 'bad':
      return '#e0524c';
    case 'neutral':
      return '#9bb0c2';
  }
}

interface HouseholdImpactCardProps {
  country: CountryProfile;
  impact: CountrySimulationImpact | undefined;
  simConfig: SimulationConfig;
}

export const HouseholdImpactCard: React.FC<HouseholdImpactCardProps> = ({
  country,
  impact,
  simConfig,
}) => {
  const [industry, setIndustry] = useState<HouseholdIndustry>(() => readStoredIndustry());

  const handleChangeIndustry = (next: HouseholdIndustry) => {
    setIndustry(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_INDUSTRY_KEY, next);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const assessment = useMemo(() => {
    if (!impact) return null;
    const cpi = impact.inflationDeltaPct;
    const gdp = impact.gdpDeltaPct;
    const fuelImp = (country.metrics.fuelImportsPct ?? 12) / 100;
    const foodImp = (country.metrics.foodImportsPct ?? 10) / 100;

    // Energy/fuel bill pressure combines CPI, fuel import reliance, and energy sector strain
    const energyPressure =
      cpi * (0.7 + fuelImp * 1.4) +
      (impact.sectorImpacts.energyAndMining < -2 && fuelImp > 0.1 ? 1.4 : 0);

    // Grocery bill pressure combines CPI, food import exposure, and agricultural contraction
    const groceryPressure =
      cpi * (0.65 + foodImp * 1.5) +
      (impact.sectorImpacts.agriculture < -2 ? Math.abs(impact.sectorImpacts.agriculture) * 0.28 : 0);

    // Sector-specific job outlook
    let sectorDelta = gdp;
    if (industry === 'tech_services' || industry === 'healthcare') {
      sectorDelta = impact.sectorImpacts.services * 0.75 + gdp * 0.25;
    } else if (industry === 'manufacturing') {
      sectorDelta = impact.sectorImpacts.manufacturing * 0.8 + gdp * 0.2;
    } else if (industry === 'energy') {
      sectorDelta = impact.sectorImpacts.energyAndMining * 0.8 + gdp * 0.2;
    } else if (industry === 'agriculture') {
      sectorDelta = impact.sectorImpacts.agriculture * 0.8 + gdp * 0.2;
    }

    const energy = billSignal(energyPressure);
    const groceries = billSignal(groceryPressure);
    const rates = rateSignal(cpi, country.metrics.debtToGdpPct, gdp);
    const jobs = jobsSignal(sectorDelta);

    // Crisp 1-sentence plain-English takeaway
    let summary = '';
    if (gdp >= 1.2 && cpi <= 0.3) {
      summary = `Over ${simConfig.durationMonths} months, a ${INDUSTRY_LABELS[industry].toLowerCase()} household in ${country.name} benefits from easing living costs and stronger job demand.`;
    } else if (cpi >= 1.8 && gdp <= -1.2) {
      summary = `Stagflation squeeze in ${country.name}: everyday energy and grocery bills climb while ${INDUSTRY_LABELS[industry].toLowerCase()} income faces slower hiring over ${simConfig.durationMonths} months.`;
    } else if (cpi >= 1.5) {
      summary = `Main pressure for households in ${country.name} is higher living costs (+${cpi.toFixed(1)} pp CPI) and tighter borrowing rates over ${simConfig.durationMonths} months.`;
    } else if (gdp <= -1.5) {
      summary = `Slower growth (${gdp.toFixed(1)}% GDP) weighs on ${INDUSTRY_LABELS[industry].toLowerCase()} hiring in ${country.name}, though inflation pressure remains contained.`;
    } else {
      summary = `Moderate, manageable ripple for ${INDUSTRY_LABELS[industry].toLowerCase()} households in ${country.name} over ${simConfig.durationMonths} months.`;
    }

    return { energy, groceries, rates, jobs, summary };
  }, [country, impact, industry, simConfig.durationMonths]);

  if (!assessment) return null;

  return (
    <div className="dock-section" id="household-impact-card">
      <div className="section-header" style={{ marginBottom: 8 }}>
        <h3 className="section-title">
          <Home size={12} color="#4c9cb2" /> Household Impact · {country.iso3}
        </h3>
        <select
          id="household-industry-select"
          className="household-mini-select"
          value={industry}
          onChange={(e) => handleChangeIndustry(e.target.value as HouseholdIndustry)}
          aria-label="Your household work sector"
        >
          {(Object.entries(INDUSTRY_LABELS) as [HouseholdIndustry, string][]).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="metric-grid-2" style={{ marginBottom: 8 }}>
        <div className="metric-cell">
          <div className="metric-cell-label">Energy &amp; Fuel</div>
          <div className="metric-cell-val" style={{ fontSize: 12, color: toneColor(assessment.energy.tone) }}>
            {assessment.energy.label}
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-cell-label">Groceries</div>
          <div className="metric-cell-val" style={{ fontSize: 12, color: toneColor(assessment.groceries.tone) }}>
            {assessment.groceries.label}
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-cell-label">Borrowing Rates</div>
          <div className="metric-cell-val" style={{ fontSize: 12, color: toneColor(assessment.rates.tone) }}>
            {assessment.rates.label}
          </div>
        </div>
        <div className="metric-cell">
          <div className="metric-cell-label">Sector Jobs</div>
          <div className="metric-cell-val" style={{ fontSize: 12, color: toneColor(assessment.jobs.tone) }}>
            {assessment.jobs.label}
          </div>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 11.5, color: '#9bb0c2', lineHeight: 1.45 }}>
        {assessment.summary}
      </p>
    </div>
  );
};
