export type NodeType = 'reservoir' | 'treatment' | 'tank' | 'neighbourhood';
export type EdgeStatus = 'active' | 'leaking' | 'blocked' | 'maintenance';
export type NodeState = 'healthy' | 'rerouted' | 'reduced' | 'disconnected';
export type CameraMode = 'aerial' | 'street' | 'xray' | 'blueprint';
export type EditorMode = 'inspect' | 'location' | 'pipeline' | 'delete';
export type InspectorTab = 'summary' | 'inspector' | 'graph';

export interface WaterNode {
  id: string;
  name: string;
  type: NodeType;
  /** Existing SVG map coordinates, in the 1000 × 620 city grid. */
  x: number;
  y: number;
  population?: number;
  demand?: number;
}

export interface Pipeline {
  id: string;
  label: string;
  source: string;
  target: string;
  status: EdgeStatus;
  capacity: number;
  leakRate: number;
  currentLoad: number;
  overloaded: boolean;
  isRerouted: boolean;
}

export interface WaterGraph {
  nodes: WaterNode[];
  edges: Pipeline[];
}

export interface AdjacencyEntry {
  neighborId: string;
  edge: Pipeline;
  weight: number;
}
export type AdjacencyList = Map<string, AdjacencyEntry[]>;

export interface NetworkAnalysis {
  paths: Map<string, string[]>;
  parents: Map<string, string | null>;
  distances: Map<string, number>;
  states: Map<string, NodeState>;
  traversalOrder: string[];
  bfsOrder: string[];
  reroutedPaths: Map<string, string[]>;
  edgeLoads: Map<string, number>;
  overloadedEdges: Set<string>;
  bridgeRisks: Array<{ edgeId: string; affectedNodes: string[]; affectedPopulation: number }>;
  resilience: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  residentsWithoutWater: number;
  residentsLowPressure: number;
  waterLostLitresPerHour: number;
}

export interface BypassSuggestion {
  targetId: string;
  sourceId: string;
  distance: number;
}
