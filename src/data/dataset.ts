import rawDataset from './generated/world-economy.json';
import type { CountryProfile, WorldEconomyDataset } from '../types/economy';

export const WORLD_ECONOMY_DATA = rawDataset as unknown as WorldEconomyDataset;

export const COUNTRY_BY_ISO3 = new Map<string, CountryProfile>(
  WORLD_ECONOMY_DATA.countries.map((c) => [c.iso3, c])
);

export const COUNTRY_BY_NUMERIC_ID = new Map<string, CountryProfile>(
  WORLD_ECONOMY_DATA.countries
    .filter((c) => c.numericId)
    .map((c) => [c.numericId.padStart(3, '0'), c])
);

export const TOTAL_WORLD_GDP_USD = WORLD_ECONOMY_DATA.countries.reduce(
  (sum, c) => sum + (c.metrics.gdpUsd ?? 0),
  0
);

export const WEIGHTED_WORLD_STABILITY = Math.round(
  WORLD_ECONOMY_DATA.countries.reduce(
    (sum, c) => sum + c.stabilityScore * (c.metrics.gdpUsd ?? 0),
    0
  ) / Math.max(1, TOTAL_WORLD_GDP_USD)
);
