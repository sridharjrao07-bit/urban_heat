import type { EdgeStatus, WaterGraph } from './types';

export const CITY_PRESET: WaterGraph = {
  nodes: [
    { id: 'reservoir', name: 'T.K. Halli Reservoir', type: 'reservoir', x: 105, y: 310 },
    { id: 'harohalli', name: 'Harohalli Plant', type: 'treatment', x: 310, y: 155 },
    { id: 'tataguni', name: 'Tataguni Plant', type: 'treatment', x: 310, y: 465 },
    { id: 'south-tank', name: 'South Tank', type: 'tank', x: 520, y: 150 },
    { id: 'central-tank', name: 'Central Tank', type: 'tank', x: 520, y: 310 },
    { id: 'east-tank', name: 'East Tank', type: 'tank', x: 520, y: 470 },
    { id: 'jayanagar', name: 'Jayanagar', type: 'neighbourhood', x: 790, y: 105, population: 5200, demand: 125 },
    { id: 'banashankari', name: 'Banashankari', type: 'neighbourhood', x: 790, y: 220, population: 4400, demand: 105 },
    { id: 'koramangala', name: 'Koramangala', type: 'neighbourhood', x: 790, y: 335, population: 4800, demand: 115 },
    { id: 'indiranagar', name: 'Indiranagar', type: 'neighbourhood', x: 790, y: 450, population: 3900, demand: 95 },
    { id: 'whitefield', name: 'Whitefield', type: 'neighbourhood', x: 790, y: 540, population: 5100, demand: 135 },
    { id: 'yelahanka', name: 'Yelahanka', type: 'neighbourhood', x: 955, y: 105, population: 3100, demand: 80 },
  ],
  edges: [
    { id: 'p01', label: 'P-01', source: 'reservoir', target: 'harohalli', status: 'active', capacity: 700, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p02', label: 'P-02', source: 'reservoir', target: 'tataguni', status: 'active', capacity: 450, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p03', label: 'P-03', source: 'harohalli', target: 'south-tank', status: 'active', capacity: 450, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p04', label: 'P-04', source: 'harohalli', target: 'central-tank', status: 'active', capacity: 300, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p05', label: 'P-05', source: 'tataguni', target: 'central-tank', status: 'active', capacity: 300, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p06', label: 'P-06', source: 'tataguni', target: 'east-tank', status: 'active', capacity: 450, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p07', label: 'P-07', source: 'south-tank', target: 'central-tank', status: 'active', capacity: 250, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p08', label: 'P-08', source: 'central-tank', target: 'east-tank', status: 'active', capacity: 160, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p09', label: 'P-09', source: 'south-tank', target: 'east-tank', status: 'active', capacity: 160, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p10', label: 'P-10', source: 'south-tank', target: 'jayanagar', status: 'active', capacity: 180, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p11', label: 'P-11', source: 'central-tank', target: 'banashankari', status: 'active', capacity: 180, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p12', label: 'P-12', source: 'central-tank', target: 'koramangala', status: 'active', capacity: 200, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p13', label: 'P-13', source: 'east-tank', target: 'indiranagar', status: 'active', capacity: 180, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p14', label: 'P-14', source: 'east-tank', target: 'whitefield', status: 'active', capacity: 180, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p15', label: 'P-15', source: 'east-tank', target: 'koramangala', status: 'active', capacity: 180, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
    { id: 'p16', label: 'P-16', source: 'east-tank', target: 'yelahanka', status: 'active', capacity: 140, leakRate: 0, currentLoad: 0, overloaded: false, isRerouted: false },
  ],
};

export const DEMO_SCENARIOS: Record<'normal' | 'burst' | 'outage' | 'leaks', { label: string; status: Partial<Record<string, EdgeStatus>> }> = {
  normal: { label: 'Normal Flow', status: {} },
  burst: { label: 'Trunk Burst', status: { p06: 'blocked' } },
  outage: { label: 'Critical Outage', status: { p16: 'blocked' } },
  leaks: { label: 'Multi-Leak', status: { p03: 'leaking', p14: 'leaking' } },
};

export function freshCity(): WaterGraph {
  return { nodes: CITY_PRESET.nodes.map((node) => ({ ...node })), edges: CITY_PRESET.edges.map((edge) => ({ ...edge })) };
}
