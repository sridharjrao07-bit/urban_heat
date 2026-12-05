import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { BypassSuggestion, CameraMode, EditorMode, NetworkAnalysis, Pipeline, WaterGraph } from '../model/types';

export interface WaterCity3DProps {
  graph: WaterGraph;
  analysis: NetworkAnalysis;
  cameraMode: CameraMode;
  editorMode: EditorMode;
  theme: 'day' | 'night';
  xrayLevel: number;
  selectedNodeId?: string;
  selectedEdgeId?: string;
  highlightedRoute?: string[];
  bypass?: BypassSuggestion | null;
  bridgeIds?: Set<string>;
  traversalNodeId?: string | null;
  showLabels: boolean;
  onSelectNode: (id: string) => void;
  onSelectEdge: (id: string) => void;
  onPlace: (x: number, y: number) => void;
  onMove: (id: string, x: number, y: number) => void;
  onHover: (kind: 'node' | 'edge' | null) => void;
}

type Clickable = THREE.Object3D & { userData: { pick?: 'node' | 'edge' | 'ground'; id?: string } };
type ParticleFlight = { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; offset: number; speed: number; edgeId:string };
type LeakDrop = { mesh: THREE.Mesh; center: THREE.Vector3; phase: number; velocity: number; edgeId:string };
type EdgeVisual = {aId:string;bId:string;pipe:THREE.Mesh;trench:THREE.Mesh;collider:THREE.Mesh;road:THREE.Mesh;markings:THREE.Mesh[];valve:THREE.Group;label:THREE.Sprite;rerouteLabel?:THREE.Sprite;lights:Array<{t:number;post:THREE.Mesh;lamp:THREE.Mesh}>};
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const mapPoint = (x: number, y: number, height = 0) => new THREE.Vector3((x - 500) / 45, height, (y - 310) / 45);
const mat = (color: string | number, roughness = .48, options: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...options });

function makeLabel(text: string, color: string, theme: 'day' | 'night') {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 92;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = theme === 'night' ? 'rgba(5,13,27,.85)' : 'rgba(11,27,39,.82)';
  ctx.beginPath(); ctx.roundRect(5, 7, 502, 78, 20); ctx.fill();
  ctx.strokeStyle = `${color}88`; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = color; ctx.font = '600 28px ui-monospace, SFMono-Regular, Menlo, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text.toUpperCase(), 256, 46);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(3.35, .6, 1); return sprite;
}
function disposeGroup(group: THREE.Group) {
  group.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((material) => { const anyMaterial = material as THREE.Material & { map?: THREE.Texture }; anyMaterial.map?.dispose(); material.dispose(); });
    }
  });
  group.clear();
}
function cylinderBetween(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3) {
  const delta = new THREE.Vector3().subVectors(to, from);
  mesh.position.copy(from).add(to).multiplyScalar(.5);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, delta.clone().normalize());
  mesh.scale.set(1, delta.length(), 1);
}

export default function WaterCity3D({ graph, analysis, cameraMode, editorMode, theme, xrayLevel, selectedNodeId, selectedEdgeId, highlightedRoute, bypass, bridgeIds, traversalNodeId, showLabels, onSelectNode, onSelectEdge, onPlace, onMove, onHover }: WaterCity3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const coordinateSignature=graph.nodes.map(node=>`${node.id}:${node.x.toFixed(1)},${node.y.toFixed(1)}`).join('|');
  const cameraSignature=cameraMode==='street'?`street:${selectedNodeId??''}:${selectedEdgeId??''}:${coordinateSignature}`:cameraMode;
  const visualSignature=JSON.stringify({nodes:graph.nodes.map(node=>[node.id,node.type,analysis.states.get(node.id)]),edges:graph.edges.map(edge=>[edge.id,edge.source,edge.target,edge.status,edge.capacity,analysis.edgeLoads.get(edge.id),analysis.overloadedEdges.has(edge.id),analysis.reroutedPaths.size]),parents:Array.from(analysis.parents.entries()),reroutes:Array.from(analysis.reroutedPaths.keys()),bridges:Array.from(bridgeIds??[]),selectedNodeId,selectedEdgeId,theme,showLabels,bypass,highlightedRoute,xrayLevel,bypassCoordinates:bypass?coordinateSignature:null});
  const runtime = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; content: THREE.Group; raycaster: THREE.Raycaster; pointer: THREE.Vector2; clickable: Clickable[]; flights: ParticleFlight[]; leaks: LeakDrop[]; rings: Array<{ mesh: THREE.Mesh; phase: number }>; traversalRings:Map<string,THREE.Mesh>; rotators:THREE.Object3D[]; goal: THREE.Vector3; targetFocus: THREE.Vector3; cameraTransition:boolean; theme: 'day'|'night'; raf: number; ground: THREE.Mesh; draggingNodeId: string|null; nodeGroups:Map<string,THREE.Group>; edgeVisuals:Map<string,EdgeVisual> } | null>(null);
  const interaction = useRef({editorMode,onSelectNode,onSelectEdge,onPlace,onMove,onHover});
  interaction.current = {editorMode,onSelectNode,onSelectEdge,onPlace,onMove,onHover};

  useEffect(() => {
    const host = hostRef.current; if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' }); }
    catch { host.innerHTML = '<div class="webgl-fallback">3D rendering is not available in this browser. Switch to 2D Blueprint to continue operating the network.</div>'; return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7)); renderer.setSize(host.clientWidth, host.clientHeight); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.18;
    renderer.domElement.className = 'city-renderer'; renderer.domElement.setAttribute('aria-label', 'Interactive 3D water distribution city'); host.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#071321'); scene.fog = new THREE.FogExp2('#071321', .018);
    const camera = new THREE.PerspectiveCamera(43, host.clientWidth / host.clientHeight, .1, 180); camera.position.set(16, 17, 20);
    const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = .065; controls.maxPolarAngle = Math.PI * .48; controls.minDistance = 5; controls.maxDistance = 42; controls.target.set(0, 0, 0);
    const ambient = new THREE.HemisphereLight('#d8f5ff', '#293244', 2.1); scene.add(ambient);
    const key = new THREE.DirectionalLight('#fff1d8', 3.3); key.position.set(-7, 16, 8); key.castShadow = false; scene.add(key);
    const cool = new THREE.DirectionalLight('#43d8f3', 1.35); cool.position.set(10, 9, -11); scene.add(cool);
    const content = new THREE.Group(); scene.add(content);
    const raycaster = new THREE.Raycaster(); raycaster.params.Line = { threshold: .35 };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 28), mat('#c6d2d4', .94)); ground.rotation.x = -Math.PI / 2; ground.position.y = -.42; ground.userData.pick = 'ground'; scene.add(ground);
    const rt = { renderer, scene, camera, controls, content, raycaster, pointer: new THREE.Vector2(), clickable: [] as Clickable[], flights: [] as ParticleFlight[], leaks: [] as LeakDrop[], rings: [] as Array<{mesh:THREE.Mesh;phase:number}>, goal: camera.position.clone(), targetFocus: new THREE.Vector3(), cameraTransition:true, theme, raf: 0, ground, draggingNodeId:null as string|null, nodeGroups:new Map<string,THREE.Group>(), edgeVisuals:new Map<string,EdgeVisual>(), traversalRings:new Map<string,THREE.Mesh>(), rotators:[] as THREE.Object3D[] };
    runtime.current = rt;
    const stopTransition=()=>{rt.cameraTransition=false};controls.addEventListener('start',stopTransition);
    const resize = () => { if (!host) return; camera.aspect = host.clientWidth / Math.max(1, host.clientHeight); camera.updateProjectionMatrix(); renderer.setSize(host.clientWidth, host.clientHeight); };
    const observer = new ResizeObserver(resize); observer.observe(host);
    const handlePointer = (event: PointerEvent) => {
      const current = interaction.current;
      const bounds = renderer.domElement.getBoundingClientRect(); rt.pointer.set(((event.clientX - bounds.left) / bounds.width) * 2 - 1, -((event.clientY - bounds.top) / bounds.height) * 2 + 1); raycaster.setFromCamera(rt.pointer, camera);
      if (event.type === 'pointermove' && rt.draggingNodeId && event.buttons) {
        const groundHit=raycaster.intersectObject(ground,false)[0];
        if(groundHit){const point=groundHit.point;current.onMove(rt.draggingNodeId,500+point.x*45,310+point.z*45)}
        return;
      }
      const hit = raycaster.intersectObjects([...rt.clickable, ground], true)[0];
      if (event.type === 'pointermove') {
        let hoveredObject:THREE.Object3D|null=hit?.object??null;while(hoveredObject&&!hoveredObject.userData.pick)hoveredObject=hoveredObject.parent;
        const hoveredKind=(hoveredObject?.userData as {pick?:string}|undefined)?.pick;
        const actionable=hoveredKind==='node'||hoveredKind==='edge';
        renderer.domElement.style.cursor=actionable?(current.editorMode==='delete'?'not-allowed':'pointer'):current.editorMode==='location'?'crosshair':current.editorMode==='delete'?'default':'grab';
        current.onHover(hoveredKind==='node'||hoveredKind==='edge'?hoveredKind:null);
        return;
      }
      if(event.type==='pointerup'||event.type==='pointercancel'){rt.draggingNodeId=null;rt.controls.enabled=true;return;}
      if (!hit) return;
      let object: THREE.Object3D | null = hit.object; while (object && !object.userData.pick) object = object.parent;
      const data = object?.userData as { pick?: string; id?: string } | undefined;
      if (data?.pick === 'node' && data.id) { if(current.editorMode==='inspect'){rt.draggingNodeId=data.id;rt.controls.enabled=false;renderer.domElement.setPointerCapture(event.pointerId)} current.onSelectNode(data.id); }
      else if (data?.pick === 'edge' && data.id) current.onSelectEdge(data.id);
      else if (current.editorMode === 'location' && hit.object === ground) {
        const point = hit.point; current.onPlace(500 + point.x * 45, 310 + point.z * 45);
      }
    };
    renderer.domElement.addEventListener('pointermove', handlePointer); renderer.domElement.addEventListener('pointerdown', handlePointer); renderer.domElement.addEventListener('pointerup', handlePointer); renderer.domElement.addEventListener('pointercancel',handlePointer);
    let last = performance.now();
    const animate = (now: number) => {
      rt.raf = requestAnimationFrame(animate); const dt = Math.min(.05, (now - last) / 1000); last = now;
      if(rt.cameraTransition){camera.position.lerp(rt.goal,.045);controls.target.lerp(rt.targetFocus,.045);if(camera.position.distanceToSquared(rt.goal)<.0009&&controls.target.distanceToSquared(rt.targetFocus)<.0009){camera.position.copy(rt.goal);controls.target.copy(rt.targetFocus);rt.cameraTransition=false}}controls.update();
      const time = now * .001;
      for (const flight of rt.flights) { const t = (time * flight.speed + flight.offset) % 1; flight.mesh.position.lerpVectors(flight.from, flight.to, t); }
      for (const drop of rt.leaks) { drop.phase += dt * drop.velocity; if (drop.phase > 1) drop.phase = 0; drop.mesh.position.set(drop.center.x + Math.sin(drop.phase * 24) * .06, drop.center.y + drop.phase * 2.7, drop.center.z + Math.cos(drop.phase * 18) * .06); (drop.mesh.material as THREE.MeshStandardMaterial).opacity = 1 - drop.phase * .65; }
      for(const rotator of rt.rotators)rotator.rotation.y+=dt*.6;
      for (const ring of rt.rings) { ring.phase += dt * .45; const t = ring.phase % 1; ring.mesh.scale.setScalar(.7 + t * 2.2); (ring.mesh.material as THREE.MeshBasicMaterial).opacity = .62 * (1 - t); }
      renderer.render(scene, camera);
    };
    rt.raf = requestAnimationFrame(animate);
    return () => { cancelAnimationFrame(rt.raf); observer.disconnect(); renderer.domElement.removeEventListener('pointermove', handlePointer); renderer.domElement.removeEventListener('pointerdown', handlePointer); renderer.domElement.removeEventListener('pointerup', handlePointer);renderer.domElement.removeEventListener('pointercancel',handlePointer); controls.removeEventListener('start',stopTransition);controls.dispose(); disposeGroup(content); ground.geometry.dispose(); (ground.material as THREE.Material).dispose(); renderer.dispose(); renderer.domElement.remove(); runtime.current = null; };
  }, []);

  useEffect(() => {
    const rt = runtime.current; if (!rt) return;
    const night = theme === 'night'; rt.theme = theme;
    rt.scene.background = new THREE.Color(night ? '#06101f' : '#a8c4c8'); rt.scene.fog = new THREE.FogExp2(night ? '#071321' : '#a8c4c8', night ? .018 : .011);
    (rt.ground.material as THREE.MeshStandardMaterial).color.set(night ? '#101c2b' : '#c5d0ce');
    const ambient = rt.scene.children.find((o) => o instanceof THREE.HemisphereLight) as THREE.HemisphereLight; ambient.intensity = night ? 1.15 : 2.1;
    const key = rt.scene.children.find((o) => o instanceof THREE.DirectionalLight) as THREE.DirectionalLight; key.intensity = night ? 1.3 : 3.3;
  }, [theme]);

  useEffect(() => {
    const rt = runtime.current; if (!rt) return;
    const { content, clickable, flights, leaks, rings } = rt; disposeGroup(content); clickable.length = 0; flights.length = 0; leaks.length = 0; rings.length = 0;rt.nodeGroups.clear();rt.edgeVisuals.clear();rt.traversalRings.clear();rt.rotators.length=0;
    const night = theme === 'night';
    const colors = { active: night ? '#16d9ed' : '#00a5c4', violet: '#c36bff', leak: '#f59e0b', block: '#f43f5e', service: '#94a3b8', ground: night ? '#101c2b' : '#c5d0ce' };
    const addMesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, pos?: THREE.Vector3) => { const mesh = new THREE.Mesh(geometry, material); if (pos) mesh.position.copy(pos); parent.add(mesh); return mesh; };
    const addBox = (parent: THREE.Object3D, x:number,y:number,z:number,w:number,h:number,d:number, material:THREE.Material) => addMesh(parent,new THREE.BoxGeometry(w,h,d),material,new THREE.Vector3(x,y+h/2,z));
    const addPick = (mesh: THREE.Object3D, kind: 'node'|'edge', id:string) => { mesh.userData.pick = kind; mesh.userData.id = id; clickable.push(mesh as Clickable); };
    // Blueprint-like site grid and quiet terrain contouring.
    const grid = new THREE.GridHelper(40, 48, night ? '#1b3850' : '#96afb4', night ? '#152d40' : '#a6b9b9'); grid.position.y = -.405; content.add(grid);
    for (let i=0;i<5;i++) { const radius=3.2+i*1.15; const curve=new THREE.EllipseCurve(-5.7, -1.2, radius*1.25, radius*.62, 0, Math.PI*2, false, .2); const pts=curve.getPoints(96).map(p=>new THREE.Vector3(p.x,-.395,p.y)); const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:night?'#19445a':'#88aeb3',transparent:true,opacity:.13}));content.add(line); }
    const highlightedEdges = new Set<string>(); if(highlightedRoute) for(let i=1;i<highlightedRoute.length;i++){const e=graph.edges.find(item=>(item.source===highlightedRoute[i-1]&&item.target===highlightedRoute[i])||(item.target===highlightedRoute[i-1]&&item.source===highlightedRoute[i]));if(e)highlightedEdges.add(e.id)}
    const roadMat = mat(night ? '#192433' : '#7b8990', .92);roadMat.transparent=true;roadMat.opacity=xrayLevel>0?Math.max(.06,1-xrayLevel):.68;roadMat.depthWrite=false; const roadMark = new THREE.MeshBasicMaterial({color:night?'#b6d4d4':'#f1e8ce',transparent:true,opacity:.38});
    for (const edge of graph.edges) {
      const aNode=graph.nodes.find(n=>n.id===edge.source), bNode=graph.nodes.find(n=>n.id===edge.target); if(!aNode||!bNode)continue;
      const a=mapPoint(aNode.x,aNode.y,.02), b=mapPoint(bNode.x,bNode.y,.02); const direction=new THREE.Vector3().subVectors(b,a); const length=direction.length();
      const road=addMesh(content,new THREE.BoxGeometry(1,.035,.78),roadMat); road.position.copy(a).add(b).multiplyScalar(.5); road.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),direction.clone().normalize());road.scale.x=length;const roadMarkings:THREE.Mesh[]=[];
      for(let t=.08;t<.98;t+=.13){const marker=addMesh(content,new THREE.BoxGeometry(.045,.012,.035),roadMark);marker.position.lerpVectors(a,b,t);marker.position.y=.045;marker.quaternion.copy(road.quaternion);roadMarkings.push(marker)}
      const rerouted=analysis.reroutedPaths.size>0&&Array.from(analysis.reroutedPaths.values()).some(path=>path.some((id,i)=>i>0&&((path[i-1]===edge.source&&id===edge.target)||(path[i-1]===edge.target&&id===edge.source))));
      const routeActive=highlightedEdges.has(edge.id); const dim=Boolean(highlightedRoute?.length&&!routeActive); const color=edge.id===selectedEdgeId?'#effcff':routeActive?'#f4e8ff':edge.status==='leaking'?colors.leak:edge.status==='blocked'?colors.block:edge.status==='maintenance'?colors.service:rerouted?colors.violet:edge.overloaded||analysis.overloadedEdges.has(edge.id)?'#fb923c':colors.active;
      const pipeMaterial=new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:routeActive?2.4:edge.status==='blocked'?.25:.75,metalness:.5,roughness:.23,transparent:true,opacity:dim?.12:.88});
      const pipe=addMesh(content,new THREE.CylinderGeometry(.075,.075,1,12),pipeMaterial); cylinderBetween(pipe,a,b); pipe.position.y=-.22;
      const trench=addMesh(content,new THREE.CylinderGeometry(.13,.13,1,10,1,true),new THREE.MeshBasicMaterial({color,transparent:true,opacity:edge.status==='blocked'?.12:.12,side:THREE.DoubleSide}));cylinderBetween(trench,a,b);trench.position.y=-.2;
      const midpoint=a.clone().add(b).multiplyScalar(.5); midpoint.y=.12;
      // Small, legible valve wheel with a generously sized invisible ray target.
      const valveGroup=new THREE.Group();valveGroup.position.copy(midpoint);content.add(valveGroup);
      const valveColor=edge.id===selectedEdgeId?'#effcff':color;
      const wheel=addMesh(valveGroup,new THREE.TorusGeometry(.2,.035,8,20),new THREE.MeshStandardMaterial({color:valveColor,emissive:valveColor,emissiveIntensity:1.3,metalness:.3,roughness:.3}));wheel.rotation.x=Math.PI/2;
      const hub=addMesh(valveGroup,new THREE.CylinderGeometry(.065,.065,.08,10),mat('#cbd5e1',.28));hub.position.y=.01;
      for(let spoke=0;spoke<4;spoke++){const bar=addMesh(valveGroup,new THREE.BoxGeometry(.045,.025,.34),mat(valveColor,.3,{emissive:valveColor,emissiveIntensity:.8}));bar.position.y=.02;bar.rotation.y=spoke*Math.PI/4;}
      if(edge.status==='blocked'){const ring=addMesh(valveGroup,new THREE.TorusGeometry(.31,.035,7,20),new THREE.MeshStandardMaterial({color:colors.block,emissive:colors.block,emissiveIntensity:1.1}));ring.rotation.x=Math.PI/2;rt.rotators.push(ring);}
      if(bridgeIds?.has(edge.id)){const hazard=addMesh(valveGroup,new THREE.TorusGeometry(.38,.025,6,24),new THREE.MeshBasicMaterial({color:'#facc15',transparent:true,opacity:.9}));hazard.rotation.x=Math.PI/2;rt.rotators.push(hazard);}
      const valveCollider=addMesh(valveGroup,new THREE.CylinderGeometry(.53,.53,.56,12),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));valveCollider.userData.pick='edge';valveCollider.userData.id=edge.id;clickable.push(valveCollider as Clickable);
      const pipeCollider=addMesh(content,new THREE.CylinderGeometry(.22,.22,1,8),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));cylinderBetween(pipeCollider,a,b);pipeCollider.userData.pick='edge';pipeCollider.userData.id=edge.id;clickable.push(pipeCollider as Clickable);
      const label=makeLabel(`${edge.label} · ${Math.round(analysis.edgeLoads.get(edge.id)??0)}/${edge.capacity} L/S`,color,theme); label.position.copy(midpoint).add(new THREE.Vector3(0,.34,0));label.scale.set(2.5,.42,1); content.add(label);const rerouteLabel=rerouted?makeLabel('REROUTED · BACKUP FLOW',colors.violet,theme):undefined;if(rerouteLabel){rerouteLabel.position.copy(midpoint).add(new THREE.Vector3(0,.75,0));rerouteLabel.scale.set(2.15,.34,1);content.add(rerouteLabel)}rt.edgeVisuals.set(edge.id,{aId:edge.source,bId:edge.target,pipe,trench,collider:pipeCollider,road,markings:roadMarkings,valve:valveGroup,label,rerouteLabel,lights:[]});
      if(edge.status==='leaking'){
        const plume=addMesh(content,new THREE.ConeGeometry(.22,.7,9,1,true),new THREE.MeshBasicMaterial({color:colors.leak,transparent:true,opacity:.22,side:THREE.DoubleSide}),midpoint.clone().setY(.38));
        for(let i=0;i<9;i++){const drop=addMesh(content,new THREE.SphereGeometry(.04+Math.random()*.025,8,6),new THREE.MeshStandardMaterial({color:'#fbbf24',emissive:'#f59e0b',emissiveIntensity:1.7,transparent:true}));const center=midpoint.clone();center.y=.32;leaks.push({mesh:drop,center,phase:Math.random(),velocity:.35+Math.random()*.55,edgeId:edge.id});}
      }
      const parent=analysis.parents.get(aNode.id)===bNode.id?bNode:analysis.parents.get(bNode.id)===aNode.id?aNode:null;
      if((parent&&edge.status==='active'||parent&&edge.status==='leaking')&&!dim){
        const from=mapPoint(parent!.x,parent!.y,-.12), child=mapPoint(parent!.id===aNode.id?bNode.x:aNode.x,parent!.id===aNode.id?bNode.y:aNode.y,-.12);
        const particleColor=rerouted?colors.violet:edge.status==='leaking'?colors.leak:colors.active;
        for(let i=0;i<3;i++){const bead=addMesh(content,new THREE.SphereGeometry(rerouted?.095:.073,10,8),new THREE.MeshStandardMaterial({color:particleColor,emissive:particleColor,emissiveIntensity:2.5,roughness:.18}));flights.push({mesh:bead,from,to:child,offset:i/3,speed:rerouted?1.15:.65,edgeId:edge.id});}
      }
      if(analysis.overloadedEdges.has(edge.id)){const stress=addMesh(content,new THREE.TorusGeometry(.27,.023,6,20),new THREE.MeshBasicMaterial({color:'#fb923c',transparent:true,opacity:.6}));stress.position.copy(midpoint).setY(.45);stress.rotation.x=Math.PI/2;rings.push({mesh:stress,phase:0});}
    }
    // City blocks, distinctive utility landmarks, and neighborhood streetscape.
    for(const node of graph.nodes){const p=mapPoint(node.x,node.y,0);const status=analysis.states.get(node.id)??'healthy';const isSelected=node.id===selectedNodeId;const stateColor=status==='disconnected'?'#f43f5e':status==='reduced'?'#f59e0b':status==='rerouted'?'#a855f7':node.type==='neighbourhood'?'#10b981':'#06b6d4';const root=new THREE.Group();root.position.copy(p);rt.nodeGroups.set(node.id,root);root.userData.pick='node';root.userData.id=node.id;content.add(root);addPick(root,'node',node.id);
      if(xrayLevel<.99){
      if(node.type==='reservoir'){
        const base=addMesh(root,new THREE.CylinderGeometry(1.55,1.8,.42,36),mat(night?'#566674':'#aebbb9',.88));base.position.y=.18;
        const mid=addMesh(root,new THREE.CylinderGeometry(1.26,1.5,.3,36),mat(night?'#657781':'#c4ccca',.85));mid.position.y=.48;
        const water=addMesh(root,new THREE.CylinderGeometry(1.1,1.1,.07,42),new THREE.MeshPhysicalMaterial({color:'#078db3',emissive:'#007b9b',emissiveIntensity:night?1:.3,transparent:true,opacity:.84,roughness:.14,metalness:.2}));water.position.y=.69;
        for(let i=0;i<3;i++){const wave=addMesh(root,new THREE.TorusGeometry(.42+i*.24,.012,4,40),new THREE.MeshBasicMaterial({color:'#6be8ff',transparent:true,opacity:.45}));wave.rotation.x=Math.PI/2;wave.position.y=.74;}
        const wall=addBox(root,0,.03,1.08,1.15,.55,.13,mat('#73838a',.8));wall.rotation.y=.12;
        addBox(root,-.47,.06,-.48,.17,.52,.18,mat('#b5c0bf'));addBox(root,.47,.06,-.48,.17,.52,.18,mat('#b5c0bf'));
      }else if(node.type==='treatment'){
        const plant=addBox(root,0,.02,0,1.8,.8,1.05,mat(night?'#334e5a':'#d1dcda',.78));
        const roof=addBox(root,0,.78,0,1.9,.12,1.12,mat(night?'#316070':'#9fb8b7',.55,{emissive:'#0c5965',emissiveIntensity:night?.45:.08}));
        for(const ox of [-.58,.55]){const basin=addMesh(root,new THREE.CylinderGeometry(.45,.48,.13,22),mat(night?'#176177':'#57a5a4',.3,{metalness:.35}));basin.position.set(ox,.09,.85);const liquid=addMesh(root,new THREE.CylinderGeometry(.37,.37,.025,22),new THREE.MeshPhysicalMaterial({color:'#13a9bf',emissive:'#087b9a',emissiveIntensity:.8,transparent:true,opacity:.82,roughness:.17}));liquid.position.set(ox,.17,.85);const ring=addMesh(root,new THREE.TorusGeometry(.42,.018,5,30),new THREE.MeshBasicMaterial({color:'#56ecf6',transparent:true,opacity:.75}));ring.rotation.x=Math.PI/2;ring.position.set(ox,.19,.85);}
        for(let i=0;i<3;i++)addBox(root,-.52+i*.5,.82,.36,.12,.18,.1,mat('#38d6df',.2,{emissive:'#0ea5b7',emissiveIntensity:1.5}));
      }else if(node.type==='tank'){
        const tankHeight=status==='disconnected'?1.45:status==='reduced'?1.8:2.2;
        for(const [x,z] of [[-.45,-.38],[.45,-.38],[-.45,.38],[.45,.38]])addBox(root,x,.08,z,.075,tankHeight-.2,.075,mat('#8999ab',.48,{metalness:.45}));
        const cylinder=addMesh(root,new THREE.CylinderGeometry(.69,.69,.87,24),mat(night?'#344467':'#a6b7cd',.35,{metalness:.35}));cylinder.position.y=tankHeight;
        const lid=addMesh(root,new THREE.CylinderGeometry(.71,.71,.09,24),mat('#8093ba',.33,{metalness:.38}));lid.position.y=tankHeight+.47;
        const level=addMesh(root,new THREE.TorusGeometry(.73,.035,8,36),new THREE.MeshStandardMaterial({color:stateColor,emissive:stateColor,emissiveIntensity:1.5,transparent:true,opacity:.92}));level.rotation.x=Math.PI/2;level.position.y=tankHeight-.15;
        addBox(root,0,.05,0,.26,.2,.28,mat('#7b8ca2'));
      }else{
        const offsets=[[-.55,-.32],[.35,-.45],[.68,.2],[-.28,.52],[-.78,.33],[.05,.05]];
        offsets.forEach(([ox,oz],i)=>{
          const height=[.65,1.05,.78,1.34,.6,.9][i]+(i%2)*.12; const width=i%3===0?.48:.4; const depth=.38;
          const emissive=status==='disconnected'?'#070b12':status==='rerouted'?'#5b21b6':status==='reduced'?'#9a5d10':night?'#9a702d':'#429c73';
          const buildingMat=mat(night?'#263748':'#cbd6d2',.74,{emissive,emissiveIntensity:status==='disconnected'?0:night?.35:.12});
          addBox(root,ox,.01,oz,width,height,depth,buildingMat);
          const roof=addMesh(root,new THREE.ConeGeometry(width*.75,.32,4),mat(night?'#435368':'#7d9294',.82));roof.position.set(ox,height+.18,oz);roof.rotation.y=Math.PI/4;
          const windowColor=status==='disconnected'?'#18202b':status==='rerouted'?'#d89cff':status==='reduced'?'#ffc05b':night?'#ffe39b':'#8bd6b3';
          for(let row=0;row<Math.max(1,Math.floor(height/.3));row++)for(let col=0;col<2;col++){const window=addBox(root,ox-.12+col*.22,.15+row*.27,oz+depth/2+.009,.055,.09,.018,new THREE.MeshStandardMaterial({color:windowColor,emissive:windowColor,emissiveIntensity:status==='disconnected'?0:night?1.15:.32,roughness:.25}));}
        });
        for(const [ox,oz] of [[-.95,-.6],[.92,-.55],[.93,.65],[-.92,.74]]){
          const trunk=addBox(root,ox,.02,oz,.08,.45,.08,mat('#795d44'));const crown=addMesh(root,new THREE.ConeGeometry(.32,.76,7),mat(night?'#174a44':'#537d5b',.95));crown.position.set(ox,.62,oz);
        }
        if(status==='disconnected'){const beacon=addMesh(root,new THREE.SphereGeometry(.105,12,10),new THREE.MeshStandardMaterial({color:'#fb7185',emissive:'#f43f5e',emissiveIntensity:3}));beacon.position.set(0,2.1,0);const beam=addMesh(root,new THREE.CylinderGeometry(.018,.15,.55,10),new THREE.MeshBasicMaterial({color:'#fb7185',transparent:true,opacity:.2}));beam.position.y=1.82;}
      }
      }
      const pad=addMesh(root,new THREE.CylinderGeometry(node.type==='neighbourhood'?1.38:1.22,node.type==='neighbourhood'?1.38:1.22,.035,32),new THREE.MeshStandardMaterial({color:stateColor,emissive:stateColor,emissiveIntensity:isSelected?1.2:.28,transparent:true,opacity:isSelected?.38:.14}));pad.position.y=.015;
      const outline=addMesh(root,new THREE.TorusGeometry(node.type==='neighbourhood'?1.35:1.2,.018,5,40),new THREE.MeshBasicMaterial({color:stateColor,transparent:true,opacity:isSelected?.95:.46}));outline.rotation.x=Math.PI/2;outline.position.y=.04;
      const pulse=addMesh(root,new THREE.TorusGeometry(1.35,.035,7,40),new THREE.MeshBasicMaterial({color:'#67e8f9',transparent:true,opacity:0}));pulse.rotation.x=Math.PI/2;pulse.position.y=.12;pulse.visible=false;rt.traversalRings.set(node.id,pulse);rings.push({mesh:pulse,phase:0});
      if(showLabels){const iconColor=status==='disconnected'?'#fb7185':status==='reduced'?'#fbbf24':status==='rerouted'?'#c084fc':node.type==='neighbourhood'?'#86efac':'#67e8f9';const label=makeLabel(node.name,iconColor,theme);label.position.set(0,node.type==='tank'?3.18:node.type==='reservoir'?1.95:node.type==='neighbourhood'?2.45:1.75,0);label.scale.set(node.name.length>14?3.55:2.7,.5,1);root.add(label);}
      // A hidden but large spherical picker makes selecting an urban block forgiving.
      const picker=addMesh(root,new THREE.SphereGeometry(node.type==='neighbourhood'?1.42:1.18,10,8),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));picker.position.y=node.type==='tank'?1.45:.65;picker.userData.pick='node';picker.userData.id=node.id;clickable.push(picker as Clickable);
    }
    if(bypass){const a=graph.nodes.find(node=>node.id===bypass.sourceId),b=graph.nodes.find(node=>node.id===bypass.targetId);if(a&&b){const start=mapPoint(a.x,a.y,.8),end=mapPoint(b.x,b.y,.8),mid=start.clone().add(end).multiplyScalar(.5);mid.y+=1.4;const curve=new THREE.QuadraticBezierCurve3(start,mid,end);const preview=addMesh(content,new THREE.TubeGeometry(curve,44,.045,8,false),new THREE.MeshBasicMaterial({color:'#10b981',transparent:true,opacity:.88}));const points=curve.getPoints(30);const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineDashedMaterial({color:'#6ee7b7',dashSize:.22,gapSize:.15,transparent:true,opacity:.9}));line.computeLineDistances();content.add(line);}}
    // Theme-aware approach lamps along streets.
    if(xrayLevel<.99)for(const edge of graph.edges){const a=graph.nodes.find(n=>n.id===edge.source),b=graph.nodes.find(n=>n.id===edge.target),visual=rt.edgeVisuals.get(edge.id);if(!a||!b||!visual)continue;for(const t of [.18,.82]){const p=mapPoint(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,0);const post=addMesh(content,new THREE.CylinderGeometry(.018,.025,.63,6),mat('#687a86',.45));post.position.set(p.x,.31,p.z);const lamp=addMesh(content,new THREE.SphereGeometry(.075,7,6),new THREE.MeshStandardMaterial({color:night?'#fbd38d':'#d8e4df',emissive:night?'#ffd38a':'#879aa0',emissiveIntensity:night?1.7:.15}));lamp.position.set(p.x,.65,p.z);visual.lights.push({t,post,lamp})}}
  }, [visualSignature]);

  useEffect(()=>{const rt=runtime.current;if(!rt)return;for(const [id,ring] of rt.traversalRings){const current=id===traversalNodeId;ring.visible=current;const material=ring.material as THREE.MeshBasicMaterial;material.opacity=current?.7:0;ring.scale.setScalar(.72)}},[traversalNodeId,visualSignature]);

  useEffect(()=>{const rt=runtime.current;if(!rt)return;for(const node of graph.nodes){const root=rt.nodeGroups.get(node.id);if(root)root.position.copy(mapPoint(node.x,node.y,0))}for(const [id,visual] of rt.edgeVisuals){const aNode=graph.nodes.find(node=>node.id===visual.aId),bNode=graph.nodes.find(node=>node.id===visual.bId);if(!aNode||!bNode)continue;const a=mapPoint(aNode.x,aNode.y,.02),b=mapPoint(bNode.x,bNode.y,.02),direction=new THREE.Vector3().subVectors(b,a),length=direction.length(),mid=a.clone().add(b).multiplyScalar(.5);visual.road.position.copy(mid);visual.road.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),direction.clone().normalize());visual.road.scale.x=length;for(let i=0;i<visual.markings.length;i++){const t=.08+i*.13;visual.markings[i].position.lerpVectors(a,b,t);visual.markings[i].position.y=.045;visual.markings[i].quaternion.copy(visual.road.quaternion)}const pipeA=mapPoint(aNode.x,aNode.y,-.22),pipeB=mapPoint(bNode.x,bNode.y,-.22);cylinderBetween(visual.pipe,pipeA,pipeB);cylinderBetween(visual.trench,pipeA,pipeB);cylinderBetween(visual.collider,pipeA,pipeB);const middle=pipeA.clone().add(pipeB).multiplyScalar(.5);middle.y=.12;visual.valve.position.copy(middle);visual.label.position.copy(middle).add(new THREE.Vector3(0,.34,0));if(visual.rerouteLabel)visual.rerouteLabel.position.copy(middle).add(new THREE.Vector3(0,.75,0));for(const flight of rt.flights.filter(f=>f.edgeId===id)){const source=analysis.parents.get(aNode.id)===bNode.id?bNode:analysis.parents.get(bNode.id)===aNode.id?aNode:null;if(source){flight.from=mapPoint(source.x,source.y,-.12);flight.to=mapPoint(source.id===aNode.id?bNode.x:aNode.x,source.id===aNode.id?bNode.y:aNode.y,-.12)}}for(const drop of rt.leaks.filter(item=>item.edgeId===id)){drop.center.copy(middle).setY(.32)}for(const light of visual.lights){const p=mapPoint(aNode.x+(bNode.x-aNode.x)*light.t,aNode.y+(bNode.y-aNode.y)*light.t,0);light.post.position.set(p.x,.31,p.z);light.lamp.position.set(p.x,.65,p.z)}}},[coordinateSignature]);

  useEffect(() => {
    const rt = runtime.current; if (!rt) return;
    const center = new THREE.Vector3(0,0,0); let focus = center; let position: THREE.Vector3;
    if(cameraMode==='street'){
      const selectedNode=graph.nodes.find(node=>node.id===selectedNodeId);const selectedEdge=graph.edges.find(edge=>edge.id===selectedEdgeId);
      let target=selectedNode?mapPoint(selectedNode.x,selectedNode.y,0):center;
      if(selectedEdge){const a=graph.nodes.find(node=>node.id===selectedEdge.source),b=graph.nodes.find(node=>node.id===selectedEdge.target);if(a&&b)target=mapPoint((a.x+b.x)/2,(a.y+b.y)/2,0)}
      focus=target.clone().add(new THREE.Vector3(0,.6,0));position=target.clone().add(new THREE.Vector3(0,2.15,4.6));
      rt.controls.minDistance=2.8;rt.controls.maxDistance=11;rt.controls.maxPolarAngle=Math.PI*.49;
    }else if(cameraMode==='xray'){position=new THREE.Vector3(0,25,.01);focus=center;rt.controls.maxPolarAngle=Math.PI*.48;}
    else {position=new THREE.Vector3(15,16,19);focus=center;rt.controls.minDistance=5;rt.controls.maxDistance=44;rt.controls.maxPolarAngle=Math.PI*.48;}
    rt.goal.copy(position);rt.targetFocus.copy(focus);rt.cameraTransition=true;
  }, [cameraSignature]);

  useEffect(()=>{
    const rt=runtime.current;if(!rt)return;const groundMaterial=rt.ground.material as THREE.MeshStandardMaterial;
    groundMaterial.transparent=xrayLevel>0;groundMaterial.opacity=1-xrayLevel;groundMaterial.color.set(xrayLevel>0?'#075273':theme==='night'?'#101c2b':'#c5d0ce');groundMaterial.needsUpdate=true;
  },[xrayLevel,theme]);

  return <div className="water-city-host" ref={hostRef} data-mode={editorMode} />;
}
