# Every Drop Matters — Cauvery Metro Grid

A 100% client-side SDG 6 water-distribution digital twin. The full-screen control room uses procedural Three.js city geometry, native React/TypeScript controls, an SVG blueprint editor, and Lucide icons. There are no external APIs, servers, database, remote models, or graph-rendering libraries.

## Run locally

```bash
npm install
npm run dev
```

Create a production bundle with `npm run build`; serve it locally with `npm run preview`.

## Included

- Four camera modes: 3D aerial, street-level inspection, underground X-ray, and a synchronized 2D SVG blueprint.
- Procedural dam, treatment plants, elevated tanks, neighborhood blocks, tree-lined roadways, underground mains, clickable shutoff valves, and animated directed flow.
- Cauvery Metro Grid preset with 12 vertices, 16 pipelines, 6 residential districts, realistic L/s demand and resident counts.
- Local deterministic Dijkstra/BFS graph engine; active edges cost 1, leaking edges cost 10, blocked/service edges are unavailable.
- Capacity/load propagation, low-pressure classification, leakage loss, reroute paths, bridge/cut-edge audit, resilience score and grade.
- Four operator demo scenarios, 250 ms traversal replay, vulnerable-pipe scan, emergency bypass preview/build, and a timestamped dispatch log.
- Live graph editor: move nodes, add locations and pipes, remove graph elements, operate valves, repair all, or reset the city.

Everything runs in the browser and resets to the default network on refresh.
