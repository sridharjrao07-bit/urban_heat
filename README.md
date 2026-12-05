# Every Drop Matters — Cauvery Metro Grid

A browser-only water-distribution digital twin for exploring supply, service disruptions, and network resilience. The control room combines a procedural Three.js city, an SVG network blueprint, and a local graph simulation. It does not use a backend, external APIs, remote models, or external 3D assets.

## Requirements

- Node.js 22 or newer
- npm
- A modern browser with WebGL support for the 3D city view

## Get started

```bash
npm install
npm run dev
```

Vite prints a local development URL. Create and serve a production build with:

```bash
npm run build
npm run preview
```

Run the graph-engine regression tests with:

```bash
npm test
```

## Simulator capabilities

- 3D aerial, street inspection, underground X-ray, and synchronized 2D blueprint views.
- Procedural city landmarks, buildings, roads, underground mains, flow animation, and interactive valves.
- A Bengaluru-inspired network preset with 12 locations, 16 pipelines, six districts, demand, and resident counts.
- Deterministic multi-source Dijkstra routing and BFS traversal; active, leaking, blocked, and maintenance states.
- Capacity/load analysis, degraded and disconnected service states, reroutes, leak-loss totals, and bridge-risk resilience scoring.
- Operator scenarios, traversal replay, vulnerability scan, emergency bypass preview/build, and dispatch log.
- Interactive editing for locations and pipelines, including move, add, remove, repair, and reset operations.

All simulation state is held in the browser and resets to the default network on refresh.

## Repository layout

```text
src/
  App.tsx                              Application shell and interaction orchestration
  main.tsx                             React entry point
  index.css                            Global layout and control-room styling
  features/water-network/
    components/                        Three.js city and SVG blueprint views
    model/                             Graph engine, presets, domain types

tests/
  graph-engine.test.mjs                Graph behavior regression tests

docs/
  architecture.md                     Feature boundaries and data flow
```

See [docs/architecture.md](docs/architecture.md) for how the feature is organized and where to make changes.
