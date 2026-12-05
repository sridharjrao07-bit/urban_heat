import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Building2, Cable, Check, ChevronDown, ChevronRight,
  CircleHelp, Compass, Database, Droplets, Factory, GitBranch, Gauge, Home, Layers3, LocateFixed, Map, Minus, Moon,
  Move3D, Plus, RotateCcw, ScanLine, Shield, ShieldAlert, Sparkles, Sun, Waves, Wind, Wrench, X, Zap,
} from 'lucide-react';
import WaterCity3D from './components/WaterCity3D';
import BlueprintView from './components/BlueprintView';
import { analyzeNetwork, findEmergencyBypass, makePipeline } from './lib/graph-engine';
import { DEMO_SCENARIOS, freshCity } from './lib/presets';
import type { BypassSuggestion, CameraMode, EdgeStatus, EditorMode, InspectorTab, NodeType, Pipeline, WaterGraph, WaterNode } from './lib/types';

const nodeTypes: {type:NodeType;label:string;Icon:typeof Droplets}[]=[{type:'reservoir',label:'Reservoir',Icon:Droplets},{type:'treatment',label:'Treatment',Icon:Factory},{type:'tank',label:'Tank',Icon:Database},{type:'neighbourhood',label:'Neighbourhood',Icon:Home}];
const statusLabels:Record<EdgeStatus,string>={active:'Active',leaking:'Leaking',blocked:'Blocked',maintenance:'Maintenance'};
const cameraOptions:{id:CameraMode;label:string;Icon:typeof Move3D}[]=[{id:'aerial',label:'3D Aerial',Icon:Move3D},{id:'street',label:'Street View',Icon:LocateFixed},{id:'xray',label:'Subsurface X-Ray',Icon:ScanLine},{id:'blueprint',label:'2D Blueprint',Icon:Map}];
const idFor=(name:string)=>name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
const formatNumber=(n:number)=>new Intl.NumberFormat('en-IN').format(n);
const now=()=>new Date().toLocaleTimeString('en-GB',{hour12:false});

type Selection={kind:'node'|'edge';id:string}|null;

export default function App(){
  const [graph,setGraph]=useState<WaterGraph>(()=>freshCity());
  const [cameraMode,setCameraMode]=useState<CameraMode>('aerial');
  const [editorMode,setEditorMode]=useState<EditorMode>('inspect');
  const [theme,setTheme]=useState<'day'|'night'>('night'); const [xrayLevel,setXrayLevel]=useState(0);
  const [drawerOpen,setDrawerOpen]=useState(false); const [tab,setTab]=useState<InspectorTab>('summary');
  const [selection,setSelection]=useState<Selection>(null); const [firstPipelineNode,setFirstPipelineNode]=useState<string|null>(null);
  const [scenarioName,setScenarioName]=useState('Normal Flow'); const [animateAlgorithm,setAnimateAlgorithm]=useState(true);
  const [scanOn,setScanOn]=useState(false); const [showLabels,setShowLabels]=useState(true); const [dispatchOpen,setDispatchOpen]=useState(false);
  const [addType,setAddType]=useState<NodeType>('neighbourhood'); const [addName,setAddName]=useState('New neighbourhood');
  const [bypass,setBypass]=useState<BypassSuggestion|null>(null); const [hoverRoute,setHoverRoute]=useState<string|null>(null); const [pinnedRoute,setPinnedRoute]=useState<string|null>(null);
  const [toast,setToast]=useState(''); const [log,setLog]=useState<Array<{time:string;kind:string;text:string}>>([{time:now(),kind:'SYSTEM',text:'Cauvery Metro Grid telemetry online. 12 vertices · 16 pipelines.'}]);
  const [traversalStep,setTraversalStep]=useState(-1); const [streetIndex,setStreetIndex]=useState(0);
  const [hoverKind,setHoverKind]=useState<'node'|'edge'|null>(null);
  const previousStatus=useRef('');

  const baseline=useMemo(()=>analyzeNetwork(freshCity()).paths,[]);
  const analysis=useMemo(()=>analyzeNetwork(graph,baseline),[graph,baseline]);
  const calculatedGraph=useMemo(()=>({...graph,edges:graph.edges.map(edge=>({...edge,currentLoad:analysis.edgeLoads.get(edge.id)??0,overloaded:analysis.overloadedEdges.has(edge.id),isRerouted:Array.from(analysis.reroutedPaths.values()).some(path=>path.some((id,i)=>i>0&&((path[i-1]===edge.source&&id===edge.target)||(path[i-1]===edge.target&&id===edge.source))))}))}),[graph,analysis]);
  const connected=analysis.paths.size; const affected=graph.nodes.filter(node=>node.type==='neighbourhood'&&(analysis.states.get(node.id)==='disconnected'||analysis.states.get(node.id)==='reduced'));
  const rerouteEntries=Array.from(analysis.reroutedPaths.entries()).filter(([id])=>graph.nodes.find(node=>node.id===id)?.type==='neighbourhood');
  const bridgeIds=useMemo(()=>scanOn?new Set(analysis.bridgeRisks.map(item=>item.edgeId)):new Set<string>(),[analysis.bridgeRisks,scanOn]);
  const highlightedPath=(hoverRoute&&analysis.reroutedPaths.get(hoverRoute))||(pinnedRoute&&analysis.reroutedPaths.get(pinnedRoute))||undefined;
  const selectedNode=selection?.kind==='node'?graph.nodes.find(node=>node.id===selection.id):undefined;
  const selectedEdge=selection?.kind==='edge'?calculatedGraph.edges.find(edge=>edge.id===selection.id):undefined;
  const traversalNodeId=traversalStep>=0?analysis.traversalOrder[Math.min(traversalStep,analysis.traversalOrder.length-1)]??null:null;
  const visited=traversalStep>=0?analysis.traversalOrder.slice(0,Math.min(traversalStep+1,analysis.traversalOrder.length)):[];
  const queuePreview=traversalStep>=0?analysis.traversalOrder.slice(Math.min(traversalStep+1,analysis.traversalOrder.length),Math.min(traversalStep+5,analysis.traversalOrder.length)):[];

  const flash=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(''),2600)};
  const addLog=(kind:string,text:string)=>setLog(old=>[{time:now(),kind,text},...old].slice(0,30));
  const applyStatus=(id:string,status:EdgeStatus)=>{
    const edge=graph.edges.find(item=>item.id===id); if(!edge)return;
    const leakRate=status==='leaking'?(edge.leakRate||75):0;
    setGraph(old=>({...old,edges:old.edges.map(item=>item.id===id?{...item,status,leakRate}:item)}));
    addLog(status==='blocked'?'BURST':status==='leaking'?'LEAK':status==='maintenance'?'SERVICE':'REPAIR',`${edge.label} ${status==='active'?'restored':`set ${status}`}.`);
    flash(`${edge.label} · ${statusLabels[status]}`);
  };
  const resetCity=()=>{setGraph(freshCity());setSelection(null);setBypass(null);setPinnedRoute(null);setHoverRoute(null);setEditorMode('inspect');setCameraMode('aerial');setScenarioName('Normal Flow');setFirstPipelineNode(null);setScanOn(false);addLog('SYSTEM','Default Cauvery Metro Grid restored.');flash('City network reset');};
  const runScenario=(key:'normal'|'burst'|'outage'|'leaks')=>{
    const scenario=DEMO_SCENARIOS[key];setGraph(old=>({...old,edges:old.edges.map(edge=>({...edge,status:scenario.status[edge.id]??'active',leakRate:scenario.status[edge.id]==='leaking'?key==='leaks'&&edge.id==='p14'?100:65:0}))}));
    setScenarioName(scenario.label);setBypass(null);setPinnedRoute(null);setSelection(key==='burst'?{kind:'edge',id:'p06'}:key==='outage'?{kind:'edge',id:'p16'}:null);if(key==='burst'||key==='outage')setTab(key==='outage'?'summary':'inspector');setDrawerOpen(key!=='normal');
    addLog(key==='burst'?'BURST':key==='outage'?'OUTAGE':key==='leaks'?'STRESS':'SYSTEM',key==='burst'?'P-06 trunk burst · East Tank supply rerouted through the South Tank bypass.':key==='outage'?'P-16 Yelahanka branch isolated · emergency bypass assessment available.':key==='leaks'?'Multi-leak stress test active · clean routes preferred; sole-fed districts reduced.':'Normal-flow preset restored · all distribution mains active.');
  };
  const repairAll=()=>{setGraph(old=>({...old,edges:old.edges.map(edge=>({...edge,status:'active',leakRate:0}))}));setBypass(null);addLog('REPAIR','All pipelines returned to active service.');flash('All pipelines repaired');};
  const deleteNode=(id:string)=>{const node=graph.nodes.find(item=>item.id===id);setGraph(old=>({nodes:old.nodes.filter(item=>item.id!==id),edges:old.edges.filter(edge=>edge.source!==id&&edge.target!==id)}));setSelection(null);addLog('EDITOR',`${node?.name??'Location'} and attached pipelines removed.`)};
  const deleteEdge=(id:string)=>{const edge=graph.edges.find(item=>item.id===id);setGraph(old=>({...old,edges:old.edges.filter(item=>item.id!==id)}));setSelection(null);addLog('EDITOR',`${edge?.label??'Pipeline'} removed from the grid.`)};
  const onNodeSelect=(id:string)=>{
    if(editorMode==='delete'){deleteNode(id);return}
    if(editorMode==='pipeline'){
      if(!firstPipelineNode){setFirstPipelineNode(id);flash(`Choose destination for ${graph.nodes.find(n=>n.id===id)?.name??id}`);return}
      if(firstPipelineNode===id){setFirstPipelineNode(null);return}
      const exists=graph.edges.some(edge=>(edge.source===firstPipelineNode&&edge.target===id)||(edge.target===firstPipelineNode&&edge.source===id));
      if(exists){flash('These locations already have a pipe');setFirstPipelineNode(null);return}
      const pipeline=makePipeline(firstPipelineNode,id,graph.edges.length+1);setGraph(old=>({...old,edges:[...old.edges,pipeline]}));addLog('EDITOR',`${pipeline.label} built between ${graph.nodes.find(n=>n.id===firstPipelineNode)?.name} and ${graph.nodes.find(n=>n.id===id)?.name}.`);setFirstPipelineNode(null);setEditorMode('inspect');return;
    }
    setSelection({kind:'node',id});setTab('inspector');setDrawerOpen(true);
  };
  const onEdgeSelect=(id:string)=>{if(editorMode==='delete'){deleteEdge(id);return}setSelection({kind:'edge',id});setTab('inspector');setDrawerOpen(true)};
  const placeNode=(x:number,y:number)=>{
    const name=addName.trim()||`New ${addType}`;let id=idFor(name);if(graph.nodes.some(node=>node.id===id))id=`${id}-${graph.nodes.length+1}`;
    const node:WaterNode={id,name,type:addType,x:Math.max(35,Math.min(965,x)),y:Math.max(65,Math.min(580,y)),...(addType==='neighbourhood'?{population:2600,demand:80}:{})};
    setGraph(old=>({...old,nodes:[...old.nodes,node]}));setSelection({kind:'node',id});setEditorMode('inspect');setTab('inspector');setDrawerOpen(true);addLog('EDITOR',`${name} added to the city grid.`);flash(`${name} added`);
  };
  const moveNode=(id:string,x:number,y:number)=>setGraph(old=>({...old,nodes:old.nodes.map(node=>node.id===id?{...node,x:Math.max(30,Math.min(970,x)),y:Math.max(55,Math.min(590,y))}:node)}));
  const suggestBypass=(nodeId:string)=>{const suggestion=findEmergencyBypass(graph,analysis,nodeId);if(!suggestion){flash('No supplied tank or treatment facility is available');return}setBypass(suggestion);setSelection({kind:'node',id:nodeId});setTab('summary');setDrawerOpen(true);flash('Emergency bypass route previewed');addLog('DISPATCH',`Closest supplied source: ${graph.nodes.find(node=>node.id===suggestion.sourceId)?.name}. Bypass preview staged.`)};
  const buildBypass=()=>{if(!bypass)return;const exists=graph.edges.some(edge=>(edge.source===bypass.sourceId&&edge.target===bypass.targetId)||(edge.target===bypass.sourceId&&edge.source===bypass.targetId));if(exists){flash('A pipeline already connects these locations');setBypass(null);return}const pipe=makePipeline(bypass.sourceId,bypass.targetId,graph.edges.length+1,200);setGraph(old=>({...old,edges:[...old.edges,pipe]}));addLog('BYPASS',`${pipe.label} emergency link built · ${graph.nodes.find(node=>node.id===bypass.sourceId)?.name} → ${graph.nodes.find(node=>node.id===bypass.targetId)?.name}.`);setBypass(null);flash('Emergency bypass is online');};
  const onPlacePoint=(x:number,y:number)=>{if(editorMode==='location')placeNode(x,y)};

  const signature=graph.edges.map(edge=>`${edge.id}:${edge.status}`).join('|');
  useEffect(()=>{
    if(previousStatus.current===''){previousStatus.current=signature;return}
    if(previousStatus.current===signature)return;previousStatus.current=signature;
    if(!animateAlgorithm){setTraversalStep(-1);return}
    setTraversalStep(0);let step=0;const timer=window.setInterval(()=>{step++;if(step>=analysis.traversalOrder.length){window.clearInterval(timer);window.setTimeout(()=>setTraversalStep(-1),450)}else setTraversalStep(step)},250);
    return()=>window.clearInterval(timer);
  },[signature,animateAlgorithm,analysis.traversalOrder]);

  const routeEntries=rerouteEntries;
  const connectedResidents=graph.nodes.filter(node=>node.type==='neighbourhood'&&analysis.paths.has(node.id)).reduce((sum,node)=>sum+(node.population??0),0);
  const turnStreetCamera=()=>{setCameraMode('street');const nodesInOrder=analysis.traversalOrder.filter(id=>graph.nodes.some(node=>node.id===id&&node.type==='neighbourhood'));const index=streetIndex%Math.max(1,nodesInOrder.length);if(nodesInOrder[index])setSelection({kind:'node',id:nodesInOrder[index]})};
  const walkNext=()=>{const routes=analysis.traversalOrder.filter(id=>graph.nodes.some(node=>node.id===id&&node.type!=='reservoir'));if(!routes.length)return;const next=(streetIndex+1)%routes.length;setStreetIndex(next);setSelection({kind:'node',id:routes[next]});setCameraMode('street')};
  const streetPipe=selectedEdge??(selectedNode?graph.edges.find(edge=>edge.source===selectedNode.id||edge.target===selectedNode.id):undefined);
  const runStreetFault=(status:EdgeStatus)=>{if(streetPipe)applyStatus(streetPipe.id,status);else flash('Select a street or valve first')};
  const activeTraversalHud=traversalStep>=0&&analysis.traversalOrder.length>0;

  return <main className={`spatial-app theme-${theme} ${cameraMode==='blueprint'?'blueprint-mode':''}`}>
    <div className="viewport-layer">
      {cameraMode==='blueprint'?<BlueprintView graph={calculatedGraph} analysis={analysis} mode={editorMode} selectedNodeId={selectedNode?.id} selectedEdgeId={selectedEdge?.id} highlightedRoute={highlightedPath} bypass={bypass} bridgeIds={bridgeIds} onSelectNode={onNodeSelect} onSelectEdge={onEdgeSelect} onPlace={onPlacePoint} onMove={moveNode}/>:<WaterCity3D graph={calculatedGraph} analysis={analysis} cameraMode={cameraMode} editorMode={editorMode} theme={theme} xrayLevel={xrayLevel} selectedNodeId={selectedNode?.id} selectedEdgeId={selectedEdge?.id} highlightedRoute={highlightedPath} bypass={bypass} bridgeIds={bridgeIds} traversalNodeId={traversalNodeId} showLabels={showLabels} onSelectNode={onNodeSelect} onSelectEdge={onEdgeSelect} onPlace={onPlacePoint} onMove={moveNode} onHover={setHoverKind}/>}
    </div>
    <div className="spatial-vignette"/>
    <header className="hud-top">
      <section className="glass island-brand"><div className="brand-orb"><Droplets size={21}/><span/></div><div className="brand-copy"><b>Every Drop <em>Matters</em></b><small>CAUVERY METRO GRID <i/> SDG 6</small></div><div className={`resilience-grade grade-${analysis.grade.toLowerCase()}`}><small>RESILIENCE</small><b>{analysis.grade}</b><span>{analysis.resilience}%</span></div></section>
      <section className="glass camera-island"><div className="camera-switch">{cameraOptions.map(({id,label,Icon})=><button key={id} className={cameraMode===id?'camera-active':''} onClick={()=>{if(id==='street'){turnStreetCamera();setXrayLevel(.65)}else{setCameraMode(id);setXrayLevel(id==='xray'?1:0)}}}><Icon size={13}/>{label}</button>)}</div><div className="scenario-switch"><span className="scenario-label"><Sparkles size={12}/> SCENARIOS</span>{(['normal','burst','outage','leaks'] as const).map(key=><button key={key} className={`scenario-pill ${scenarioName===DEMO_SCENARIOS[key].label?'scenario-selected':''}`} onClick={()=>runScenario(key)}>{key==='normal'?'Normal':key==='burst'?'Trunk Burst':key==='outage'?'Outage':'Multi-Leak'}</button>)}</div></section>
      <section className="glass telemetry-island"><div className="telemetry-cell"><small>CONNECTED</small><b>{connected}<i> / {graph.nodes.length}</i></b></div><span className="telemetry-sep"/><div className="telemetry-cell"><small>AT RISK</small><b className={analysis.residentsWithoutWater?'value-rose':''}>{formatNumber(analysis.residentsWithoutWater+analysis.residentsLowPressure)}<i> residents</i></b></div><span className="telemetry-sep"/><div className="telemetry-cell"><small>WATER LOST</small><b className={analysis.waterLostLitresPerHour?'value-amber':''}>{formatNumber(analysis.waterLostLitresPerHour)}<i> L/hr</i></b></div><span className="telemetry-sep"/><div className="telemetry-cell"><small>REROUTES</small><b className="value-violet">{routeEntries.length.toString().padStart(2,'0')}</b></div><button className={`drawer-toggle ${drawerOpen?'drawer-toggle-on':''}`} onClick={()=>setDrawerOpen(!drawerOpen)} title="Open graph inspector"><Layers3 size={16}/><span>{drawerOpen?'Hide':'Inspect'}</span></button></section>
    </header>
    <div className="floating-status"><span className="live-bead"/>GRID LIVE <i/> {scenarioName.toUpperCase()} <i/> FLOW MODEL · {connectedResidents?formatNumber(connectedResidents):'0'} RES CONNECTED</div>

    <section className="impact-strip glass"><div className="impact-title"><Waves size={13}/><span>SDG 6 IMPACT</span></div><div className="impact-item"><b className={analysis.residentsWithoutWater?'impact-red':''}>{formatNumber(analysis.residentsWithoutWater)}</b><small>WITHOUT WATER</small></div><div className="impact-item"><b className={analysis.residentsLowPressure?'impact-amber':''}>{formatNumber(analysis.residentsLowPressure)}</b><small>LOW PRESSURE</small></div><div className="impact-item"><b className={analysis.waterLostLitresPerHour?'impact-amber':''}>{formatNumber(analysis.waterLostLitresPerHour)}</b><small>WATER LOST · L/HR</small></div><div className="impact-meter"><span>CONNECTED CITY</span><div><i style={{width:`${Math.round(connected/Math.max(1,graph.nodes.length)*100)}%`}}/></div><b>{Math.round(connected/Math.max(1,graph.nodes.length)*100)}%</b></div></section>

    <aside className="float-legend glass"><div><span className="legend-cap">UTILITY KEY</span><button className="label-toggle" onClick={()=>setShowLabels(!showLabels)}>{showLabels?'LABELS ON':'LABELS OFF'}</button></div><div className="legend-nodes">{nodeTypes.map(({type,label,Icon})=><span key={type} className={`legend-node legend-${type}`}><Icon size={12}/>{label}</span>)}</div><div className="legend-states"><span><i className="legend-pipe active"/>Flow</span><span><i className="legend-pipe reroute"/>Rerouted</span><span><i className="legend-pipe leak"/>Leak</span><span><i className="legend-pipe blocked"/>Outage</span></div></aside>

    {editorMode==='location'&&<div className="edit-prompt glass"><span className="prompt-icon"><Plus size={16}/></span><div><b>Place new location</b><small>Click a position on the city grid</small></div><div className="new-location-form"><select value={addType} onChange={event=>setAddType(event.target.value as NodeType)}>{nodeTypes.map(item=><option key={item.type} value={item.type}>{item.label}</option>)}</select><input value={addName} onChange={event=>setAddName(event.target.value)} aria-label="New location name"/></div><button className="mini-icon-btn" onClick={()=>setEditorMode('inspect')}><X size={14}/></button></div>}
    {editorMode==='pipeline'&&<div className="edit-prompt glass"><span className="prompt-icon"><Cable size={16}/></span><div><b>{firstPipelineNode?`Choose destination · ${graph.nodes.find(node=>node.id===firstPipelineNode)?.name}`:'Connect two locations'}</b><small>Click a source, then destination node</small></div><button className="mini-icon-btn" onClick={()=>{setEditorMode('inspect');setFirstPipelineNode(null)}}><X size={14}/></button></div>}
    {editorMode==='delete'&&<div className="edit-prompt delete-prompt glass"><span className="prompt-icon"><X size={16}/></span><div><b>Remove from city grid</b><small>Click a node or pipeline to delete it</small></div><button className="mini-icon-btn" onClick={()=>setEditorMode('inspect')}><X size={14}/></button></div>}

    {activeTraversalHud&&<div className="traversal-hud glass"><span className="traversal-icon"><Activity size={15}/></span><b>STEP {Math.min(traversalStep+1,analysis.traversalOrder.length)} <i>/ {analysis.traversalOrder.length}</i></b><span className="hud-divider"/><small>QUEUE <em>{queuePreview.length?queuePreview.map(id=>graph.nodes.find(node=>node.id===id)?.name).join(' · '):'empty'}</em></small><span className="hud-divider"/><small>VISITED <em>{visited.slice(-3).map(id=>graph.nodes.find(node=>node.id===id)?.name).join(' · ')}</em></small><button onClick={()=>setTraversalStep(-1)}><X size={13}/></button></div>}

    {(cameraMode==='street'||cameraMode==='xray')&&<div className="street-nav glass"><div className="street-nav-heading"><span className="street-eye"><LocateFixed size={15}/></span><div><b>STREET VIEW NAVIGATOR</b><small>GROUND INSPECTION · {selectedNode?.name??selectedEdge?.label??'CITY AVENUE'}</small></div></div><button className="nav-action" onClick={walkNext}><ArrowRight size={14}/>Walk along pipe</button><button className="nav-action" onClick={()=>{const levels=[0,.65,1];const next=levels[(levels.findIndex(level=>Math.abs(level-xrayLevel)<.02)+1)%levels.length];setXrayLevel(next);setCameraMode(next===1?'xray':'street')}}><ScanLine size={14}/>{`X-Ray · ${Math.round(xrayLevel*100)}%`}</button><span className="nav-divider"/><button className="fault-action leak" onClick={()=>runStreetFault('leaking')}><Droplets size={13}/>Leak here</button><button className="fault-action block" onClick={()=>runStreetFault('blocked')}><X size={13}/>Block here</button><button className="nav-close" onClick={()=>setCameraMode('aerial')}><X size={14}/></button></div>}

    <section className="glass dispatch-ticker" onClick={()=>setDispatchOpen(!dispatchOpen)}><span className="dispatch-live"><i/>DISPATCH</span><span className={`dispatch-kind kind-${log[0]?.kind.toLowerCase()}`}>{log[0]?.kind}</span><span className="dispatch-message">{log[0]?.text}</span><span className="dispatch-time">{log[0]?.time}</span><button><ChevronDown size={14}/></button>{dispatchOpen&&<div className="dispatch-expanded" onClick={event=>event.stopPropagation()}><div className="dispatch-expanded-head"><b>OPERATOR DISPATCH LOG</b><span>LOCAL · LIVE</span><button onClick={()=>setDispatchOpen(false)}><X size={14}/></button></div>{log.map((entry,index)=><div className="dispatch-entry" key={`${entry.time}-${index}`}><time>{entry.time}</time><b className={`kind-${entry.kind.toLowerCase()}`}>{entry.kind}</b><span>{entry.text}</span></div>)}</div>}</section>

    <section className="glass control-dock">
      <div className="dock-modes">{([{id:'inspect',label:'Inspect Valves',Icon:LocateFixed},{id:'location',label:'Add Location',Icon:Plus},{id:'pipeline',label:'Add Pipe',Icon:Cable},{id:'delete',label:'Delete',Icon:X}] as const).map(({id,label,Icon})=><button key={id} className={`dock-mode ${editorMode===id?'dock-selected':''} ${id==='delete'&&editorMode===id?'dock-danger':''}`} onClick={()=>{setEditorMode(id);if(id!=='pipeline')setFirstPipelineNode(null)}}><Icon size={15}/><span>{label}</span></button>)}</div>
      <span className="dock-divider"/>
      <button className={`dock-tool scan-tool ${scanOn?'tool-on':''}`} onClick={()=>{setScanOn(!scanOn);addLog('AUDIT',scanOn?'Vulnerability scan cleared.':`${analysis.bridgeRisks.length} single-point failure pipes highlighted.`)}}><ShieldAlert size={15}/><span>Scan Vulnerabilities</span></button>
      <button className={`dock-tool animate-tool ${animateAlgorithm?'tool-on':''}`} onClick={()=>setAnimateAlgorithm(!animateAlgorithm)}><Activity size={15}/><span>Animate Algorithm</span><i className={animateAlgorithm?'switch-on':''}/></button>
      <button className="dock-tool theme-tool" onClick={()=>setTheme(theme==='night'?'day':'night')}>{theme==='night'?<Sun size={15}/>:<Moon size={15}/>}<span>{theme==='night'?'Daylight':'Twilight'}</span></button>
      <span className="dock-divider"/>
      <button className="dock-tool repair-tool" onClick={repairAll}><Wrench size={15}/><span>Repair all</span></button>
      <button className="dock-tool reset-tool" onClick={resetCity}><RotateCcw size={14}/><span>Reset City</span></button>
    </section>

    <div className="navigation-hint"><span>DRAG TO ORBIT</span><i/> SCROLL TO ZOOM <i/> {hoverKind?`SELECT ${hoverKind.toUpperCase()}`:'ENGINEERING MODEL · 1 UNIT = 22.2 KM'}</div>

    <aside className={`inspector-drawer glass ${drawerOpen?'drawer-open':''}`}>
      <div className="drawer-header"><div><span className="drawer-kicker">CAUVERY METRO GRID · LIVE</span><h2>Network Inspector</h2></div><button className="mini-icon-btn" onClick={()=>setDrawerOpen(false)}><X size={15}/></button></div>
      <div className="drawer-tabs">{([{id:'summary',label:'Live Summary',Icon:Activity},{id:'inspector',label:'Inspector',Icon:Gauge},{id:'graph',label:'Graph DS & Audit',Icon:GitBranch}] as const).map(({id,label,Icon})=><button key={id} className={tab===id?'tab-current':''} onClick={()=>setTab(id)}><Icon size={13}/>{label}</button>)}</div>
      <div className="drawer-body">
        {tab==='summary'&&<>
          <div className="resilience-panel"><div className="resilience-icon"><Shield size={19}/></div><div className="resilience-copy"><small>CITY RESILIENCE SCORE</small><b>{analysis.resilience}<i>/100</i></b></div><span className={`grade-chip grade-${analysis.grade.toLowerCase()}`}>GRADE {analysis.grade}</span><div className="resilience-track"><i style={{width:`${analysis.resilience}%`}}/></div></div>
          <div className="impact-mini-grid"><div><small>CONNECTED</small><b>{connected}<i> / {graph.nodes.length}</i></b></div><div><small>DISRUPTED PIPES</small><b>{graph.edges.filter(edge=>edge.status!=='active').length}</b></div><div><small>RESIDENTS SAFE</small><b>{formatNumber(connectedResidents)}</b></div></div>
          <div className="drawer-section-title"><b>AFFECTED AREAS</b><span>{affected.length.toString().padStart(2,'0')}</span></div>
          {affected.length?affected.map(node=>{const state=analysis.states.get(node.id);return <div className={`affected-line state-${state}`} key={node.id}><div className="affected-marker">{state==='disconnected'?<X size={13}/>:<AlertTriangle size={13}/>}</div><button className="affected-select" onClick={()=>{setSelection({kind:'node',id:node.id});setTab('inspector')}}><b>{node.name}</b><small>{state==='disconnected'?'Disconnected · no active path':`Low pressure · ${node.demand} L/s demand`}</small></button><span className="affected-res">{formatNumber(node.population??0)}<i> residents</i></span>{state==='disconnected'&&<button className="bypass-suggest" onClick={()=>suggestBypass(node.id)}><Zap size={12}/>Suggest emergency bypass</button>}</div>}) : <div className="all-good"><Check size={15}/>Every district is receiving water at normal pressure.</div>}
          {bypass&&<div className="bypass-card"><div className="bypass-card-head"><span><Sparkles size={14}/>EMERGENCY LINK PREVIEW</span><button onClick={()=>setBypass(null)}><X size={13}/></button></div><p>{graph.nodes.find(node=>node.id===bypass.sourceId)?.name} <ArrowRight size={12}/> {graph.nodes.find(node=>node.id===bypass.targetId)?.name}</p><small>Nearest supplied tank or treatment facility · {Math.round(bypass.distance)} grid units</small><button className="build-bypass" onClick={buildBypass}><Cable size={13}/>Build bypass pipe</button></div>}
          <div className="drawer-section-title alt-title"><b>ALTERNATIVE ROUTES ACTIVE</b><span className="violet-count">{routeEntries.length}</span></div>
          {routeEntries.length?routeEntries.map(([id,path])=><button key={id} className={`route-row ${hoverRoute===id||pinnedRoute===id?'route-row-active':''}`} onMouseEnter={()=>setHoverRoute(id)} onMouseLeave={()=>setHoverRoute(null)} onClick={()=>setPinnedRoute(pinnedRoute===id?null:id)}><div><span className="route-bolt"><GitBranch size={13}/></span><b>{graph.nodes.find(node=>node.id===id)?.name}</b><i>BACKUP</i></div><p>{path.map(nodeId=>graph.nodes.find(node=>node.id===nodeId)?.name??nodeId).join(' → ')}</p></button>):<div className="empty-route"><GitBranch size={15}/><span>No active reroutes.<small>Disrupt a trunk pipeline to see automatic pathfinding.</small></span></div>}
          <div className="drawer-section-title"><b>NETWORK DIAGNOSTICS</b><span className="diag-live"><i/>LIVE</span></div><div className="diagnostic-line"><span>Leaking pipelines</span><b>{graph.edges.filter(edge=>edge.status==='leaking').length}</b></div><div className="diagnostic-line"><span>Active bottlenecks</span><b className={analysis.overloadedEdges.size?'amber-text':''}>{analysis.overloadedEdges.size}</b></div><div className="diagnostic-line"><span>Water lost per hour</span><b>{formatNumber(analysis.waterLostLitresPerHour)} L</b></div>
        </>}
        {tab==='inspector'&&<>
          {selectedEdge?<><div className="selection-card"><span className={`selection-icon edge-icon status-${selectedEdge.status}`}><Cable size={19}/></span><div><small>PIPELINE VALVE · {selectedEdge.label}</small><b>{graph.nodes.find(node=>node.id===selectedEdge.source)?.name} <ArrowRight size={13}/> {graph.nodes.find(node=>node.id===selectedEdge.target)?.name}</b></div><span className={`status-pill status-${selectedEdge.status}`}>{statusLabels[selectedEdge.status]}</span></div><div className="capacity-panel"><div className="capacity-top"><span>LIVE CAPACITY LOAD</span><b className={selectedEdge.overloaded?'amber-text':''}>{Math.round(selectedEdge.currentLoad)} <i>/ {selectedEdge.capacity} L/s</i></b></div><div className="capacity-track"><i className={selectedEdge.overloaded?'over-capacity':''} style={{width:`${Math.min(100,selectedEdge.currentLoad/Math.max(1,selectedEdge.capacity)*100)}%`}}/></div><div className="capacity-foot"><span>LOAD FACTOR</span><b>{Math.round(selectedEdge.currentLoad/Math.max(1,selectedEdge.capacity)*100)}%</b></div><div className="capacity-detail"><span>Leak loss</span><b>{selectedEdge.status==='leaking'?`${selectedEdge.leakRate} L/min`:'0 L/min'}</b><span>Pipeline ID</span><b>{selectedEdge.id}</b></div></div><div className="drawer-section-title"><b>VALVE OPERATION</b><span>SELECT STATE</span></div><div className="valve-controls">{(['active','leaking','blocked','maintenance'] as EdgeStatus[]).map(status=><button key={status} className={`valve-state state-${status} ${selectedEdge.status===status?'valve-current':''}`} onClick={()=>applyStatus(selectedEdge.id,status)}>{status==='active'?<Check size={15}/>:status==='leaking'?<Droplets size={15}/>:status==='blocked'?<X size={15}/>:<Wrench size={15}/>}<span>{status==='active'?'Restore / repair':status==='leaking'?'Simulate leak':status==='blocked'?'Burst / blockage':'Maintenance'}</span>{selectedEdge.status===status&&<i/>}</button>)}</div><div className="algorithm-explain"><Zap size={14}/><span>{selectedEdge.status==='leaking'?'Degraded pipe carries flow at a higher pathfinding penalty.':selectedEdge.status==='blocked'||selectedEdge.status==='maintenance'?'Valve shutoff removes this edge from graph traversal.':'Flow direction and demand load are calculated from the active shortest-path tree.'}</span></div><button className="remove-control" onClick={()=>deleteEdge(selectedEdge.id)}><X size={14}/>Remove this pipeline</button></>:selectedNode?<><div className="selection-card"><span className={`selection-icon node-icon-${selectedNode.type}`}><NodeIcon type={selectedNode.type}/></span><div><small>{selectedNode.type.toUpperCase()} · {selectedNode.id}</small><b>{selectedNode.name}</b></div><span className={`status-pill status-${analysis.states.get(selectedNode.id)}`}>{analysis.states.get(selectedNode.id)?.toUpperCase()}</span></div><div className="node-facts"><div><small>SUPPLY STATUS</small><b>{analysis.states.get(selectedNode.id)==='disconnected'?'No water':analysis.states.get(selectedNode.id)==='reduced'?'Low pressure':analysis.states.get(selectedNode.id)==='rerouted'?'Backup-fed':'Normal'}</b></div>{selectedNode.type==='neighbourhood'&&<><div><small>RESIDENTS</small><b>{formatNumber(selectedNode.population??0)}</b></div><div><small>DEMAND</small><b>{selectedNode.demand} L/s</b></div></>}<div className="node-path"><small>SUPPLY PATH FROM RESERVOIR</small><p>{analysis.paths.get(selectedNode.id)?.map(id=>graph.nodes.find(node=>node.id===id)?.name??id).join(' → ')??'No available route from any reservoir.'}</p></div></div>{selectedNode.type==='neighbourhood'&&analysis.states.get(selectedNode.id)==='disconnected'&&<button className="bypass-suggest full-bypass" onClick={()=>suggestBypass(selectedNode.id)}><Zap size={13}/>Suggest emergency bypass</button>}<button className="remove-control" onClick={()=>deleteNode(selectedNode.id)}><X size={14}/>Remove location</button></>:<div className="inspector-empty"><CircleHelp size={26}/><b>Select a valve or city location</b><p>Click a pipeline wheel to operate the valve, or choose a neighbourhood to inspect residents, demand and supply path.</p><button onClick={()=>setTab('summary')}>Return to live summary</button></div>}
        </>}
        {tab==='graph'&&<>
          <div className="graph-overview"><div><b>{graph.nodes.length}</b><small>VERTICES</small></div><div><b>{graph.edges.length}</b><small>EDGES</small></div><div><b>{analysis.bfsOrder.length}</b><small>REACHABLE</small></div></div>
          <div className="algorithm-chip"><span><Zap size={14}/></span><div><b>Weighted Dijkstra + BFS</b><small>Active 1 · Leaking 10 · Blocked / service ∞</small></div></div>
          <div className="drawer-section-title graph-list-title"><b>LIVE ADJACENCY LIST</b><span>UNDIRECTED GRAPH</span></div>
          <div className="adj-list">{graph.nodes.map(node=>{const links=calculatedGraph.edges.filter(edge=>edge.source===node.id||edge.target===node.id);return <div className="adj-item" key={node.id}><div><i style={{background:node.type==='reservoir'?'#38bdf8':node.type==='treatment'?'#2dd4bf':node.type==='tank'?'#818cf8':'#10b981'}}/><b>{node.name}</b></div><p>{links.map(edge=>{const other=edge.source===node.id?edge.target:edge.source;return <span key={edge.id} className={`adj-link ${edge.status}`} title={`${edge.label} · ${edge.status}`}>{graph.nodes.find(item=>item.id===other)?.name}<em>{edge.status==='active'?1:edge.status==='leaking'?10:'∞'}</em></span>})}</p></div>})}</div>
          <div className="drawer-section-title"><b>TRAVERSAL ORDER</b><span>BFS FROM SOURCE</span></div><div className="traversal-list">{analysis.bfsOrder.map((id,index)=><span key={id}><i>{String(index+1).padStart(2,'0')}</i>{graph.nodes.find(node=>node.id===id)?.name}</span>)}</div>
          <div className="drawer-section-title vulnerability-head"><b>VULNERABILITY AUDIT</b><button onClick={()=>setScanOn(true)}><ScanLine size={12}/>Scan</button></div><div className="audit-score"><span>RESILIENCE INDEX</span><b>{analysis.resilience}% <i>GRADE {analysis.grade}</i></b></div>
          {analysis.bridgeRisks.length?analysis.bridgeRisks.slice(0,3).map((risk,index)=>{const edge=graph.edges.find(item=>item.id===risk.edgeId);return <div className="risk-row" key={risk.edgeId}><span className="risk-rank">0{index+1}</span><div><b>{edge?.label} · {graph.nodes.find(node=>node.id===edge?.source)?.name} — {graph.nodes.find(node=>node.id===edge?.target)?.name}</b><small>{risk.affectedNodes.length} district{risk.affectedNodes.length===1?'':'s'} · {formatNumber(risk.affectedPopulation)} residents at risk</small></div><AlertTriangle size={14}/></div>}) : <div className="all-good audit-good"><Shield size={15}/>No single-pipeline critical cuts detected.</div>}
        </>}
      </div>
      <div className="drawer-footer"><span><i/>LOCAL SIMULATION</span><span>NO BACKEND · ALL DATA IN BROWSER</span></div>
    </aside>

    {cameraMode==='street'&&<div className="street-caption"><span>STREET-LEVEL PIPE INSPECTION</span><b>{selectedEdge?.label??selectedNode?.name??'CAUVERY AVENUE'}</b><small>Underground utility corridor · Click valves to operate</small></div>}
    {toast&&<div className="spatial-toast"><span><Check size={14}/></span>{toast}</div>}
  </main>
}
function NodeIcon({type}:{type:NodeType}){const Icon=type==='reservoir'?Droplets:type==='treatment'?Factory:type==='tank'?Database:Home;return <Icon size={19}/>}
