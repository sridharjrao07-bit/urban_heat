import { useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowLeftRight, ArrowUpRight, Cable, Check,
  ChevronDown, CircleHelp, Database, Droplets, Factory, Gauge, GitBranch, Home, Layers3,
  LocateFixed, Minus, Plus, RotateCcw, ShieldCheck, SlidersHorizontal, Sparkles, Waves,
  Wrench, X, Zap,
} from 'lucide-react';

type NodeType = 'reservoir' | 'treatment' | 'tank' | 'neighbourhood';
type EdgeStatus = 'active' | 'leaking' | 'blocked' | 'maintenance';
type N = { id:string; name:string; type:NodeType; x:number; y:number };
type E = { id:string; source:string; target:string; label:string; capacity:number; status:EdgeStatus; isRerouted:boolean };
type Mode = 'inspect'|'location'|'pipeline'|'delete';
type Tab = 'summary'|'inspector'|'graph';
type Result = { paths:Map<string,string[]>; costs:Map<string,number>; affected:Set<string>; rerouted:Map<string,string[]>; order:string[] };

const starterNodes:N[] = [
  {id:'reservoir',name:'Central Reservoir',type:'reservoir',x:105,y:330},
  {id:'north',name:'North Treatment Plant',type:'treatment',x:315,y:145},
  {id:'south',name:'South Treatment Plant',type:'treatment',x:315,y:515},
  {id:'hilltop',name:'Hilltop Tank',type:'tank',x:545,y:145},
  {id:'central',name:'Central Tank',type:'tank',x:545,y:330},
  {id:'eastside',name:'Eastside Tank',type:'tank',x:545,y:515},
  {id:'greenwood',name:'Greenwood',type:'neighbourhood',x:840,y:110},
  {id:'lakeview',name:'Lakeview',type:'neighbourhood',x:840,y:235},
  {id:'oldtown',name:'Old Town',type:'neighbourhood',x:840,y:360},
  {id:'techpark',name:'Tech Park',type:'neighbourhood',x:840,y:485},
  {id:'riverside',name:'Riverside',type:'neighbourhood',x:840,y:610},
  {id:'hillcrest',name:'Hillcrest',type:'neighbourhood',x:1050,y:145},
];
const starterEdges:E[] = [
  {id:'e01',source:'reservoir',target:'north',label:'P-01',capacity:90,status:'active',isRerouted:false},
  {id:'e02',source:'reservoir',target:'south',label:'P-02',capacity:85,status:'active',isRerouted:false},
  {id:'e03',source:'north',target:'hilltop',label:'P-03',capacity:68,status:'active',isRerouted:false},
  {id:'e04',source:'north',target:'central',label:'P-04',capacity:72,status:'active',isRerouted:false},
  {id:'e05',source:'south',target:'central',label:'P-05',capacity:70,status:'active',isRerouted:false},
  {id:'e06',source:'south',target:'eastside',label:'P-06',capacity:74,status:'active',isRerouted:false},
  {id:'e07',source:'hilltop',target:'central',label:'P-07',capacity:55,status:'active',isRerouted:false},
  {id:'e08',source:'central',target:'eastside',label:'P-08',capacity:58,status:'active',isRerouted:false},
  {id:'e09',source:'hilltop',target:'greenwood',label:'P-09',capacity:34,status:'active',isRerouted:false},
  {id:'e10',source:'central',target:'greenwood',label:'P-10',capacity:30,status:'active',isRerouted:false},
  {id:'e11',source:'hilltop',target:'lakeview',label:'P-11',capacity:31,status:'active',isRerouted:false},
  {id:'e12',source:'central',target:'lakeview',label:'P-12',capacity:35,status:'active',isRerouted:false},
  {id:'e13',source:'central',target:'oldtown',label:'P-13',capacity:40,status:'active',isRerouted:false},
  {id:'e14',source:'eastside',target:'oldtown',label:'P-14',capacity:32,status:'active',isRerouted:false},
  {id:'e15',source:'central',target:'techpark',label:'P-15',capacity:38,status:'active',isRerouted:false},
  {id:'e16',source:'eastside',target:'techpark',label:'P-16',capacity:42,status:'active',isRerouted:false},
  {id:'e17',source:'eastside',target:'riverside',label:'P-17',capacity:40,status:'active',isRerouted:false},
  {id:'e18',source:'central',target:'riverside',label:'P-18',capacity:28,status:'active',isRerouted:false},
  {id:'e19',source:'hilltop',target:'hillcrest',label:'P-19',capacity:24,status:'active',isRerouted:false},
];
const typeMeta:Record<NodeType,{label:string;short:string;color:string;fill:string;Icon:typeof Droplets}> = {
  reservoir:{label:'Reservoir',short:'Source',color:'#38bdf8',fill:'#082f49',Icon:Droplets},
  treatment:{label:'Treatment',short:'Purification',color:'#2dd4bf',fill:'#042f2e',Icon:Factory},
  tank:{label:'Water tank',short:'Storage',color:'#818cf8',fill:'#1e1b4b',Icon:Database},
  neighbourhood:{label:'Neighbourhood',short:'Community',color:'#34d399',fill:'#052e2b',Icon:Home},
};
const statusMeta:Record<EdgeStatus,{label:string;color:string}> = {active:{label:'Active',color:'#28b9e8'},leaking:{label:'Leaking',color:'#fbbf24'},blocked:{label:'Blocked',color:'#fb7185'},maintenance:{label:'Maintenance',color:'#94a3b8'}};
const idFor=(text:string)=>text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
const initialDefaults=()=>new Map<string,string[]>();

function traverse(nodes:N[],edges:E[]):Result {
  const root=nodes.find(n=>n.type==='reservoir');
  const paths=new Map<string,string[]>(),costs=new Map<string,number>(),affected=new Set<string>(),order:string[]=[];
  if(!root)return {paths,costs,affected,rerouted:new Map(),order};
  const unvisited=new Set(nodes.map(n=>n.id)); costs.set(root.id,0); paths.set(root.id,[root.id]);
  while(unvisited.size){
    let current:string|undefined,best=Infinity;
    for(const id of unvisited){const d=costs.get(id)??Infinity;if(d<best){best=d;current=id}}
    if(!current||best===Infinity)break;
    unvisited.delete(current);
    for(const edge of edges){if(edge.status==='blocked'||edge.status==='maintenance')continue;
      const next=edge.source===current?edge.target:edge.target===current?edge.source:null;if(!next||!unvisited.has(next))continue;
      const candidate=best+(edge.status==='leaking'?10:1);
      if(candidate<(costs.get(next)??Infinity)){costs.set(next,candidate);paths.set(next,[...(paths.get(current)??[]),next]);}
    }
  }
  const queue=[root.id],seen=new Set([root.id]);
  while(queue.length){const current=queue.shift()!;order.push(current);for(const edge of edges){if(edge.status==='blocked'||edge.status==='maintenance')continue;const next=edge.source===current?edge.target:edge.target===current?edge.source:null;if(next&&!seen.has(next)){seen.add(next);queue.push(next)}}}
  for(const [id,path] of paths){if(path.some((v,i)=>i>0&&edges.some(e=>e.status==='leaking'&&((e.source===path[i-1]&&e.target===v)||(e.target===path[i-1]&&e.source===v)))))affected.add(id)}
  return {paths,costs,affected,rerouted:new Map(),order};
}
const edgeStatusFor=(id:string,edges:E[])=>edges.find(e=>e.id===id)?.status;
function App(){
  const [nodes,setNodes]=useState<N[]>(starterNodes); const [edges,setEdges]=useState<E[]>(starterEdges);
  const [mode,setMode]=useState<Mode>('inspect'); const [tab,setTab]=useState<Tab>('summary');
  const [selected,setSelected]=useState<{kind:'node'|'edge';id:string}|null>(null);
  const [newType,setNewType]=useState<NodeType>('neighbourhood'); const [newName,setNewName]=useState('New location');
  const [hoverRoute,setHoverRoute]=useState<string|null>(null); const [routeSource,setRouteSource]=useState<string|null>(null);
  const [zoom,setZoom]=useState(1); const [dragId,setDragId]=useState<string|null>(null); const [pipelineFirst,setPipelineFirst]=useState<string|null>(null);
  const [toast,setToast]=useState(''); const [eventLog,setEventLog]=useState<string[]>(['All 19 pipelines operating normally.','Network analysis initialized from Central Reservoir.']);
  const svgRef=useRef<SVGSVGElement>(null);
  const [baseline] = useState(()=>{const r=traverse(starterNodes,starterEdges);return r.paths});
  const result=useMemo(()=>{
    const r=traverse(nodes,edges); const rerouted=new Map<string,string[]>();
    for(const [id,path] of r.paths){const base=baseline.get(id);if(base&&path.join('|')!==base.join('|')&&(edges.some(e=>e.status!=='active'))){rerouted.set(id,path)}}
    return {...r,rerouted};
  },[nodes,edges,baseline]);
  const nodeById=useMemo(()=>new Map(nodes.map(n=>[n.id,n])),[nodes]);
  const connected=result.paths.size; const neighborhoods=nodes.filter(n=>n.type==='neighbourhood');
  const badNeighborhoods=neighborhoods.filter(n=>!result.paths.has(n.id)||result.affected.has(n.id));
  const unavailable=edges.filter(e=>e.status!=='active').length;
  const reliability=nodes.length?Math.round(100*connected/nodes.length):0;
  const flowEdges=useMemo(()=>{
    const directed=new Map<string,boolean>();
    for(const path of result.paths.values())for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];const edge=edges.find(e=>(e.source===a&&e.target===b)||(e.source===b&&e.target===a));
      if(edge)directed.set(edge.id,edge.source===a);
    }
    return directed;
  },[result,edges]);
  const pushLog=(message:string)=>setEventLog(old=>[message,...old].slice(0,8));
  const flash=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(''),2600)};
  const updateEdge=(id:string,status:EdgeStatus)=>{setEdges(old=>old.map(e=>e.id===id?{...e,status}:e));const e=edges.find(x=>x.id===id);if(e){pushLog(`${e.label} set to ${statusMeta[status].label.toLowerCase()}.`);flash(`${e.label} · ${statusMeta[status].label}`)}};
  const reset=()=>{setNodes(starterNodes.map(n=>({...n})));setEdges(starterEdges.map(e=>({...e})));setSelected(null);setMode('inspect');setPipelineFirst(null);setRouteSource(null);pushLog('Default city network restored.');flash('City network reset');};
  const scenario=(which:'normal'|'burst'|'outage')=>{
    setMode('inspect');setSelected(null);setRouteSource(null);
    if(which==='normal'){setEdges(old=>old.map(e=>({...e,status:'active'})));pushLog('Normal operations scenario loaded.');flash('All systems operational');return}
    if(which==='burst'){setEdges(old=>old.map(e=>({...e,status:e.id==='e01'?'blocked':'active'})));setSelected({kind:'edge',id:'e01'});setTab('inspector');pushLog('Main trunk burst at P-01. Backup routes engaged.');flash('Main trunk burst · auto-rerouting');return}
    setEdges(old=>old.map(e=>({...e,status:e.id==='e19'?'blocked':'active'})));setSelected({kind:'edge',id:'e19'});setTab('summary');pushLog('Critical outage scenario: Hillcrest trunk isolated.');flash('Hillcrest isolated · 1 location affected');
  };
  const svgPoint=(ev:ReactPointerEvent<Element>)=>{const svg=svgRef.current;if(!svg)return{x:0,y:0};const p=svg.createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;const matrix=svg.getScreenCTM()?.inverse();const local=matrix?p.matrixTransform(matrix):{x:0,y:0};return {x:(local.x-28)/zoom,y:(local.y-24)/zoom}};
  const canvasClick=(ev:ReactPointerEvent<SVGSVGElement>)=>{
    if(dragId){setDragId(null);return}
    if(mode==='location'){const p=svgPoint(ev);let name=newName.trim()||`New ${typeMeta[newType].label}`;let id=idFor(name);if(nodes.some(n=>n.id===id))id=`${id}-${nodes.length+1}`;const node={id,name,type:newType,x:Math.max(40,Math.min(1080,p.x)),y:Math.max(40,Math.min(650,p.y))};setNodes(old=>[...old,node]);setSelected({kind:'node',id});setTab('inspector');pushLog(`${name} added to the network.`);setMode('inspect');flash(`${name} added`)}
  };
  const nodeClick=(ev:ReactPointerEvent<SVGElement>,node:N)=>{
    ev.stopPropagation();
    if(mode==='delete'){setNodes(old=>old.filter(n=>n.id!==node.id));setEdges(old=>old.filter(e=>e.source!==node.id&&e.target!==node.id));setSelected(null);pushLog(`${node.name} and attached pipelines removed.`);return}
    if(mode==='pipeline'){
      if(!pipelineFirst){setPipelineFirst(node.id);flash(`Choose a destination for ${node.name}`)}
      else if(pipelineFirst===node.id){setPipelineFirst(null)}
      else{const source=pipelineFirst;const edgeExists=edges.some(e=>(e.source===source&&e.target===node.id)||(e.source===node.id&&e.target===source));if(edgeExists){flash('A pipeline already connects these locations')}else{const id=`e${Date.now()}`;const edge={id,source,target:node.id,label:`P-${String(edges.length+1).padStart(2,'0')}`,capacity:35,status:'active' as EdgeStatus,isRerouted:false};setEdges(old=>[...old,edge]);setSelected({kind:'edge',id});setTab('inspector');pushLog(`New pipeline connected ${nodeById.get(source)?.name} to ${node.name}.`);flash('New pipeline online')}setPipelineFirst(null)}return;
    }
    setSelected({kind:'node',id:node.id});setTab('inspector');
  };
  const edgeClick=(ev:ReactPointerEvent<SVGElement>,edge:E)=>{ev.stopPropagation();if(mode==='delete'){setEdges(old=>old.filter(e=>e.id!==edge.id));setSelected(null);pushLog(`${edge.label} removed from network.`);return}setSelected({kind:'edge',id:edge.id});setTab('inspector')};
  const selectedNode=selected?.kind==='node'?nodeById.get(selected.id):undefined;
  const selectedEdge=selected?.kind==='edge'?edges.find(e=>e.id===selected.id):undefined;
  const routeEntries=Array.from(result.rerouted.entries()).filter(([id])=>nodeById.get(id)?.type==='neighbourhood');
  const routeLabel=(path:string[])=>path.map(id=>nodeById.get(id)?.name??id).join('  →  ');
  const nIcon=(n:N)=>typeMeta[n.type].Icon;
  const iconForState=(id:string)=>!result.paths.has(id)?'disconnected':result.rerouted.has(id)?'rerouted':result.affected.has(id)?'reduced':'supplied';
  const stateText=(state:string)=>state==='disconnected'?'No supply':state==='rerouted'?'Rerouted':state==='reduced'?'Reduced supply':'Supplied';
  const lineCoords=(e:E)=>{const a=nodeById.get(e.source),b=nodeById.get(e.target);if(!a||!b)return null;return {a,b,mx:(a.x+b.x)/2,my:(a.y+b.y)/2}};
  const getPath=(e:E)=>{const c=lineCoords(e);if(!c)return '';const dx=c.b.x-c.a.x,dy=c.b.y-c.a.y;const len=Math.hypot(dx,dy)||1;const ox=dy/len*5,oy=-dx/len*5;return `M ${c.a.x+ox} ${c.a.y+oy} L ${c.b.x+ox} ${c.b.y+oy}`};
  const reroutedEdgeIds=useMemo(()=>{const ids=new Set<string>();for(const path of result.rerouted.values())for(let i=1;i<path.length;i++){const edge=edges.find(e=>(e.source===path[i-1]&&e.target===path[i])||(e.target===path[i-1]&&e.source===path[i]));if(edge)ids.add(edge.id)}return ids},[result,edges]);
  const graphEdges=useMemo(()=>edges.map(edge=>({...edge,isRerouted:reroutedEdgeIds.has(edge.id)})),[edges,reroutedEdgeIds]);
  const highlightedEdges=useMemo(()=>{
    const path=hoverRoute?result.rerouted.get(hoverRoute):routeSource?result.rerouted.get(routeSource):null;
    if(!path)return new Set<string>();const out=new Set<string>();for(let i=1;i<path.length;i++){const e=edges.find(e=>(e.source===path[i-1]&&e.target===path[i])||(e.target===path[i-1]&&e.source===path[i]));if(e)out.add(e.id)}return out;
  },[hoverRoute,routeSource,result,edges]);

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Droplets size={22}/></div><div><div className="brand-title">Every Drop <span>Matters</span></div><div className="brand-sub">SMART WATER DISTRIBUTION NETWORK</div></div></div>
      <div className="top-divider"/>
      <div className="sdg-badge"><span className="sdg-icon"><Waves size={16}/></span><div><b>SDG 6</b><small>CLEAN WATER & SANITATION</small></div></div>
      <div className="top-spacer"/>
      <div className="demo-label"><Sparkles size={14}/> QUICK DEMO</div>
      <button className="demo-btn" onClick={()=>scenario('normal')}><span className="demo-dot green"/>Normal operations</button>
      <button className="demo-btn" onClick={()=>scenario('burst')}><span className="demo-dot amber"/>Main trunk burst</button>
      <button className="demo-btn" onClick={()=>scenario('outage')}><span className="demo-dot rose"/>Critical outage</button>
      <div className="live-indicator"><span/>LIVE</div>
    </header>
    <section className="metrics-row">
      <Metric icon={<LocateFixed size={17}/>} label="CONNECTED LOCATIONS" value={<>{connected}<span className="metric-muted"> / {nodes.length}</span></>} sub="reachable from source" tone="cyan"/>
      <Metric icon={<AlertTriangle size={17}/>} label="AFFECTED AREAS" value={badNeighborhoods.length.toString().padStart(2,'0')} sub="reduced or disconnected" tone={badNeighborhoods.length?'amber':'green'}/>
      <Metric icon={<Cable size={17}/>} label="DISRUPTED PIPES" value={unavailable.toString().padStart(2,'0')} sub="leak · blockage · service" tone={unavailable?'rose':'blue'}/>
      <Metric icon={<GitBranch size={17}/>} label="ALTERNATIVE ROUTES" value={routeEntries.length.toString().padStart(2,'0')} sub="backup flows active" tone={routeEntries.length?'violet':'blue'}/>
      <Metric icon={<ShieldCheck size={17}/>} label="NETWORK RELIABILITY" value={<>{reliability}<span className="metric-unit">%</span></>} sub="locations with a supply path" tone={reliability===100?'green':'amber'}/>
    </section>
    <main className="workspace">
      <section className="canvas-column">
        <div className="toolbar">
          <div className="mode-label"><SlidersHorizontal size={15}/> NETWORK EDITOR</div>
          <div className="mode-switch">
            <button className={mode==='inspect'?'mode-active':''} onClick={()=>{setMode('inspect');setPipelineFirst(null)}}><LocateFixed size={14}/>Inspect</button>
            <button className={mode==='location'?'mode-active':''} onClick={()=>setMode('location')}><Plus size={14}/>Add location</button>
            <button className={mode==='pipeline'?'mode-active':''} onClick={()=>{setMode('pipeline');setPipelineFirst(null)}}><Cable size={14}/>Add pipeline</button>
            <button className={mode==='delete'?'mode-delete':''} onClick={()=>setMode(mode==='delete'?'inspect':'delete')}><X size={14}/>Delete</button>
          </div>
          <div className="toolbar-spacer"/>
          <button className="quiet-btn" onClick={()=>{setEdges(old=>old.map(e=>({...e,status:'active'})));pushLog('All pipelines repaired.');flash('All pipes repaired')}}><Wrench size={14}/>Repair all</button>
          <button className="icon-btn" title="Reset default city" onClick={reset}><RotateCcw size={15}/></button>
        </div>
        {mode==='location'&&<div className="action-strip"><span className="strip-symbol"><Plus size={15}/></span><div className="location-inputs"><b>Place a new location</b><select value={newType} onChange={e=>setNewType(e.target.value as NodeType)}>{Object.entries(typeMeta).map(([key,val])=><option key={key} value={key}>{val.label}</option>)}</select><input value={newName} onChange={e=>setNewName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&flash('Click an open spot on the map to place it')} placeholder="Location name"/></div><span className="strip-hint">Then click anywhere on map</span><button className="icon-btn" onClick={()=>setMode('inspect')}><X size={15}/></button></div>}
        {mode==='pipeline'&&<div className="action-strip"><span className="strip-symbol"><Cable size={15}/></span><b>{pipelineFirst?`Now select destination · ${nodeById.get(pipelineFirst)?.name}`:'Select a source location on the map'}</b><span className="strip-hint">Connect two locations with a new active pipeline</span>{pipelineFirst&&<button className="quiet-btn" onClick={()=>setPipelineFirst(null)}>Cancel</button>}</div>}
        {mode==='delete'&&<div className="action-strip danger-strip"><span className="strip-symbol"><X size={15}/></span><b>Delete mode enabled</b><span className="strip-hint">Select a node or pipeline to remove it from the network</span><button className="quiet-btn" onClick={()=>setMode('inspect')}>Done</button></div>}
        <div className="map-card">
          <div className="map-header"><div><div className="map-title">CITY DISTRIBUTION GRID</div><div className="map-caption">Central district · Live network topology</div></div><div className="map-actions"><span className="canvas-coord"><span className="pulse-small"/>SYSTEM ONLINE</span><div className="zoom-controls"><button onClick={()=>setZoom(z=>Math.min(z+0.12,1.6))}><Plus size={14}/></button><span>{Math.round(zoom*100)}%</span><button onClick={()=>setZoom(z=>Math.max(z-0.12,.7))}><Minus size={14}/></button><button onClick={()=>setZoom(1)} title="Reset zoom"><RotateCcw size={13}/></button></div></div></div>
          <div className="svg-wrap">
            <svg ref={svgRef} className={`network-svg ${mode==='location'?'place-cursor':''} ${mode==='delete'?'delete-cursor':''}`} viewBox="0 0 1160 700" onPointerDown={canvasClick}>
              <defs>
                <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1d3040" strokeWidth="0.55" opacity=".62"/></pattern>
                <pattern id="gridBig" width="160" height="160" patternUnits="userSpaceOnUse"><rect width="160" height="160" fill="url(#grid)"/><path d="M 160 0 L 0 0 0 160" fill="none" stroke="#284051" strokeWidth=".8" opacity=".45"/></pattern>
                <filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
                <marker id="arrowCyan" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#57d7ff"/></marker>
              </defs>
              <rect width="1160" height="700" fill="url(#gridBig)"/>
              <g transform={`translate(28 24) scale(${zoom})`}>
                <text className="zone-label" x="40" y="40">SOURCE & TREATMENT</text><text className="zone-label" x="495" y="40">STORAGE NETWORK</text><text className="zone-label" x="800" y="40">SERVICE AREAS</text>
                <path className="zone-rule" d="M40 52H405M495 52H700M800 52H1120"/>
                {graphEdges.map(edge=>{const c=lineCoords(edge);if(!c)return null;const path=getPath(edge);const selectedEdge=selected?.kind==='edge'&&selected.id===edge.id;const rerouted=edge.isRerouted||highlightedEdges.has(edge.id)||Array.from(result.rerouted.values()).some(p=>p.slice(1).some((id,i)=>{const a=p[i];return (edge.source===a&&edge.target===id)||(edge.target===a&&edge.source===id)}));const flowing=flowEdges.has(edge.id)&&edge.status!=='blocked'&&edge.status!=='maintenance';const status=statusMeta[edge.status];const reverse=flowEdges.get(edge.id)===false;const flowPath=reverse?getPath({...edge,source:edge.target,target:edge.source}):path;return <g key={edge.id} className="edge-group">
                    <path d={path} className="edge-hit" onPointerDown={ev=>{ev.stopPropagation();edgeClick(ev,edge)}}/>
                    <path d={path} fill="none" stroke={selectedEdge?'#e2f7ff':rerouted?'#9f8cff':status.color} strokeWidth={selectedEdge?4:rerouted?3.3:edge.status==='active'?2.5:3} strokeDasharray={edge.status==='active'?(rerouted?'8 5':'none'):edge.status==='leaking'?'7 5':edge.status==='maintenance'?'3 5':'none'} opacity={edge.status==='active'?.75:.92} className={`${flowing?'flow-line':''} ${edge.status==='leaking'?'leak-line':''} ${rerouted?'reroute-line':''}`}/>
                    {flowing&&<path d={flowPath} className="flow-pulse" strokeDasharray="2 13" markerEnd="url(#arrowCyan)"/>}
                    {edge.status==='blocked'&&<g transform={`translate(${c.mx},${c.my})`} className="pipe-state-mark"><circle r="9" fill="#321c2b" stroke="#fb7185"/><path d="M-3 -3L3 3M3 -3L-3 3" stroke="#fb7185" strokeWidth="2"/></g>}
                    {edge.status==='leaking'&&<g transform={`translate(${c.mx},${c.my})`} className="pipe-state-mark"><path d="M0 -9C-1 -5 -5 -2 -5 2a5 5 0 0 0 10 0C5 -2 1 -5 0 -9Z" fill="#3c2e12" stroke="#fbbf24"/><circle r="1.3" cy="1" fill="#fbbf24"/></g>}
                    {edge.status==='maintenance'&&<g transform={`translate(${c.mx},${c.my})`} className="pipe-state-mark"><circle r="9" fill="#202e3d" stroke="#94a3b8"/><path d="M-3 3L3 -3M-4 -3l2-2 2 2-2 2Z" fill="none" stroke="#cbd5e1" strokeWidth="1.3"/></g>}
                    <g className="pipe-label" transform={`translate(${c.mx+8},${c.my-9})`}><rect x="-20" y="-9" width="40" height="17" rx="5"/><text textAnchor="middle" y="3">{edge.label}</text></g>
                    {rerouted&&<g className="reroute-pill" transform={`translate(${c.mx},${c.my+17})`}><rect x="-31" y="-8" width="62" height="15" rx="6"/><text textAnchor="middle" y="2.5">BACKUP FLOW</text></g>}
                    <title>{`${edge.label}: ${status.label} · ${edge.capacity} ML/day`}</title>
                  </g>})}
                {nodes.map(node=>{const meta=typeMeta[node.type],Icon=nIcon(node),state=iconForState(node.id),picked=selected?.kind==='node'&&selected.id===node.id,isFirst=pipelineFirst===node.id;const color=state==='disconnected'?'#fb7185':state==='rerouted'?'#a78bfa':state==='reduced'?'#fbbf24':node.type==='neighbourhood'?'#34d399':meta.color;return <g key={node.id} transform={`translate(${node.x},${node.y})`} className={`node-group state-${state} ${picked?'node-selected':''} ${isFirst?'node-first':''}`} onPointerDown={ev=>{ev.stopPropagation();if(mode==='inspect'||mode==='location'){(ev.currentTarget as SVGGElement).setPointerCapture(ev.pointerId);setDragId(node.id)}nodeClick(ev,node)}} onPointerMove={ev=>{if(dragId===node.id&&mode==='inspect'){const p=svgPoint(ev);setNodes(old=>old.map(n=>n.id===node.id?{...n,x:Math.max(42,Math.min(1090,p.x)),y:Math.max(62,Math.min(655,p.y))}:n))}}} onPointerUp={ev=>{if(dragId===node.id){setDragId(null);ev.stopPropagation()}}}>
                    <circle className="node-halo" r="30" stroke={color}/>{node.type==='treatment'?<rect className="node-disc" x="-22" y="-17" width="44" height="34" rx="9" fill={meta.fill} stroke={color}/>:node.type==='tank'?<rect className="node-disc tank-shape" x="-16" y="-16" width="32" height="32" rx="5" fill={meta.fill} stroke={color}/>:<circle className="node-disc" r="21" fill={meta.fill} stroke={color}/>}<foreignObject x="-10" y="-10" width="20" height="20" className="node-icon"><div className="icon-foreign" style={{color}}><Icon size={18} strokeWidth={1.9}/></div></foreignObject>
                    {(state==='disconnected'||state==='reduced')&&<g className="node-alert" transform="translate(16,-18)"><circle r="8" fill={state==='disconnected'?'#fb7185':'#fbbf24'}/><text y="3" textAnchor="middle">!</text></g>}
                    {state==='rerouted'&&<g className="node-alert rerouted-alert" transform="translate(16,-18)"><circle r="8" fill="#9f8cff"/><path d="M-3 0h6M0-3l3 3-3 3" fill="none" stroke="#0b1120" strokeWidth="1.5"/></g>}
                    <text className="node-name" textAnchor="middle" y="43">{node.name}</text><text className={`node-status status-${state}`} textAnchor="middle" y="58">{state==='disconnected'?'NO SUPPLY':state==='rerouted'?'REROUTED':state==='reduced'?'LOW PRESSURE':node.type==='reservoir'?'SOURCE ONLINE':'SUPPLIED'}</text>
                    {isFirst&&<text className="source-indicator" textAnchor="middle" y="-34">SOURCE</text>}
                  </g>})}
              </g>
            </svg>
            {mode==='location'&&<div className="map-tip"><Plus size={13}/> Click map to place <b>{newName||typeMeta[newType].label}</b></div>}
          </div>
          <div className="map-footer"><div className="legend-group"><span className="legend-title">MAP KEY</span>{Object.entries(typeMeta).map(([key,val])=><span className="legend-item" key={key}><i className="legend-shape" style={{background:val.color}}/>{val.label}</span>)}</div><div className="line-legend"><span><i className="line-sample active-sample"/>Active flow</span><span><i className="line-sample leak-sample"/>Leaking</span><span><i className="line-sample block-sample"/>Blocked / service</span></div></div>
        </div>
        <div className="under-map"><div><Activity size={14}/><span>Flow direction calculated from the reservoir using weighted shortest-path traversal.</span></div><span>{nodes.length} vertices <b>·</b> {edges.length} pipelines <b>·</b> BFS order {result.order.length}/{nodes.length}</span></div>
      </section>
      <aside className="sidebar">
        <div className="side-tabs"><button className={tab==='summary'?'tab-active':''} onClick={()=>setTab('summary')}><Activity size={15}/>Live summary</button><button className={tab==='inspector'?'tab-active':''} onClick={()=>setTab('inspector')}><SlidersHorizontal size={15}/>Inspector</button><button className={tab==='graph'?'tab-active':''} onClick={()=>setTab('graph')}><GitBranch size={15}/>Graph data</button></div>
        <div className="side-content scrollbar">
          {tab==='summary'&&<>
            <div className="side-section-head"><div><span className="eyebrow">NETWORK HEALTH</span><h2>Live overview</h2></div><span className={`overall-pill ${reliability===100?'pill-good':'pill-warn'}`}><i/>{reliability===100?'Stable':'Attention'}</span></div>
            <div className="reliability-card"><div className="reliability-top"><div><span className="small-label">SUPPLY RELIABILITY</span><div className="reliability-number">{reliability}<span>%</span></div></div><div className="reliability-orb"><Gauge size={25}/></div></div><div className="meter"><i style={{width:`${reliability}%`}}/></div><div className="meter-foot"><span>{connected} of {nodes.length} locations reachable</span><span>{reliability===100?'Optimal':'Monitoring'}</span></div></div>
            <div className="section-title-row"><h3>AFFECTED LOCATIONS</h3><span className={badNeighborhoods.length?'count-alert':'count-neutral'}>{badNeighborhoods.length}</span></div>
            {badNeighborhoods.length? <div className="affected-list">{badNeighborhoods.map(n=>{const state=iconForState(n.id);return <button className={`affected-row affected-${state}`} key={n.id} onClick={()=>{setSelected({kind:'node',id:n.id});setTab('inspector')}}><span className="affected-icon">{state==='disconnected'?<X size={14}/>:<AlertTriangle size={14}/>}</span><span className="affected-name"><b>{n.name}</b><small>{state==='disconnected'?'Isolated — no available route':state==='reduced'?'Supply degraded through a leak':'Supplied via backup route'}</small></span><span className="affected-state">{stateText(state)}</span><ArrowUpRight size={14} className="row-arrow"/></button>})}</div>:<div className="empty-state"><ShieldCheck size={17}/>All neighbourhoods are receiving normal supply.</div>}
            <div className="section-title-row route-head"><h3>ALTERNATIVE ROUTES FOUND</h3><span className="count-violet">{routeEntries.length}</span></div>
            {routeEntries.length? <div className="route-list">{routeEntries.map(([id,path])=><button className={`route-card ${hoverRoute===id||routeSource===id?'route-highlight':''}`} key={id} onMouseEnter={()=>setHoverRoute(id)} onMouseLeave={()=>setHoverRoute(null)} onClick={()=>setRouteSource(routeSource===id?null:id)}><div className="route-top"><span className="route-mark"><GitBranch size={13}/></span><b>{nodeById.get(id)?.name}</b><span className="backup-chip">REROUTED</span></div><p>{routeLabel(path)}</p><span className="trace-hint">{routeSource===id?'PATH PINNED · CLICK TO CLEAR':'HOVER TO TRACE ROUTE'}</span></button>)}</div>:<div className="route-empty"><GitBranch size={16}/><span>No backup paths active.<small>Disrupt a trunk pipeline to see live rerouting.</small></span></div>}
            <div className="section-title-row event-head"><h3>NETWORK ACTIVITY</h3><span className="live-mini"><i/>LIVE</span></div><div className="event-list">{eventLog.slice(0,4).map((item,i)=><div className="event-item" key={`${item}-${i}`}><span className="event-dot"/><span>{item}</span><time>{i===0?'NOW':`${i+1}M`}</time></div>)}</div>
          </>}
          {tab==='inspector'&&<>
            <div className="side-section-head"><div><span className="eyebrow">SELECTION DETAILS</span><h2>Inspector</h2></div><span className="inspector-icon"><SlidersHorizontal size={17}/></span></div>
            {selectedNode?<><div className="selected-card"><div className="selected-mark" style={{color:typeMeta[selectedNode.type].color,background:typeMeta[selectedNode.type].fill}}>{(()=>{const I=typeMeta[selectedNode.type].Icon;return <I size={20}/>})()}</div><div><b>{selectedNode.name}</b><small>{typeMeta[selectedNode.type].label} · {stateText(iconForState(selectedNode.id))}</small></div><button className="clear-select" onClick={()=>setSelected(null)}><X size={14}/></button></div><div className="inspector-block"><div className="section-title-row"><h3>SUPPLY ROUTE</h3></div>{result.paths.has(selectedNode.id)?<div className="route-detail">{routeLabel(result.paths.get(selectedNode.id)!)}</div>:<div className="isolation-note"><AlertTriangle size={16}/><span>No active route from the Central Reservoir. Repair a pipe or add a connection.</span></div>}<div className="detail-line"><span>Node ID</span><b>{selectedNode.id}</b></div><div className="detail-line"><span>Current status</span><b className={`text-${iconForState(selectedNode.id)}`}>{stateText(iconForState(selectedNode.id))}</b></div></div><button className="danger-outline full-width" onClick={()=>{setNodes(old=>old.filter(n=>n.id!==selectedNode.id));setEdges(old=>old.filter(e=>e.source!==selectedNode.id&&e.target!==selectedNode.id));setSelected(null);pushLog(`${selectedNode.name} removed from the network.`)}}><X size={14}/>Remove location</button></>:selectedEdge?<><div className="selected-card"><div className="selected-mark pipe-mark"><Cable size={19}/></div><div><b>{selectedEdge.label}</b><small>Pipeline · {selectedEdge.capacity} ML/day capacity</small></div><span className={`status-chip chip-${selectedEdge.status}`}><i/>{statusMeta[selectedEdge.status].label}</span></div><div className="pipe-route"><span>{nodeById.get(selectedEdge.source)?.name??'Missing node'}</span><ArrowRightIcon/><span>{nodeById.get(selectedEdge.target)?.name??'Missing node'}</span></div><div className="inspector-block"><div className="section-title-row"><h3>PIPELINE CONTROLS</h3><span className="eyebrow">SET STATUS</span></div><div className="control-grid">{(['active','leaking','blocked','maintenance'] as EdgeStatus[]).map(status=><button key={status} className={`control-option control-${status} ${selectedEdge.status===status?'control-selected':''}`} onClick={()=>updateEdge(selectedEdge.id,status)}>{status==='active'?<Check size={15}/>:status==='leaking'?<Droplets size={15}/>:status==='blocked'?<X size={15}/>:<Wrench size={15}/>}<span>{status==='active'?'Restore / repair':status==='leaking'?'Simulate leak':status==='blocked'?'Simulate blockage':'Maintenance'}</span>{selectedEdge.status===status&&<i className="control-check"><Check size={11}/></i>}</button>)}</div><div className="status-explain"><b>{statusMeta[selectedEdge.status].label} pipeline</b><p>{selectedEdge.status==='active'?'Carrying normal flow. Water direction follows the computed supply tree.':selectedEdge.status==='leaking'?'Reduced throughput. The routing engine will prefer clean pipes; sole-route locations get reduced supply.':selectedEdge.status==='blocked'?'No flow. The pipeline is excluded from route traversal.':'No flow while scheduled maintenance is in progress.'}</p></div></div><button className="danger-outline full-width" onClick={()=>{setEdges(old=>old.filter(e=>e.id!==selectedEdge.id));setSelected(null);pushLog(`${selectedEdge.label} removed from the network.`)}}><X size={14}/>Remove pipeline</button></>:<div className="inspector-placeholder"><div className="placeholder-icon"><CircleHelp size={22}/></div><b>Nothing selected yet</b><p>Click a pipeline to change its status, or select a location to inspect its supply route.</p><button className="quiet-btn" onClick={()=>setTab('summary')}>View network summary</button></div>}
          </>}
          {tab==='graph'&&<>
            <div className="side-section-head"><div><span className="eyebrow">COMPUTER SCIENCE VIEW</span><h2>Graph structure</h2></div><span className="inspector-icon"><Layers3 size={17}/></span></div>
            <div className="graph-stats"><div><b>{nodes.length}</b><small>VERTICES</small></div><div><b>{edges.length}</b><small>EDGES</small></div><div><b>{connected}</b><small>REACHABLE</small></div></div>
            <div className="algorithm-note"><span><Zap size={15}/></span><div><b>Weighted shortest path</b><small>Active = 1 · Leaking = 10 · Blocked / maintenance = ∞</small></div></div>
            <div className="section-title-row adjacency-heading"><h3>ADJACENCY LIST</h3><span className="eyebrow">UNDIRECTED · WEIGHTED</span></div>
            <div className="adjacency-list">{nodes.map(node=>{const links=edges.filter(e=>e.source===node.id||e.target===node.id);return <div className="adjacency-row" key={node.id}><div className="adj-node"><span style={{background:typeMeta[node.type].color}}/>{node.name}</div><div className="adj-neighbors">{links.length?links.map(e=>{const other=e.source===node.id?e.target:e.source;return <span className={`adj-edge ${e.status}`} key={e.id} title={`${e.label} · ${statusMeta[e.status].label}`}>{nodeById.get(other)?.name??other}<i>{e.status==='active'?'1':e.status==='leaking'?'10':'∞'}</i></span>}):<em>no connections</em>}</div></div>})}</div>
            <div className="section-title-row traversal-heading"><h3>TRAVERSAL FROM SOURCE</h3><span className="eyebrow">BFS REACHABILITY</span></div><div className="bfs-order">{result.order.map((id,i)=><span key={id} className={i===0?'bfs-source':''}><i>{String(i+1).padStart(2,'0')}</i>{nodeById.get(id)?.name??id}</span>)}</div>
            {result.order.length<nodes.length&&<div className="disconnected-box"><AlertTriangle size={15}/><span>Unreachable vertices: {nodes.filter(n=>!result.paths.has(n.id)).map(n=>n.name).join(', ')}</span></div>}
          </>}
        </div>
        <div className="sidebar-foot"><span>EVERY DROP MATTERS</span><span>LOCAL SIMULATION <i/></span></div>
      </aside>
    </main>
    {toast&&<div className="toast"><span><Check size={14}/></span>{toast}</div>}
  </div>;
}
function Metric({icon,label,value,sub,tone}:{icon:React.ReactNode;label:string;value:React.ReactNode;sub:string;tone:string}){return <div className={`metric metric-${tone}`}><div className="metric-icon">{icon}</div><div className="metric-copy"><span>{label}</span><strong>{value}</strong><small>{sub}</small></div><div className="metric-accent"/> </div>}
function ArrowRightIcon(){return <ArrowLeftRight size={15} className="pipe-direction"/>}
export default App;
