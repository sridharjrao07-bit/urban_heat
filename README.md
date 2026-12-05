# Every Drop Matters — Smart Water Distribution Network

A client-side interactive water-network simulator aligned with UN Sustainable Development Goal 6. The city graph is rendered with native React, TypeScript, and SVG; it has no backend or external API dependency.

## Run locally

```bash
npm install
npm run dev
```

For a production build, run `npm run build` and then `npm run preview`.

## Included interactions

- Explore a preloaded 12-location, 19-pipeline city network and drag nodes to rearrange the map.
- Run the normal, trunk-burst, and critical-outage demo scenarios.
- Inspect or disrupt any pipeline (active, leaking, blocked, or maintenance).
- Add locations and pipelines, remove graph elements, repair all pipes, or reset the default city.
- View live connectivity, reduced/disconnected supply, rerouted neighbourhoods, routes, adjacency list, BFS reachability order, and weighted shortest paths.

Routing treats active pipes as cost 1, leaking pipes as cost 10, and blocked or maintenance pipes as unavailable. The graph is traversed locally in the browser and all state resets on refresh.
