import type { AdjacencyList, BypassSuggestion, NetworkAnalysis, Pipeline, WaterGraph, WaterNode } from './types';

const weightOf = (edge: Pipeline) => edge.status === 'active' ? 1 : edge.status === 'leaking' ? 10 : Number.POSITIVE_INFINITY;

type RouteResult = { paths: Map<string, string[]>; parents: Map<string, string | null>; distances: Map<string, number>; order: string[]; bfs: string[] };

/** Exposes the live, weighted, undirected graph as an adjacency list. Closed pipes remain visible with infinite weight. */
export function buildAdjacencyList(graph: WaterGraph): AdjacencyList {
  const adjacency: AdjacencyList = new Map(graph.nodes.map((node) => [node.id, []]));
  for (const edge of graph.edges) {
    const weight = weightOf(edge);
    adjacency.get(edge.source)?.push({ neighborId: edge.target, edge, weight });
    adjacency.get(edge.target)?.push({ neighborId: edge.source, edge, weight });
  }
  adjacency.forEach((links) => links.sort((a, b) => a.neighborId.localeCompare(b.neighborId) || a.edge.id.localeCompare(b.edge.id)));
  return adjacency;
}

/** Deterministic multi-source Dijkstra plus BFS over the undirected adjacency list. */
function routeGraph(nodes: WaterNode[], edges: Pipeline[]): RouteResult {
  const reservoirs = nodes.filter((node) => node.type === 'reservoir').sort((a, b) => a.id.localeCompare(b.id));
  const adjacency = buildAdjacencyList({ nodes, edges });
  const distances = new Map<string, number>();
  const parents = new Map<string, string | null>();
  const paths = new Map<string, string[]>();
  const queue: string[] = [];
  reservoirs.forEach((source) => { distances.set(source.id, 0); parents.set(source.id, null); paths.set(source.id, [source.id]); queue.push(source.id); });
  const unseen = new Set(nodes.map((node) => node.id));
  const order: string[] = [];
  while (unseen.size) {
    let current: string | undefined;
    let best = Number.POSITIVE_INFINITY;
    for (const id of unseen) {
      const distance = distances.get(id) ?? Number.POSITIVE_INFINITY;
      if (distance < best) { current = id; best = distance; }
    }
    if (!current || !Number.isFinite(best)) break;
    unseen.delete(current);
    order.push(current);
    for (const { edge, neighborId: next, weight } of adjacency.get(current) ?? []) {
      if (!unseen.has(next) || !Number.isFinite(weight)) continue;
      const candidate = best + weight;
      if (candidate < (distances.get(next) ?? Number.POSITIVE_INFINITY)) {
        distances.set(next, candidate);
        parents.set(next, current);
        paths.set(next, [...(paths.get(current) ?? []), next]);
      }
    }
  }
  const bfs: string[] = [];
  const bfsSeen = new Set<string>(queue);
  while (queue.length) {
    const current = queue.shift()!;
    bfs.push(current);
    for (const { neighborId: next, weight } of adjacency.get(current) ?? []) if (Number.isFinite(weight) && !bfsSeen.has(next)) { bfsSeen.add(next); queue.push(next); }
  }
  return { paths, parents, distances, order, bfs };
}

function allActive(graph: WaterGraph): Pipeline[] {
  return graph.edges.map((edge) => ({ ...edge, status: 'active', leakRate: 0, overloaded: false, isRerouted: false, currentLoad: 0 }));
}

function reachableIds(nodes: WaterNode[], edges: Pipeline[]): Set<string> {
  return new Set(routeGraph(nodes, edges).paths.keys());
}

function vulnerabilityAudit(graph: WaterGraph, supplied: Set<string>) {
  const neighborhoods = graph.nodes.filter((node) => node.type === 'neighbourhood' && supplied.has(node.id));
  const bridgeRisks = graph.edges.filter((edge) => edge.status === 'active').flatMap((edge) => {
    const after = reachableIds(graph.nodes, graph.edges.filter((candidate) => candidate.id !== edge.id));
    const affected = neighborhoods.filter((node) => !after.has(node.id));
    return affected.length ? [{ edgeId: edge.id, affectedNodes: affected.map((node) => node.id), affectedPopulation: affected.reduce((sum, node) => sum + (node.population ?? 0), 0) }] : [];
  }).sort((a, b) => b.affectedPopulation - a.affectedPopulation || a.edgeId.localeCompare(b.edgeId));
  const totalPopulation = neighborhoods.reduce((sum, node) => sum + (node.population ?? 0), 0) || 1;
  const worstCasePopulation = bridgeRisks[0]?.affectedPopulation ?? 0;
  const resilience = Math.max(0, Math.min(100, Math.round(100 - 40 * worstCasePopulation / totalPopulation)));
  const grade: NetworkAnalysis['grade'] = resilience >= 90 ? 'A' : resilience >= 80 ? 'B' : resilience >= 70 ? 'C' : resilience >= 60 ? 'D' : 'F';
  return { bridgeRisks, resilience, grade };
}

export function analyzeNetwork(graph: WaterGraph, baselinePaths?: Map<string, string[]>): NetworkAnalysis {
  const routes = routeGraph(graph.nodes, graph.edges);
  const reroutedPaths = new Map<string, string[]>();
  if (baselinePaths && graph.edges.some((edge) => edge.status !== 'active')) {
    for (const [id, path] of routes.paths) {
      const baseline = baselinePaths.get(id);
      if (baseline && baseline.join('|') !== path.join('|')) reroutedPaths.set(id, path);
    }
  }

  const edgeLoads = new Map<string, number>(graph.edges.map((edge) => [edge.id, 0]));
  const neighborhoods = graph.nodes.filter((node) => node.type === 'neighbourhood');
  for (const neighborhood of neighborhoods) {
    for (let i = 1; i < (routes.paths.get(neighborhood.id)?.length ?? 0); i++) {
      const from = routes.paths.get(neighborhood.id)![i - 1];
      const to = routes.paths.get(neighborhood.id)![i];
      const edge = graph.edges.find((item) => (item.source === from && item.target === to) || (item.target === from && item.source === to));
      if (edge) edgeLoads.set(edge.id, (edgeLoads.get(edge.id) ?? 0) + (neighborhood.demand ?? 0));
    }
  }
  const overloadedEdges = new Set(graph.edges.filter((edge) => edge.status === 'active' && (edgeLoads.get(edge.id) ?? 0) > edge.capacity).map((edge) => edge.id));
  const reroutedEdges = new Set<string>();
  for (const path of reroutedPaths.values()) for (let i = 1; i < path.length; i++) {
    const edge = graph.edges.find((item) => (item.source === path[i - 1] && item.target === path[i]) || (item.target === path[i - 1] && item.source === path[i]));
    if (edge) reroutedEdges.add(edge.id);
  }

  const states = new Map<string, NetworkAnalysis['states'] extends Map<string, infer S> ? S : never>();
  for (const node of graph.nodes) {
    if (!routes.paths.has(node.id)) { states.set(node.id, 'disconnected'); continue; }
    const path = routes.paths.get(node.id)!;
    const usesLeak = path.some((id, index) => index > 0 && graph.edges.some((edge) => edge.status === 'leaking' && ((edge.source === path[index - 1] && edge.target === id) || (edge.target === path[index - 1] && edge.source === id))));
    const hasOverload = node.type === 'neighbourhood' && path.some((id, index) => index > 0 && graph.edges.some((edge) => overloadedEdges.has(edge.id) && ((edge.source === path[index - 1] && edge.target === id) || (edge.target === path[index - 1] && edge.source === id))));
    states.set(node.id, usesLeak || hasOverload ? 'reduced' : reroutedPaths.has(node.id) ? 'rerouted' : 'healthy');
  }
  const supplied = new Set(routes.paths.keys());
  const audit = vulnerabilityAudit(graph, supplied);
  const residentsWithoutWater = neighborhoods.filter((node) => !supplied.has(node.id)).reduce((sum, node) => sum + (node.population ?? 0), 0);
  const residentsLowPressure = neighborhoods.filter((node) => states.get(node.id) === 'reduced').reduce((sum, node) => sum + (node.population ?? 0), 0);
  const waterLostLitresPerHour = graph.edges.filter((edge) => edge.status === 'leaking').reduce((sum, edge) => sum + edge.leakRate * 60, 0);
  return { paths: routes.paths, parents: routes.parents, distances: routes.distances, states, traversalOrder: routes.order, bfsOrder: routes.bfs, reroutedPaths, edgeLoads, overloadedEdges, bridgeRisks: audit.bridgeRisks, resilience: audit.resilience, grade: audit.grade, residentsWithoutWater, residentsLowPressure, waterLostLitresPerHour };
}

export function findEmergencyBypass(graph: WaterGraph, analysis: NetworkAnalysis, targetId: string): BypassSuggestion | null {
  const target = graph.nodes.find((node) => node.id === targetId);
  if (!target) return null;
  const candidates = graph.nodes.filter((node) => (node.type === 'tank' || node.type === 'treatment') && analysis.paths.has(node.id));
  candidates.sort((a, b) => Math.hypot(a.x - target.x, a.y - target.y) - Math.hypot(b.x - target.x, b.y - target.y) || a.id.localeCompare(b.id));
  const source = candidates[0];
  return source ? { targetId, sourceId: source.id, distance: Math.hypot(source.x - target.x, source.y - target.y) } : null;
}

export function makePipeline(source: string, target: string, labelIndex: number, capacity = 180): Pipeline {
  return { id: `pipe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label: `P-${String(labelIndex).padStart(2, '0')}`, source, target, status: 'active', capacity, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false };
}
