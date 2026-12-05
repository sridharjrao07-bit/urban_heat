# Architecture

## Design constraints

The simulator is a client-side React and TypeScript application. Simulation state is owned by the application shell and is passed to both visualizations, so the 3D city and 2D blueprint show the same graph. There is no server-side state, network service, remote model, or external 3D asset dependency.

## Feature boundaries

- `src/App.tsx` coordinates application state, operator actions, scenarios, selection, and inspector presentation.
- `src/features/water-network/model/types.ts` defines nodes, pipelines, graph state, and analysis result types.
- `src/features/water-network/model/presets.ts` contains the immutable city preset, scenario definitions, and fresh-state factory.
- `src/features/water-network/model/graph-engine.ts` contains deterministic routing, reachability, load/state analysis, resilience auditing, and bypass suggestions. It has no UI dependency.
- `src/features/water-network/components/WaterCity3D.tsx` owns the vanilla Three.js scene, OrbitControls, pointer interaction, animation, resize handling, and disposal.
- `src/features/water-network/components/BlueprintView.tsx` renders the synchronized SVG view and forwards graph interactions.
- `src/index.css` holds global control-room styles; `src/main.tsx` mounts the application.

## State and analysis flow

1. The app shell holds the editable `WaterGraph` and operator interface state.
2. `analyzeNetwork` derives routes, capacity load, node service states, leak totals, and network resilience from the graph.
3. The analyzed graph and interaction callbacks are provided to both view components.
4. View interactions request changes through callbacks; the app shell updates graph state and the analysis is recalculated.

The default graph is cloned from the preset on reset and initial load. The model uses a deterministic tie-breaking order for adjacency and source traversal so repeated analyses of the same graph produce consistent routes.

## Checks

```bash
npm test
npm run build
```

The test suite covers baseline connectivity, blocked-trunk rerouting and bottlenecks, outage recovery with an emergency bypass, and cumulative loss from multiple leaks. Build and regression checks do not replace browser-based testing of WebGL and pointer interactions.
