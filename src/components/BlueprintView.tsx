import { useState } from 'react';
import { Database, Factory, Home, Droplets, X, AlertTriangle } from 'lucide-react';
import type { EditorMode, NetworkAnalysis, Pipeline, WaterGraph } from '../lib/types';

interface Props {
  graph: WaterGraph; analysis: NetworkAnalysis; mode: EditorMode; selectedNodeId?: string; selectedEdgeId?: string; highlightedRoute?: string[]; bypass?: {sourceId:string;targetId:string}|null; bridgeIds?:Set<string>;
  onSelectNode:(id:string)=>void;onSelectEdge:(id:string)=>void;onPlace:(x:number,y:number)=>void;onMove:(id:string,x:number,y:number)=>void;
}
const colorOf=(type:string)=>type==='reservoir'?'#38bdf8':type==='treatment'?'#2dd4bf':type==='tank'?'#818cf8':'#34d399';
const stateColor=(state:string)=>state==='disconnected'?'#f43f5e':state==='reduced'?'#f59e0b':state==='rerouted'?'#a855f7':'#10b981';
export default function BlueprintView({graph,analysis,mode,selectedNodeId,selectedEdgeId,highlightedRoute,bypass,bridgeIds,onSelectNode,onSelectEdge,onPlace,onMove}:Props){
  const [dragId,setDragId]=useState<string|null>(null);
  const [dragOffset,setDragOffset]=useState({x:0,y:0});
  const [pointer,setPointer]=useState<{x:number;y:number}|null>(null);
  const screenPoint=(event:React.PointerEvent<SVGElement>)=>{const svg=(event.currentTarget as SVGElement).ownerSVGElement??event.currentTarget;const rect=svg.getBoundingClientRect();return{x:((event.clientX-rect.left)/rect.width)*1000,y:((event.clientY-rect.top)/rect.height)*620}};
  const related=(edge:Pipeline)=>highlightedRoute?.some((id,i)=>i>0&&((highlightedRoute[i-1]===edge.source&&id===edge.target)||(highlightedRoute[i-1]===edge.target&&id===edge.source)))??false;
  const point=(id:string)=>graph.nodes.find(n=>n.id===id);
  const pathFor=(edge:Pipeline)=>{const a=point(edge.source),b=point(edge.target);return a&&b?`M ${a.x} ${a.y} L ${b.x} ${b.y}`:''};
  const onCanvas=(event:React.PointerEvent<SVGSVGElement>)=>{if(dragId)return;if(mode==='location'){const p=screenPoint(event);onPlace(p.x,p.y)}};
  return <div className={`blueprint-wrap editor-${mode}`}>
    <svg viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid meet" onPointerDown={onCanvas} onPointerMove={event=>{if(!dragId)return;const p=screenPoint(event);onMove(dragId,p.x-dragOffset.x,p.y-dragOffset.y)}} onPointerUp={()=>setDragId(null)}>
      <defs><pattern id="bp-grid" width="28" height="28" patternUnits="userSpaceOnUse"><path d="M28 0H0V28" fill="none" stroke="#1f3347" strokeWidth=".65"/></pattern><pattern id="bp-grid-lg" width="140" height="140" patternUnits="userSpaceOnUse"><rect width="140" height="140" fill="url(#bp-grid)"/><path d="M140 0H0V140" fill="none" stroke="#32475a" strokeWidth=".8"/></pattern><filter id="bp-glow"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><marker id="bp-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#a855f7"/></marker><marker id="bp-arrow-cyan" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#67e8f9"/></marker><marker id="bp-arrow-amber" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#fbbf24"/></marker></defs>
      <rect width="1000" height="620" fill="url(#bp-grid-lg)"/>
      <path d="M45 58H290M360 58H660M715 58H960" stroke="#2d4659" strokeDasharray="3 6"/><text x="46" y="48" className="bp-zone">SOURCE & PURIFICATION</text><text x="362" y="48" className="bp-zone">ELEVATED STORAGE</text><text x="717" y="48" className="bp-zone">SERVICE DISTRICTS</text>
      {graph.edges.map(edge=>{
        const a=point(edge.source),b=point(edge.target);if(!a||!b)return null;const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;const activePath=analysis.parents.get(edge.source)===edge.target||analysis.parents.get(edge.target)===edge.source;const reroute=analysis.reroutedPaths.size>0&&Array.from(analysis.reroutedPaths.values()).some(route=>route.some((id,i)=>i>0&&((route[i-1]===edge.source&&id===edge.target)||(route[i-1]===edge.target&&id===edge.source))));const highlighted=related(edge);const dim=Boolean(highlightedRoute?.length&&!highlighted);const color=edge.status==='leaking'?'#f59e0b':edge.status==='blocked'?'#f43f5e':edge.status==='maintenance'?'#94a3b8':analysis.overloadedEdges.has(edge.id)?'#fb923c':reroute?'#a855f7':'#06b6d4';const selected=selectedEdgeId===edge.id;const reverse=analysis.parents.get(edge.source)===edge.target;const flowPath=reverse?`M ${b.x} ${b.y} L ${a.x} ${a.y}`:pathFor(edge);
        return <g key={edge.id} opacity={dim ? .15 : 1} className="bp-edge">
          <path d={pathFor(edge)} className="bp-hit" onPointerDown={e=>{e.stopPropagation();onSelectEdge(edge.id)}}/>
          <path d={pathFor(edge)} fill="none" stroke={color} strokeWidth={selected?4:reroute||highlighted?3.3:2.1} strokeDasharray={edge.status==='leaking'?'8 6':edge.status==='maintenance'?'3 5':reroute?'7 6':undefined} className={edge.status==='leaking'?'bp-leak':''} markerEnd={reroute?'url(#bp-arrow)':undefined}/>{activePath&&(edge.status==='active'||edge.status==='leaking')&&<path d={flowPath} fill="none" stroke={reroute?'#e6c8ff':edge.status==='leaking'?'#ffe08a':'#b5f7ff'} strokeWidth="1.7" className="bp-flow" markerEnd={reroute?'url(#bp-arrow)':edge.status==='leaking'?'url(#bp-arrow-amber)':'url(#bp-arrow-cyan)'}/>}
          {edge.status==='blocked'&&<g transform={`translate(${mx},${my})`}><circle r="9" fill="#351b29" stroke="#fb7185"/><path d="M-3-3L3 3M3-3L-3 3" stroke="#fb7185" strokeWidth="2"/></g>}
          {edge.status==='leaking'&&<g transform={`translate(${mx},${my})`}><circle r="9" fill="#3b2b12" stroke="#fbbf24"/><path d="M0-5C-1-2-4 0-4 2a4 4 0 0 0 8 0C4 0 1-2 0-5Z" fill="#fbbf24"/></g>}
          {edge.status!=='blocked'&&edge.status!=='leaking'&&<g className="bp-valve" transform={`translate(${mx},${my})`} onPointerDown={e=>{e.stopPropagation();onSelectEdge(edge.id)}}><circle r="9" fill="#0d1b2b" stroke={selected?'#e0fbff':color} strokeWidth="1.5"/><circle r="3.3" fill={color}/><path d="M0-6V6M-6 0H6" stroke={color} strokeWidth="1"/></g>}
          <g className="bp-label" transform={`translate(${mx+8},${my-10})`}><rect x="-19" y="-8" width="38" height="15" rx="4"/><text textAnchor="middle" y="2.5">{edge.label}</text></g>
          {bridgeIds?.has(edge.id)&&<g transform={`translate(${mx},${my-20})`} className="bp-hazard"><path d="M0-8L8 7H-8Z" fill="#facc15"/><text y="4" textAnchor="middle">!</text></g>}
        </g>})}
      {bypass&&(()=>{const a=point(bypass.sourceId),b=point(bypass.targetId);if(!a||!b)return null;const midX=(a.x+b.x)/2,midY=(a.y+b.y)/2-58;return <g className="bp-bypass"><path d={`M${a.x} ${a.y} Q${midX} ${midY} ${b.x} ${b.y}`} fill="none" stroke="#10b981" strokeWidth="3" strokeDasharray="9 7"/><text x={midX} y={midY-8} textAnchor="middle">EMERGENCY BYPASS PREVIEW</text></g>})()}
      {graph.nodes.map(node=>{const state=analysis.states.get(node.id)??'healthy';const color=stateColor(state);const picked=selectedNodeId===node.id;const Icon=node.type==='reservoir'?Droplets:node.type==='treatment'?Factory:node.type==='tank'?Database:Home;return <g key={node.id} transform={`translate(${node.x},${node.y})`} className={`bp-node bp-${state}`} opacity={highlightedRoute?.length && !highlightedRoute.includes(node.id) ? 0.2 : 1} onPointerDown={event=>{event.stopPropagation();if(mode==='pipeline'){onSelectNode(node.id);return}if(mode==='inspect'){const p=screenPoint(event as unknown as React.PointerEvent<SVGSVGElement>);setDragOffset({x:p.x-node.x,y:p.y-node.y});setDragId(node.id);event.currentTarget.setPointerCapture(event.pointerId)}onSelectNode(node.id)}}>
          <circle r="31" className="bp-halo" stroke={color}/>{node.type==='treatment'?<rect x="-22" y="-19" width="44" height="38" rx="9" fill="#102536" stroke={color} strokeWidth="1.7"/>:node.type==='tank'?<rect x="-18" y="-18" width="36" height="36" rx="5" fill="#102536" stroke={color} strokeWidth="1.7" transform="rotate(45)"/>:<circle r="22" fill="#102536" stroke={color} strokeWidth="1.7"/>}
          <foreignObject x="-10" y="-10" width="20" height="20"><div className="bp-icon" style={{color}}><Icon size={18}/></div></foreignObject>
          <text y="41" textAnchor="middle" className="bp-node-title">{node.name}</text>
          <text y="55" textAnchor="middle" className="bp-node-state" fill={color}>{state==='disconnected'?'NO WATER':state==='reduced'?'LOW PRESSURE':state==='rerouted'?'REROUTED':'SUPPLIED'}</text>
          {node.type==='neighbourhood'&&<text y="69" textAnchor="middle" className="bp-demand">{node.population?.toLocaleString()} RES · {node.demand} L/S</text>}
          {picked&&<circle r="35" fill="none" stroke="#efffff" strokeWidth="1" strokeDasharray="3 4"/>}
        </g>})}
      {pointer&&mode==='location'&&<circle cx={pointer.x} cy={pointer.y} r="16" fill="none" stroke="#10b981" strokeDasharray="4 4"/>}
    </svg>
    <div className="blueprint-legend"><span><i className="lg-source"/>Source / treatment</span><span><i className="lg-storage"/>Storage</span><span><i className="lg-healthy"/>Supplied</span><span><i className="lg-leak"/>Leak / outage</span><span><i className="lg-violet"/>Backup route</span></div>
  </div>
}
