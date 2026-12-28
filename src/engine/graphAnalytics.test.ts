import { describe, expect, it } from 'vitest';
import { WORLD_ECONOMY_DATA } from '../data/dataset';
import { EMPTY_SIMULATION } from './simulator';
import {
  buildSupplyGraph,
  chokepointNodeId,
  computeGlobalGraphAnalytics,
  countryNodeId,
  findContagionPaths,
  SPANNER_GRAPH_DDL,
  SPANNER_SAMPLE_GQL,
} from './graphAnalytics';

describe('Supply-Chain Graph Theory Engine', () => {
  it('builds a connected property graph of countries, chokepoints, and resources', () => {
    const graph = buildSupplyGraph(WORLD_ECONOMY_DATA);
    expect(graph.nodes.size).toBeGreaterThan(220);
    expect(graph.edges.length).toBeGreaterThan(150);
    expect(graph.nodes.has(countryNodeId('USA'))).toBe(true);
    expect(graph.nodes.has(chokepointNodeId('hormuz'))).toBe(true);
  });

  it('ranks major maritime chokepoints via Brandes betweenness centrality and computes min-cut exposure', () => {
    const analytics = computeGlobalGraphAnalytics(WORLD_ECONOMY_DATA, EMPTY_SIMULATION);
    expect(analytics.topChokepoints.length).toBe(WORLD_ECONOMY_DATA.chokepoints.length);
    expect(analytics.topChokepoints[0].betweennessRank).toBe(1);
    expect(analytics.topChokepoints[0].betweennessScore).toBe(100);

    const hormuz = analytics.chokepointAnalysisById.hormuz;
    expect(hormuz).toBeDefined();
    expect(hormuz.totalTransitingCorridors).toBeGreaterThan(0);
    expect(hormuz.reroutes.length).toBe(hormuz.totalTransitingCorridors);
  });

  it('identifies systemic hubs via weighted PageRank and surfaces hidden leverage economies', () => {
    const analytics = computeGlobalGraphAnalytics(WORLD_ECONOMY_DATA, EMPTY_SIMULATION);
    expect(analytics.topSystemicCountries.length).toBeGreaterThanOrEqual(10);
    const topIso3 = analytics.topSystemicCountries.map((c) => c.iso3);
    expect(topIso3).toContain('USA');
    expect(topIso3).toContain('CHN');

    expect(analytics.hiddenLeverageHubs.length).toBeGreaterThan(0);
    for (const hub of analytics.hiddenLeverageHubs) {
      expect(hub.leverageDelta ?? 0).toBeGreaterThanOrEqual(6);
    }
  });

  it('discovers multi-hop blast-radius contagion paths from Taiwan semiconductors and Hormuz', () => {
    const graph = buildSupplyGraph(WORLD_ECONOMY_DATA, EMPTY_SIMULATION);
    const twnPaths = findContagionPaths(graph, countryNodeId('TWN'), 3, 5);
    expect(twnPaths.length).toBeGreaterThan(0);
    expect(twnPaths[0].hops.length).toBeGreaterThanOrEqual(2);

    const hormuzPaths = findContagionPaths(graph, chokepointNodeId('hormuz'), 3, 5);
    expect(hormuzPaths.length).toBeGreaterThan(0);
  });

  it('exports valid Spanner Graph DDL and ISO GQL reference definitions', () => {
    expect(SPANNER_GRAPH_DDL).toContain('CREATE PROPERTY GRAPH MeridianSupplyGraph');
    expect(SPANNER_SAMPLE_GQL).toContain('GRAPH MeridianSupplyGraph');
  });
});
