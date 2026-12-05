import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeNetwork, buildAdjacencyList, findEmergencyBypass, makePipeline } from '../src/features/water-network/model/graph-engine.ts';
import { freshCity } from '../src/features/water-network/model/presets.ts';

const withEdgeStatus = (graph, statusById) => ({
  ...graph,
  edges: graph.edges.map((edge) => ({ ...edge, ...(statusById[edge.id] ? { status: statusById[edge.id] } : {}) })),
});

test('default city is fully connected with no pressure or capacity faults', () => {
  const graph = freshCity();
  const baseline = analyzeNetwork(graph).paths;
  const analysis = analyzeNetwork(graph, baseline);

  assert.equal(graph.nodes.length, 12);
  assert.equal(graph.edges.length, 16);
  assert.equal(buildAdjacencyList(graph).size, graph.nodes.length);
  assert.equal(analysis.paths.size, graph.nodes.length);
  assert.equal(analysis.residentsWithoutWater, 0);
  assert.equal(analysis.overloadedEdges.size, 0);
});

test('a blocked trunk reroutes supply and marks the backup bottleneck', () => {
  const graph = freshCity();
  const baseline = analyzeNetwork(graph).paths;
  const analysis = analyzeNetwork(withEdgeStatus(graph, { p06: 'blocked' }), baseline);

  assert.ok(analysis.reroutedPaths.has('east-tank'));
  assert.ok(analysis.overloadedEdges.has('p09'));
});

test('an isolated district can be recovered with a suggested bypass', () => {
  const graph = freshCity();
  const baseline = analyzeNetwork(graph).paths;
  const outage = withEdgeStatus(graph, { p16: 'blocked' });
  const analysis = analyzeNetwork(outage, baseline);

  assert.equal(analysis.states.get('yelahanka'), 'disconnected');
  assert.equal(analysis.residentsWithoutWater, 3100);

  const suggestion = findEmergencyBypass(outage, analysis, 'yelahanka');
  assert.ok(suggestion);
  const recovered = {
    ...outage,
    edges: [...outage.edges, makePipeline(suggestion.sourceId, suggestion.targetId, 17)],
  };
  assert.ok(analyzeNetwork(recovered, baseline).paths.has('yelahanka'));
});

test('multiple leaks accumulate losses and degrade affected service', () => {
  const graph = freshCity();
  const leaking = {
    ...graph,
    edges: graph.edges.map((edge) => edge.id === 'p03' || edge.id === 'p14'
      ? { ...edge, status: 'leaking', leakRate: edge.id === 'p14' ? 100 : 65 }
      : edge),
  };
  const analysis = analyzeNetwork(leaking);

  assert.equal(analysis.states.get('whitefield'), 'reduced');
  assert.equal(analysis.waterLostLitresPerHour, 9900);
});
