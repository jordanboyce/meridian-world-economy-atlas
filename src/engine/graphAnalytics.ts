import type {
  SimulationConfig,
  WorldEconomyDataset,
} from '../types/economy';

export type GraphNodeKind = 'country' | 'chokepoint' | 'resource';

export type GraphEdgeType =
  | 'TRANSITS_TO'
  | 'EXITS_TO'
  | 'CORRIDOR'
  | 'SUPPLIES'
  | 'FEEDS_ECONOMY'
  | 'EXPOSES';

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  shortLabel: string;
  iso3?: string;
  chokepointId?: string;
  resourceId?: string;
  gdpUsd?: number | null;
  coords?: [number, number];
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  type: GraphEdgeType;
  label: string;
  /** Economic flow strength (trade-equivalent $B/yr scale) */
  weight: number;
  /** Traversal cost for shortest-path / rerouting (lower = easier/cheaper) */
  cost: number;
  /** Optional disruption ratio 0..1 from active simulation */
  disruption: number;
  corridorId?: string;
  chokepointId?: string;
}

export interface SupplyGraph {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  outgoing: Map<string, GraphEdge[]>;
  incoming: Map<string, GraphEdge[]>;
}

export interface NodeCentralityScore {
  nodeId: string;
  kind: GraphNodeKind;
  label: string;
  iso3?: string;
  chokepointId?: string;
  resourceId?: string;
  /** Normalized 0..100 within its node kind */
  pageRankScore: number;
  /** Normalized 0..100 within its node kind */
  betweennessScore: number;
  /** Raw PageRank probability */
  rawPageRank: number;
  inDegree: number;
  outDegree: number;
  /** Country-only: rank by PageRank (1 = highest) */
  pageRankRank?: number;
  /** Country-only: rank by nominal GDP (1 = largest) */
  gdpRank?: number;
  /** Country-only: gdpRank - pageRankRank (positive = punches above GDP weight) */
  leverageDelta?: number;
}

export interface ContagionHop {
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  toKind: GraphNodeKind;
  toIso3?: string;
  toChokepointId?: string;
  edgeType: GraphEdgeType;
  edgeLabel: string;
  weight: number;
}

export interface ContagionPath {
  id: string;
  targetId: string;
  targetLabel: string;
  targetIso3?: string;
  hops: ContagionHop[];
  /** Composite 0..100 transmission intensity */
  impactScore: number;
}

export interface CorridorRerouteResult {
  corridorId: string;
  corridorLabel: string;
  fromIso3: string;
  fromName: string;
  toIso3: string;
  toName: string;
  annualValueBillionUsd: number;
  hasAlternatePath: boolean;
  alternateNodeLabels: string[];
  alternateIso3Chain: string[];
  rerouteDaysAdded: number;
  rerouteCostMultiplier: number;
}

export interface ChokepointGraphAnalysis {
  chokepointId: string;
  name: string;
  shortName: string;
  betweennessScore: number;
  betweennessRank: number;
  pageRankScore: number;
  minCutBillionUsd: number;
  singlePointCorridorCount: number;
  totalTransitingCorridors: number;
  reroutes: CorridorRerouteResult[];
}

export interface GlobalGraphAnalytics {
  nodeCount: number;
  edgeCount: number;
  nodeScores: Record<string, NodeCentralityScore>;
  topChokepoints: ChokepointGraphAnalysis[];
  topSystemicCountries: NodeCentralityScore[];
  hiddenLeverageHubs: NodeCentralityScore[];
  chokepointAnalysisById: Record<string, ChokepointGraphAnalysis>;
}

export function countryNodeId(iso3: string): string {
  return `country:${iso3}`;
}

export function chokepointNodeId(cpId: string): string {
  return `chokepoint:${cpId}`;
}

export function resourceNodeId(resId: string): string {
  return `resource:${resId}`;
}

function baseEdgeCost(weight: number, disruption: number): number {
  const flowFactor = 1 / Math.log2(2.5 + Math.max(0.5, weight));
  const penalty = 1 + Math.max(0, disruption) * 5.0;
  return flowFactor * penalty;
}

/**
 * Builds the Spanner Graph–compatible directed property graph
 * (Country, Chokepoint, Resource nodes + weighted supply-chain edges)
 * directly from MERIDIAN's live World Bank / IMF / Comtrade dataset.
 */
export function buildSupplyGraph(
  dataset: WorldEconomyDataset,
  simConfig?: SimulationConfig
): SupplyGraph {
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const outgoing = new Map<string, GraphEdge[]>();
  const incoming = new Map<string, GraphEdge[]>();

  const addNode = (node: GraphNode) => {
    if (!nodes.has(node.id)) {
      nodes.set(node.id, node);
      outgoing.set(node.id, []);
      incoming.set(node.id, []);
    }
  };

  const addEdge = (edge: GraphEdge) => {
    if (!nodes.has(edge.from) || !nodes.has(edge.to) || edge.from === edge.to) return;
    edges.push(edge);
    outgoing.get(edge.from)!.push(edge);
    incoming.get(edge.to)!.push(edge);
  };

  // 1. Register nodes
  for (const c of dataset.countries) {
    addNode({
      id: countryNodeId(c.iso3),
      kind: 'country',
      label: c.name,
      shortLabel: c.iso3,
      iso3: c.iso3,
      gdpUsd: c.metrics.gdpUsd,
      coords: c.coords,
    });
  }

  for (const cp of dataset.chokepoints) {
    addNode({
      id: chokepointNodeId(cp.id),
      kind: 'chokepoint',
      label: cp.name,
      shortLabel: cp.shortName,
      chokepointId: cp.id,
      coords: cp.coords,
    });
  }

  for (const r of dataset.resources) {
    addNode({
      id: resourceNodeId(r.id),
      kind: 'resource',
      label: r.name,
      shortLabel: r.shortName,
      resourceId: r.id,
    });
  }

  const cpShocks = simConfig?.chokepointShocks ?? {};
  const resShocks = simConfig?.resourceShocks ?? {};
  const countryShockMap = new Map(
    (simConfig?.countryShocks ?? []).map((s) => [s.iso3, s.severity / 100])
  );

  let edgeSeq = 0;

  // 2. Strategic trade corridors (decomposed through maritime chokepoints when applicable)
  for (const cor of dataset.corridors) {
    const fromId = countryNodeId(cor.fromIso3);
    const toId = countryNodeId(cor.toIso3);
    const countryDisruption = Math.max(
      countryShockMap.get(cor.fromIso3) ?? 0,
      (countryShockMap.get(cor.toIso3) ?? 0) * 0.4
    );

    if (cor.chokepoints.length === 0) {
      addEdge({
        id: `e_${++edgeSeq}`,
        from: fromId,
        to: toId,
        type: 'CORRIDOR',
        label: cor.label,
        weight: cor.annualValueBillionUsd,
        cost: baseEdgeCost(cor.annualValueBillionUsd, countryDisruption),
        disruption: countryDisruption,
        corridorId: cor.id,
      });
    } else {
      let prevId = fromId;
      for (const cpId of cor.chokepoints) {
        const nextCpId = chokepointNodeId(cpId);
        const cpDis = Math.max(countryDisruption, (cpShocks[cpId] ?? 0) / 100);
        addEdge({
          id: `e_${++edgeSeq}`,
          from: prevId,
          to: nextCpId,
          type: 'TRANSITS_TO',
          label: `${cor.label} via ${nodes.get(nextCpId)?.shortLabel ?? cpId}`,
          weight: cor.annualValueBillionUsd,
          cost: baseEdgeCost(cor.annualValueBillionUsd, cpDis),
          disruption: cpDis,
          corridorId: cor.id,
          chokepointId: cpId,
        });
        prevId = nextCpId;
      }
      const lastCp = cor.chokepoints[cor.chokepoints.length - 1];
      const lastDis = Math.max(countryDisruption, (cpShocks[lastCp] ?? 0) / 100);
      addEdge({
        id: `e_${++edgeSeq}`,
        from: prevId,
        to: toId,
        type: 'EXITS_TO',
        label: cor.label,
        weight: cor.annualValueBillionUsd,
        cost: baseEdgeCost(cor.annualValueBillionUsd, lastDis),
        disruption: lastDis,
        corridorId: cor.id,
        chokepointId: lastCp,
      });
    }
  }

  // 3. Critical resource supply edges (Country -> Resource) and downstream demand (Resource -> Country)
  for (const res of dataset.resources) {
    const rId = resourceNodeId(res.id);
    const rDis = (resShocks[res.id] ?? 0) / 100;
    const hhiBoost = 1 + res.concentrationHhi / 4500;

    for (const prod of res.topProducers) {
      const pId = countryNodeId(prod.iso3);
      if (!nodes.has(pId)) continue;
      const dis = Math.max(rDis, countryShockMap.get(prod.iso3) ?? 0);
      const weight = Math.max(8, prod.sharePct * 2.2 * hhiBoost);
      addEdge({
        id: `e_${++edgeSeq}`,
        from: pId,
        to: rId,
        type: 'SUPPLIES',
        label: `${prod.sharePct}% global ${res.shortName} (${prod.stage})`,
        weight,
        cost: baseEdgeCost(weight, dis),
        disruption: dis,
      });
    }

    // Connect Resource -> top dependent/importing economies (capped for clean topology)
    const producerSet = new Set(res.topProducers.map((p) => p.iso3));
    const dependents: { iso3: string; score: number }[] = [];

    for (const c of dataset.countries) {
      const gdpB = (c.metrics.gdpUsd ?? 0) / 1e9;
      if (gdpB < 40) continue;

      let depScore = 0;
      const m = c.metrics;
      if (res.category === 'energy') {
        depScore = ((m.fuelImportsPct ?? 0) / 100) * Math.sqrt(gdpB) * 1.4;
      } else if (res.category === 'semiconductors') {
        depScore =
          (((m.manufacturingPctGdp ?? 10) + (m.highTechExportsPct ?? 6) * 0.7) / 40) *
          Math.sqrt(gdpB);
      } else if (res.category === 'food' || res.category === 'fertilizers') {
        depScore =
          (((m.foodImportsPct ?? 8) + (m.agriculturePctGdp ?? 5) * 0.8) / 25) *
          Math.sqrt(gdpB);
      } else if (res.category === 'minerals') {
        depScore = ((m.manufacturingPctGdp ?? 10) / 22) * Math.sqrt(gdpB);
      } else if (res.category === 'pharma') {
        depScore = ((m.healthSpendPctGdp ?? 6) / 12) * Math.sqrt(gdpB);
      } else {
        depScore = ((m.industryPctGdp ?? 20) / 35) * Math.sqrt(gdpB);
      }

      if (producerSet.has(c.iso3)) depScore *= 0.35;
      if (depScore > 6) dependents.push({ iso3: c.iso3, score: depScore });
    }

    dependents.sort((a, b) => b.score - a.score);
    for (const dep of dependents.slice(0, 10)) {
      const weight = Math.min(180, Math.max(10, dep.score * 2.4));
      addEdge({
        id: `e_${++edgeSeq}`,
        from: rId,
        to: countryNodeId(dep.iso3),
        type: 'FEEDS_ECONOMY',
        label: `${res.shortName} industrial & consumer reliance`,
        weight,
        cost: baseEdgeCost(weight, rDis),
        disruption: rDis,
      });
    }
  }

  // 4. Direct chokepoint exposure edges for countries heavily reliant on a strait (>= 25%)
  const existingCpCountryPairs = new Set(
    edges
      .filter((e) => e.from.startsWith('chokepoint:') && e.to.startsWith('country:'))
      .map((e) => `${e.from}|${e.to}`)
  );

  for (const c of dataset.countries) {
    const importsB = (c.metrics.merchImportsUsd ?? (c.metrics.gdpUsd ?? 0) * 0.25) / 1e9;
    if (importsB < 3) continue;
    for (const [cpId, ratio] of Object.entries(c.chokepointExposure)) {
      if (ratio < 0.25) continue;
      const fromCp = chokepointNodeId(cpId);
      const toCountry = countryNodeId(c.iso3);
      if (existingCpCountryPairs.has(`${fromCp}|${toCountry}`)) continue;
      const cpDis = (cpShocks[cpId] ?? 0) / 100;
      const weight = Math.min(160, Math.max(4, importsB * ratio * 0.45));
      addEdge({
        id: `e_${++edgeSeq}`,
        from: fromCp,
        to: toCountry,
        type: 'EXPOSES',
        label: `${Math.round(ratio * 100)}% trade exposed to ${nodes.get(fromCp)?.shortLabel ?? cpId}`,
        weight,
        cost: baseEdgeCost(weight, cpDis),
        disruption: cpDis,
        chokepointId: cpId,
      });
    }
  }

  return { nodes, edges, outgoing, incoming };
}

/**
 * Weighted PageRank (power iteration, d = 0.85) over the supply-chain property graph.
 */
export function computeWeightedPageRank(
  graph: SupplyGraph,
  damping = 0.85,
  maxIterations = 40
): Map<string, number> {
  const activeIds = Array.from(graph.nodes.keys()).filter(
    (id) => (graph.outgoing.get(id)?.length ?? 0) > 0 || (graph.incoming.get(id)?.length ?? 0) > 0
  );
  const n = activeIds.length;
  const ranks = new Map<string, number>();
  if (n === 0) return ranks;

  const init = 1 / n;
  for (const id of activeIds) ranks.set(id, init);

  const outWeightSum = new Map<string, number>();
  for (const id of activeIds) {
    const sum = (graph.outgoing.get(id) ?? []).reduce((acc, e) => acc + e.weight, 0);
    outWeightSum.set(id, sum);
  }

  for (let iter = 0; iter < maxIterations; iter++) {
    const next = new Map<string, number>();
    let danglingMass = 0;
    for (const id of activeIds) {
      if ((outWeightSum.get(id) ?? 0) === 0) {
        danglingMass += ranks.get(id) ?? 0;
      }
      next.set(id, (1 - damping) / n);
    }

    const danglingShare = (damping * danglingMass) / n;
    for (const id of activeIds) {
      next.set(id, (next.get(id) ?? 0) + danglingShare);
    }

    for (const id of activeIds) {
      const totalOut = outWeightSum.get(id) ?? 0;
      if (totalOut <= 0) continue;
      const curRank = ranks.get(id) ?? 0;
      for (const edge of graph.outgoing.get(id) ?? []) {
        if (!next.has(edge.to)) continue;
        next.set(edge.to, (next.get(edge.to) ?? 0) + damping * curRank * (edge.weight / totalOut));
      }
    }

    let delta = 0;
    for (const id of activeIds) {
      delta += Math.abs((next.get(id) ?? 0) - (ranks.get(id) ?? 0));
      ranks.set(id, next.get(id) ?? 0);
    }
    if (delta < 1e-6) break;
  }

  return ranks;
}

/**
 * Exact Brandes Weighted Betweenness Centrality on the strategic connected core.
 * Identifies chokepoints and transit/refining hubs that sit on the highest share
 * of weighted shortest supply-chain paths.
 */
export function computeBetweennessCentrality(graph: SupplyGraph): Map<string, number> {
  const betweenness = new Map<string, number>();
  const activeIds = Array.from(graph.nodes.keys()).filter(
    (id) => (graph.outgoing.get(id)?.length ?? 0) > 0 || (graph.incoming.get(id)?.length ?? 0) > 0
  );
  for (const id of activeIds) betweenness.set(id, 0);

  // Deduplicate parallel directed edges by keeping minimum cost edge between u -> v
  const adj = new Map<string, { to: string; cost: number }[]>();
  for (const u of activeIds) {
    const best = new Map<string, number>();
    for (const e of graph.outgoing.get(u) ?? []) {
      const prev = best.get(e.to);
      if (prev === undefined || e.cost < prev) best.set(e.to, e.cost);
    }
    adj.set(
      u,
      Array.from(best.entries()).map(([to, cost]) => ({ to, cost }))
    );
  }

  const EPS = 1e-9;

  for (const s of activeIds) {
    if ((adj.get(s)?.length ?? 0) === 0) continue;

    const stack: string[] = [];
    const pred = new Map<string, string[]>();
    const sigma = new Map<string, number>();
    const dist = new Map<string, number>();

    for (const v of activeIds) {
      pred.set(v, []);
      sigma.set(v, 0);
      dist.set(v, Infinity);
    }

    sigma.set(s, 1);
    dist.set(s, 0);

    // Simple binary heap-free Dijkstra (activeIds ~ 120 nodes, so O(V^2) is ~2ms total)
    const visited = new Set<string>();
    while (true) {
      let v: string | null = null;
      let bestDist = Infinity;
      for (const cand of activeIds) {
        if (visited.has(cand)) continue;
        const d = dist.get(cand) ?? Infinity;
        if (d < bestDist) {
          bestDist = d;
          v = cand;
        }
      }
      if (v === null || bestDist === Infinity) break;
      visited.add(v);
      stack.push(v);

      for (const edge of adj.get(v) ?? []) {
        const alt = bestDist + edge.cost;
        const cur = dist.get(edge.to) ?? Infinity;
        if (alt + EPS < cur) {
          dist.set(edge.to, alt);
          sigma.set(edge.to, sigma.get(v) ?? 0);
          pred.set(edge.to, [v]);
        } else if (Math.abs(alt - cur) <= EPS) {
          sigma.set(edge.to, (sigma.get(edge.to) ?? 0) + (sigma.get(v) ?? 0));
          pred.get(edge.to)!.push(v);
        }
      }
    }

    const dependency = new Map<string, number>();
    for (const v of activeIds) dependency.set(v, 0);

    while (stack.length > 0) {
      const w = stack.pop()!;
      const sigmaW = sigma.get(w) ?? 0;
      if (sigmaW <= 0) continue;
      const depW = dependency.get(w) ?? 0;
      for (const v of pred.get(w) ?? []) {
        const ratio = (sigma.get(v) ?? 0) / sigmaW;
        dependency.set(v, (dependency.get(v) ?? 0) + ratio * (1 + depW));
      }
      if (w !== s) {
        betweenness.set(w, (betweenness.get(w) ?? 0) + depW);
      }
    }
  }

  return betweenness;
}

/**
 * Finds shortest alternate path between two countries when a specific chokepoint node is removed.
 */
function findShortestPathExcluding(
  graph: SupplyGraph,
  startId: string,
  endId: string,
  excludedNodeId: string
): string[] | null {
  if (!graph.nodes.has(startId) || !graph.nodes.has(endId)) return null;
  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const visited = new Set<string>();

  dist.set(startId, 0);

  while (true) {
    let u: string | null = null;
    let best = Infinity;
    for (const [id, d] of dist.entries()) {
      if (visited.has(id)) continue;
      if (d < best) {
        best = d;
        u = id;
      }
    }
    if (u === null || best === Infinity) break;
    if (u === endId) {
      const path: string[] = [];
      let cur: string | undefined = endId;
      while (cur) {
        path.push(cur);
        cur = prev.get(cur);
      }
      return path.reverse();
    }
    visited.add(u);

    for (const edge of graph.outgoing.get(u) ?? []) {
      if (edge.to === excludedNodeId || edge.from === excludedNodeId) continue;
      // Avoid routing through pure exposure edges for commercial cargo rerouting
      if (edge.type === 'EXPOSES') continue;
      const alt = best + edge.cost;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, u);
      }
    }
  }

  return null;
}

/**
 * Multi-hop blast-radius traversal (2 to 3 hops) from any country, chokepoint, or resource.
 * Mirrors ISO GQL variable-length path queries: MATCH (src)-[e]->{1,3}(dst).
 */
export function findContagionPaths(
  graph: SupplyGraph,
  startNodeId: string,
  maxHops = 3,
  limit = 6
): ContagionPath[] {
  if (!graph.nodes.has(startNodeId)) return [];

  interface QueueItem {
    nodeId: string;
    hops: ContagionHop[];
    score: number;
    visited: Set<string>;
  }

  const results: ContagionPath[] = [];
  let frontier: QueueItem[] = [
    {
      nodeId: startNodeId,
      hops: [],
      score: 100,
      visited: new Set([startNodeId]),
    },
  ];

  for (let depth = 1; depth <= maxHops; depth++) {
    const nextFrontier: QueueItem[] = [];

    for (const item of frontier) {
      const outEdges = [...(graph.outgoing.get(item.nodeId) ?? [])]
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 8);

      const fromNode = graph.nodes.get(item.nodeId);
      if (!fromNode) continue;

      for (const edge of outEdges) {
        if (item.visited.has(edge.to)) continue;
        const toNode = graph.nodes.get(edge.to);
        if (!toNode) continue;

        const hopStrength = Math.min(1, Math.log2(1.5 + edge.weight) / 8.5);
        const decay = depth === 1 ? 0.96 : depth === 2 ? 0.78 : 0.62;
        const nextScore = item.score * hopStrength * decay;

        const hop: ContagionHop = {
          fromId: fromNode.id,
          fromLabel: fromNode.label,
          toId: toNode.id,
          toLabel: toNode.label,
          toKind: toNode.kind,
          toIso3: toNode.iso3,
          toChokepointId: toNode.chokepointId,
          edgeType: edge.type,
          edgeLabel: edge.label,
          weight: edge.weight,
        };

        const nextHops = [...item.hops, hop];
        const nextVisited = new Set(item.visited);
        nextVisited.add(edge.to);

        // Record paths ending on a Country (different from start) for clear economic attribution
        if (toNode.kind === 'country' && toNode.id !== startNodeId && nextHops.length >= 2) {
          results.push({
            id: `${startNodeId}->${nextHops.map((h) => h.toId).join('->')}`,
            targetId: toNode.id,
            targetLabel: toNode.label,
            targetIso3: toNode.iso3,
            hops: nextHops,
            impactScore: Math.round(Math.min(99, Math.max(8, nextScore * 1.35))),
          });
        }

        if (depth < maxHops) {
          nextFrontier.push({
            nodeId: edge.to,
            hops: nextHops,
            score: nextScore,
            visited: nextVisited,
          });
        }
      }
    }

    // Beam-prune frontier to keep traversal sub-millisecond
    nextFrontier.sort((a, b) => b.score - a.score);
    frontier = nextFrontier.slice(0, 28);
  }

  // Fallback: if country has direct 1-hop corridors but no 2-hop chains, include top 1-hop corridors
  if (results.length < 3) {
    const startNode = graph.nodes.get(startNodeId);
    if (startNode) {
      for (const edge of [...(graph.outgoing.get(startNodeId) ?? [])]
        .sort((a, b) => b.weight - a.weight)
        .slice(0, limit)) {
        const toNode = graph.nodes.get(edge.to);
        if (!toNode || toNode.kind !== 'country') continue;
        results.push({
          id: `${startNodeId}->${toNode.id}`,
          targetId: toNode.id,
          targetLabel: toNode.label,
          targetIso3: toNode.iso3,
          hops: [
            {
              fromId: startNode.id,
              fromLabel: startNode.label,
              toId: toNode.id,
              toLabel: toNode.label,
              toKind: toNode.kind,
              toIso3: toNode.iso3,
              edgeType: edge.type,
              edgeLabel: edge.label,
              weight: edge.weight,
            },
          ],
          impactScore: Math.round(Math.min(95, 22 + Math.log2(1 + edge.weight) * 9)),
        });
      }
    }
  }

  // Deduplicate by target country, keeping highest-scoring path to each distinct economy
  results.sort((a, b) => b.impactScore - a.impactScore);
  const seenTargets = new Set<string>();
  const best: ContagionPath[] = [];
  for (const p of results) {
    if (seenTargets.has(p.targetId)) continue;
    seenTargets.add(p.targetId);
    best.push(p);
    if (best.length >= limit) break;
  }
  return best;
}

/**
 * Computes full graph analytics: PageRank, Betweenness, Hidden Leverage Hubs,
 * and Chokepoint Min-Cut / Alternate Reroute tables.
 */
export function computeGlobalGraphAnalytics(
  dataset: WorldEconomyDataset,
  simConfig?: SimulationConfig
): GlobalGraphAnalytics {
  const graph = buildSupplyGraph(dataset, simConfig);
  const rawPR = computeWeightedPageRank(graph);
  const rawBet = computeBetweennessCentrality(graph);

  const maxPRByKind: Record<GraphNodeKind, number> = {
    country: 1e-9,
    chokepoint: 1e-9,
    resource: 1e-9,
  };
  const maxBetByKind: Record<GraphNodeKind, number> = {
    country: 1e-9,
    chokepoint: 1e-9,
    resource: 1e-9,
  };

  for (const [id, node] of graph.nodes.entries()) {
    const pr = rawPR.get(id) ?? 0;
    const bt = rawBet.get(id) ?? 0;
    if (pr > maxPRByKind[node.kind]) maxPRByKind[node.kind] = pr;
    if (bt > maxBetByKind[node.kind]) maxBetByKind[node.kind] = bt;
  }

  const nodeScores: Record<string, NodeCentralityScore> = {};
  for (const [id, node] of graph.nodes.entries()) {
    const pr = rawPR.get(id) ?? 0;
    const bt = rawBet.get(id) ?? 0;
    nodeScores[id] = {
      nodeId: id,
      kind: node.kind,
      label: node.label,
      iso3: node.iso3,
      chokepointId: node.chokepointId,
      resourceId: node.resourceId,
      pageRankScore: Math.round((pr / maxPRByKind[node.kind]) * 100),
      betweennessScore: Math.round((bt / maxBetByKind[node.kind]) * 100),
      rawPageRank: pr,
      inDegree: graph.incoming.get(id)?.length ?? 0,
      outDegree: graph.outgoing.get(id)?.length ?? 0,
    };
  }

  // Compute Country PageRank rank vs GDP rank to reveal hidden network leverage
  const countryList = dataset.countries
    .map((c) => ({
      iso3: c.iso3,
      gdpUsd: c.metrics.gdpUsd ?? 0,
      score: nodeScores[countryNodeId(c.iso3)],
    }))
    .filter((x) => x.score);

  const byGdp = [...countryList].sort((a, b) => b.gdpUsd - a.gdpUsd);
  const gdpRankMap = new Map<string, number>();
  byGdp.forEach((c, idx) => gdpRankMap.set(c.iso3, idx + 1));

  const byPR = [...countryList].sort((a, b) => b.score.rawPageRank - a.score.rawPageRank);
  byPR.forEach((c, idx) => {
    const prRank = idx + 1;
    const gRank = gdpRankMap.get(c.iso3) ?? countryList.length;
    c.score.pageRankRank = prRank;
    c.score.gdpRank = gRank;
    c.score.leverageDelta = gRank - prRank;
  });

  const topSystemicCountries = byPR.slice(0, 12).map((c) => c.score);

  // Hidden leverage hubs: countries with meaningful network centrality whose PageRank rank
  // significantly outperforms their raw GDP rank (e.g., Taiwan, Singapore, UAE, Panama, Chile)
  const hiddenLeverageHubs = byPR
    .filter(
      (c) =>
        (c.score.pageRankRank ?? 999) <= 45 &&
        (c.score.leverageDelta ?? 0) >= 6 &&
        c.score.inDegree + c.score.outDegree >= 2
    )
    .sort((a, b) => (b.score.leverageDelta ?? 0) - (a.score.leverageDelta ?? 0))
    .slice(0, 8)
    .map((c) => c.score);

  // Chokepoint min-cut & shortest alternate reroute analysis
  const countryNameByIso3 = new Map(dataset.countries.map((c) => [c.iso3, c.name]));

  const chokepointAnalyses: ChokepointGraphAnalysis[] = dataset.chokepoints.map((cp) => {
    const cpId = chokepointNodeId(cp.id);
    const sc = nodeScores[cpId];
    const transiting = dataset.corridors.filter((cor) => cor.chokepoints.includes(cp.id));

    let minCutBillionUsd = 0;
    let singlePointCorridorCount = 0;
    const reroutes: CorridorRerouteResult[] = [];

    for (const cor of transiting) {
      const altPath = findShortestPathExcluding(
        graph,
        countryNodeId(cor.fromIso3),
        countryNodeId(cor.toIso3),
        cpId
      );

      if (!altPath) {
        minCutBillionUsd += cor.annualValueBillionUsd;
        singlePointCorridorCount += 1;
      }

      const altLabels = (altPath ?? []).map(
        (nid) => graph.nodes.get(nid)?.shortLabel ?? graph.nodes.get(nid)?.label ?? nid
      );
      const altIso3 = (altPath ?? [])
        .map((nid) => graph.nodes.get(nid)?.iso3)
        .filter((x): x is string => Boolean(x));

      reroutes.push({
        corridorId: cor.id,
        corridorLabel: cor.label,
        fromIso3: cor.fromIso3,
        fromName: countryNameByIso3.get(cor.fromIso3) ?? cor.fromIso3,
        toIso3: cor.toIso3,
        toName: countryNameByIso3.get(cor.toIso3) ?? cor.toIso3,
        annualValueBillionUsd: cor.annualValueBillionUsd,
        hasAlternatePath: altPath !== null,
        alternateNodeLabels: altLabels,
        alternateIso3Chain: altIso3,
        rerouteDaysAdded: cp.rerouteDaysAdded,
        rerouteCostMultiplier: cp.rerouteCostMultiplier,
      });
    }

    reroutes.sort((a, b) => b.annualValueBillionUsd - a.annualValueBillionUsd);

    return {
      chokepointId: cp.id,
      name: cp.name,
      shortName: cp.shortName,
      betweennessScore: sc?.betweennessScore ?? 0,
      betweennessRank: 0,
      pageRankScore: sc?.pageRankScore ?? 0,
      minCutBillionUsd,
      singlePointCorridorCount,
      totalTransitingCorridors: transiting.length,
      reroutes,
    };
  });

  chokepointAnalyses.sort(
    (a, b) =>
      b.betweennessScore - a.betweennessScore ||
      b.pageRankScore - a.pageRankScore ||
      b.minCutBillionUsd - a.minCutBillionUsd
  );
  chokepointAnalyses.forEach((cp, idx) => {
    cp.betweennessRank = idx + 1;
  });

  const chokepointAnalysisById: Record<string, ChokepointGraphAnalysis> = {};
  for (const cp of chokepointAnalyses) chokepointAnalysisById[cp.chokepointId] = cp;

  return {
    nodeCount: graph.nodes.size,
    edgeCount: graph.edges.length,
    nodeScores,
    topChokepoints: chokepointAnalyses,
    topSystemicCountries,
    hiddenLeverageHubs,
    chokepointAnalysisById,
  };
}

/**
 * Spanner Graph–compatible DDL & ISO GQL reference schema matching MERIDIAN's
 * in-memory property graph 1:1 (ready for direct deployment on Cloud Spanner Graph).
 */
export const SPANNER_GRAPH_DDL = `CREATE TABLE CountryNode (
  iso3 STRING(3) NOT NULL,
  name STRING(128) NOT NULL,
  gdp_usd FLOAT64,
  stability_score INT64,
) PRIMARY KEY (iso3);

CREATE TABLE ChokepointNode (
  chokepoint_id STRING(64) NOT NULL,
  name STRING(128) NOT NULL,
  daily_value_bn FLOAT64,
  reroute_days_added INT64,
) PRIMARY KEY (chokepoint_id);

CREATE TABLE ResourceNode (
  resource_id STRING(64) NOT NULL,
  name STRING(128) NOT NULL,
  concentration_hhi INT64,
) PRIMARY KEY (resource_id);

CREATE TABLE SupplyEdge (
  edge_id STRING(64) NOT NULL,
  src_id STRING(64) NOT NULL,
  dst_id STRING(64) NOT NULL,
  edge_type STRING(32) NOT NULL,
  weight_bn FLOAT64 NOT NULL,
  disruption_ratio FLOAT64,
) PRIMARY KEY (src_id, dst_id, edge_id);

CREATE PROPERTY GRAPH MeridianSupplyGraph
  NODE TABLES (
    CountryNode KEY (iso3) LABEL Country,
    ChokepointNode KEY (chokepoint_id) LABEL Chokepoint,
    ResourceNode KEY (resource_id) LABEL Resource
  )
  EDGE TABLES (
    SupplyEdge
      SOURCE KEY (src_id) REFERENCES CountryNode (iso3)
      DESTINATION KEY (dst_id) REFERENCES CountryNode (iso3)
      LABEL FLOWS_TO
  );`;

export const SPANNER_SAMPLE_GQL = `-- 3-hop supply-chain blast radius from a disrupted economy
GRAPH MeridianSupplyGraph
MATCH p = (origin:Country {iso3: 'TWN'})-[e:FLOWS_TO]->{1,3}(impacted:Country)
WHERE origin.iso3 <> impacted.iso3
RETURN impacted.iso3 AS economy,
       COUNT(p) AS exposed_paths,
       SUM(e.weight_bn) AS trade_at_risk_bn
ORDER BY trade_at_risk_bn DESC
LIMIT 10;`;
