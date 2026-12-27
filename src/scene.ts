import * as THREE from 'three';
import {Line2} from 'three/addons/lines/Line2.js';
import {LineGeometry} from 'three/addons/lines/LineGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {sampleMeshHeight} from './data/terrain';
import type {AppState,Landmark,Point,RouteData,TerrainMeta} from './data/types';
import {Navigation,type NavigationSnapshot} from './world/navigation';
import type {FeatureSelection} from './world/surroundings';
import {WorldTiles,drapeUV,landscapeTexture} from './world/tiles';
import {Atmosphere} from './world/atmosphere';
import {TunnelReveal} from './world/reveal';
import {NetworkLayout} from './world/network-layout';
import {NetworkModel,openingShader} from './world/network-model';
import {boreVolume,cutGeometry,localCuts} from './world/junction-geometry';
import {Underground,CHUNK_KM} from './world/underground';
import {coarseTube,coarseFloor} from './world/alignment';
import {DetailStream} from './world/detail-stream';
import {componentById} from './detail/catalog';
import {cylinderBetween,disposeObject} from './detail/geometry';
import type {PickInfo} from './detail/types';

export interface SceneSnapshot extends NavigationSnapshot {detail:string;opacity:number;tiles:number;sections:number;settled:boolean}
interface Callbacks {select:(id:string)=>void;inspect:(info:PickInfo,area?:string)=>void;status:(message:string)=>void;features:()=>void;navigation:(snapshot:SceneSnapshot)=>void;lost:()=>void}

export class AtlasScene {
  readonly navigation:Navigation;
  readonly surroundings:WorldTiles;
  private atmosphere=new Atmosphere();private shadowPosition=new THREE.Vector3(Infinity,0,0);private shadowTiles=-1;private shadowsHidden=false;
  private reveal:TunnelReveal;private revealResolution={value:new THREE.Vector2(1,1)};
  private scene=new THREE.Scene();private renderer:THREE.WebGLRenderer;
  private underground:Underground;
  private detailStream:DetailStream;
  readonly network:NetworkLayout;private networkModel:NetworkModel;
  private networkLabels:{el:HTMLButtonElement;id:string;point:THREE.Vector3}[]=[];
  private selectedNetwork='';
  private terrain:THREE.Mesh;
  private lines:LineMaterial[]=[];private traces=new THREE.Group();
  private labels:{el:HTMLButtonElement;landmark:Landmark}[]=[];
  private observer:ResizeObserver;private events=new AbortController();private raf=0;private disposed=false;
  private state:AppState;private lastEmit=0;private pointer=new THREE.Vector2();private raycaster=new THREE.Raycaster();
  private terrainUniforms={terrainOpacity:{value:.7},terrainVisibility:{value:1},portalApproach:{value:0},revealCenter:{value:new THREE.Vector3()},revealRadius:{value:50},corridorMask:{value:new THREE.DataTexture(new Uint8Array([255]),1,1,THREE.RedFormat)}};

  constructor(private host:HTMLElement,private meta:TerrainMeta,private heights:Uint16Array,private route:RouteData,state:AppState,private callbacks:Callbacks){
    this.state={...state};this.network=new NetworkLayout(route);
    this.detailStream=new DetailStream(route,root=>this.renderer.compileAsync(root,this.navigation.camera,this.scene),()=>callbacks.status('Tunnel detail unavailable. Reload to retry.'));
    this.networkModel=new NetworkModel(this.network,true,this.detailStream,()=>this.requestRender());this.scene.add(this.networkModel.root);this.reveal=new TunnelReveal(route,this.network);this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    this.renderer.setClearColor(0x000000,0);
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05;
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.shadowMap.autoUpdate=false;
    this.scene.background=new THREE.Color('#a9bdc6');this.scene.fog=new THREE.FogExp2('#a9bdc6',.055);this.scene.add(this.atmosphere.root);
    // A dark cutaway backdrop keeps sky from shining through the translucent rock.
    const rock=new THREE.Mesh(new THREE.PlaneGeometry(36,72),new THREE.MeshStandardMaterial({color:'#19292b',roughness:1}));rock.rotation.x=-Math.PI/2;rock.position.set(0,0,2);rock.userData.backdrop=true;this.scene.add(rock);
    this.terrainUniforms.corridorMask.value.needsUpdate=true;
    void fetch(`${import.meta.env.BASE_URL}data/world/tunnel-mask.bin`,{cache:'no-cache',signal:this.events.signal}).then(async r=>{if(!r.ok)return;const data=new Uint8Array(await r.arrayBuffer());if(this.disposed||data.length!==512*1024)return;const texture=new THREE.DataTexture(data,512,1024,THREE.RedFormat);texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;this.terrainUniforms.corridorMask.value.dispose();this.terrainUniforms.corridorMask.value=texture;this.requestRender();}).catch(()=>{});
    this.renderer.info.autoReset=false;this.raycaster.layers.enable(1);
    const canvas=this.renderer.domElement;canvas.tabIndex=0;
    canvas.setAttribute('aria-label','Open world. Drag to look, W A S D to fly in the direction you face, Q and E descend and ascend, Shift boosts four times, C slows for precise inspection. F captures the mouse; Escape releases it. Wheel moves forward and backward.');
    host.prepend(canvas);
    this.scene.traverse(o=>{if(o instanceof THREE.Light)o.layers.enable(1);});
    this.underground=new Underground(route,this.network,this.detailStream,()=>this.requestRender());this.scene.add(this.underground.root);
    const clearings=this.network.portalOpenings.flatMap(o=>[0,1/3,2/3,1].map(t=>{const p=o.point.clone().lerp(o.end||o.point,t);return {x:p.x,z:p.z,radius:o.radius+.012};}));
    const portalCuts=this.network.portalOpenings.map(o=>boreVolume(o.point,o.end!,o.radius));
    this.surroundings=new WorldTiles(p=>this.coarseGround(p),()=>this.requestRender(),callbacks.status,callbacks.features,mesh=>this.configureTerrain(mesh),clearings,(geometry,origin)=>cutGeometry(geometry,localCuts(portalCuts.filter(c=>c.bounds.distanceToPoint(origin)<3.5),new THREE.Matrix4().makeScale(.001,.001,.001).setPosition(origin))));
    this.scene.add(this.surroundings.root);
    this.terrain=this.makeTerrain();this.terrain.userData.coarseTerrain=true;this.configureTerrain(this.terrain,true);this.scene.add(this.terrain);
    void this.surroundings.ready.then(async()=>{const overview=this.surroundings.manifest?.overview;if(!overview||this.disposed)return;try{const texture=await landscapeTexture(`${import.meta.env.BASE_URL}data/world/${overview.image}`,this.events.signal);if(this.disposed){texture.dispose();return;}drapeUV(this.terrain.geometry,overview.uvCorners);const m=this.terrain.material as THREE.MeshStandardMaterial;m.vertexColors=false;m.color.set('#ffffff');m.map=texture;m.needsUpdate=true;this.requestRender();}catch{}});
    this.navigation=new Navigation(canvas,route,meta,p=>this.surroundings.elevation(p),()=>this.requestRender(),p=>this.network.nearest(p)?.distance??Infinity);
    this.buildNetwork();this.buildLabels();
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(host);const panel=document.querySelector('#flight-panel');if(panel)this.observer.observe(panel);
    const options={signal:this.events.signal};
    canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();this.callbacks.lost();},options);
    canvas.addEventListener('pointerdown',e=>this.pointer.set(e.clientX,e.clientY),options);
    canvas.addEventListener('pointerup',e=>{if(e.button===0&&Math.hypot(e.clientX-this.pointer.x,e.clientY-this.pointer.y)<5)this.pick(e,false);},options);
    canvas.addEventListener('dblclick',e=>this.pick(e,true),options);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)this.requestRender();},options);
    this.resize();this.update(state);
  }
  private coarseGround(p:Point){return sampleMeshHeight(this.meta,this.heights,p.x,p.z)/1000;}
  private makeTerrain(){
    const {width,height,bounds}=this.meta,geometry=new THREE.PlaneGeometry((bounds.maxX-bounds.minX)/1000,(bounds.maxY-bounds.minY)/1000,width-1,height-1);
    geometry.rotateX(-Math.PI/2);geometry.translate((bounds.minX+bounds.maxX)/2000,0,-(bounds.minY+bounds.maxY)/2000);
    const positions=geometry.getAttribute('position'),colors:number[]=[];
    for(let i=0;i<positions.count;i++){
      const y=this.heights[i]/1000;positions.setY(i,y);
      const color=new THREE.Color('#355740').lerp(new THREE.Color('#9fa58d'),THREE.MathUtils.clamp((y-1.4)/1.8,0,.8));colors.push(color.r,color.g,color.b);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));
  }
  private configureTerrain(mesh:THREE.Mesh,coarse=false){
    const material=mesh.material as THREE.MeshStandardMaterial;material.transparent=true;material.depthWrite=true;material.forceSinglePass=true;mesh.renderOrder=3;mesh.userData.terrain=true;
    mesh.geometry.computeBoundingBox();mesh.updateMatrix();const bounds=mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrix);
    const portals=this.network.portalOpenings.filter(o=>bounds.intersectsBox(new THREE.Box3().setFromPoints([o.point,o.end||o.point]).expandByScalar(o.radius)));
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.terrainUniforms,{tileHoles:this.surroundings.holes,viewReveal:{value:this.reveal.texture},revealResolution:this.revealResolution});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 atlasWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\natlasWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 atlasWorld; uniform float terrainOpacity; uniform float terrainVisibility; uniform float portalApproach; uniform vec3 revealCenter; uniform float revealRadius; uniform vec3 tileHoles[16]; uniform sampler2D corridorMask; uniform sampler2D viewReveal; uniform vec2 revealResolution;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        ${coarse?'for(int i=0;i<16;i++){if(abs(atlasWorld.x-tileHoles[i].x)<tileHoles[i].z && abs(atlasWorld.z-tileHoles[i].y)<tileHoles[i].z)discard;}':''}
        float outside=smoothstep(revealRadius*.35,revealRadius,distance(atlasWorld.xz,revealCenter.xz));
        float corridor=texture2D(corridorMask,(atlasWorld.xz+vec2(18.,34.))/vec2(36.,72.)).r;
        float pathVisibility=min(mix(.22,1.,smoothstep(.07,.30,corridor)),mix(1.,.18,texture2D(viewReveal,gl_FragCoord.xy/revealResolution).a));
        diffuseColor.a*=min(pathVisibility,mix(terrainOpacity,1.0,outside))*terrainVisibility;
        diffuseColor.a=mix(diffuseColor.a,terrainVisibility,portalApproach);
        if(diffuseColor.a<.004)discard;
        float grain=fract(sin(dot(floor(atlasWorld.xz*1600.0),vec2(12.9898,78.233)))*43758.5453);
        float closeDetail=1.0-smoothstep(.03,.25,distance(cameraPosition,atlasWorld));
        diffuseColor.rgb*=1.0+(grain-.5)*.11*closeDetail;`);
      openingShader(shader,portals,'atlasWorld');
    };
    material.customProgramCacheKey=()=>`atlas-terrain-${coarse?'coarse':'local'}-${portals.length}`;material.needsUpdate=true;
  }
  private clipCoarse(material:THREE.Material){
    material.onBeforeCompile=shader=>{
      shader.uniforms.detailBounds=this.underground.clip;
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float chainage; varying float atlasChainage;').replace('#include <begin_vertex>','#include <begin_vertex>\natlasChainage=chainage;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float atlasChainage; uniform vec2 detailBounds;').replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(atlasChainage>detailBounds.x && atlasChainage<detailBounds.y)discard;');
    };
    material.customProgramCacheKey=()=> 'atlas-tube-lod';
  }
  private line(points:THREE.Vector3[],color:number,group:THREE.Group){
    const geometry=new LineGeometry();geometry.setPositions(points.flatMap(p=>p.toArray()));
    const material=new LineMaterial({color,linewidth:2.2,transparent:true,opacity:.8,depthTest:false});this.lines.push(material);
    const line=new Line2(geometry,material);line.renderOrder=5;group.add(line);
  }
  private buildNetwork(){
    const alignment=this.underground.alignment,length=alignment.west.length;
    class Curve extends THREE.Curve<THREE.Vector3>{constructor(private x:number,private y:number){super();}getPoint(t:number,target=new THREE.Vector3()){return target.copy(alignment.point(t*length,this.x,this.y));}}
    for(const[x,y,radius,color,id]of [[-35,0,.0044,0x83cdd2,'lining'],[35,0,.0044,0x83cdd2,'lining'],[0,-12,.0033,0xa99ccd,'service']] as const){
      const curve=new Curve(x,y),bore=this.network.mainBores.find(b=>b.id===(x===-35?'main-west':x===35?'main-east':'main-service'))!,geometry=cutGeometry(coarseTube(alignment,x,y,radius),this.network.liningCuts(bore));
      const material=new THREE.MeshStandardMaterial({color,roughness:.8,side:THREE.DoubleSide});this.clipCoarse(material);
      const mesh=new THREE.Mesh(geometry,material);mesh.userData.component=id;mesh.userData.coarse=true;this.scene.add(mesh);
      // A complete, lightweight interior remains navigable while worker-built detail arrives.
      const height=id==='service'?-1.875:-2.65,width=Math.sqrt((radius*1000)**2-height**2),floorMaterial=new THREE.MeshStandardMaterial({color:'#818b81',roughness:1,side:THREE.DoubleSide});this.clipCoarse(floorMaterial);
      const floor=new THREE.Mesh(coarseFloor(alignment,x,y+height,width),floorMaterial);floor.userData.component=id;floor.userData.coarse=true;this.scene.add(floor);
      this.line(Array.from({length:600},(_,i)=>curve.getPoint(i/599)),color,this.traces);
    }
    const passages:THREE.BufferGeometry[]=[],mat=new THREE.MeshStandardMaterial({color:0xb8a68d,roughness:.85});this.clipCoarse(mat);
    for(let d=CHUNK_KM/2;d<length;d+=CHUNK_KM){
      const mesh=cylinderBetween(alignment.point(d,-31,-.8),alignment.point(d,31,-.8),.0019,mat);mesh.updateMatrix();mesh.geometry.setAttribute('chainage',new THREE.Float32BufferAttribute(new Float32Array(mesh.geometry.getAttribute('position').count).fill(d),1));passages.push(mesh.geometry.applyMatrix4(mesh.matrix));
    }
    const passageGeometry=mergeGeometries(passages)!;passages.forEach(g=>g.dispose());const passageMesh=new THREE.Mesh(passageGeometry,mat);passageMesh.userData.component='crosspassage';passageMesh.userData.coarse=true;this.scene.add(passageMesh);
    this.scene.add(this.traces);
  }
  private buildLabels(){
    for(const landmark of this.route.landmarks){const el=document.createElement('button');el.className='map-label';el.textContent=landmark.name;el.type='button';el.setAttribute('aria-label',`Explore ${landmark.name}`);el.addEventListener('click',()=>this.callbacks.select(landmark.id));this.host.append(el);this.labels.push({el,landmark});}
    for(const f of this.network.features){const el=document.createElement('button');el.className='map-label network-label';el.textContent=f.name;el.type='button';el.setAttribute('aria-label',`Explore ${f.name}`);el.addEventListener('click',()=>this.inspectNetwork(f.id));this.host.append(el);this.networkLabels.push({el,id:f.id,point:this.network.focus(f.id)!});}
  }
  update(state:AppState){this.state={...state};this.terrainUniforms.terrainVisibility.value=state.terrainOpacity/100;this.requestRender();}
  private resize(){
    const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;
    // Keep 4K/Retina fill-rate affordable; HTML controls retain native-resolution text.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.6,Math.sqrt(3000000/(w*h))));
    this.renderer.setSize(w,h);const camera=this.navigation.camera;camera.aspect=w/h;
    this.renderer.getDrawingBufferSize(this.revealResolution.value);
    const panelHeight=document.querySelector('#flight-panel')?.getBoundingClientRect().height||100;
    this.host.parentElement!.style.setProperty('--hud-height',`${panelHeight}px`);
    // Keep the bird's camera centered in the full viewport.
    camera.clearViewOffset();camera.updateProjectionMatrix();
    this.lines.forEach(m=>m.resolution.set(w,h));this.requestRender();
  }
  requestRender(){
    if(this.disposed||this.raf||document.hidden)return;
    this.raf=requestAnimationFrame(time=>{
      this.raf=0;if(this.disposed||document.hidden)return;
      const moving=this.navigation.update(time),camera=this.navigation.camera,target=this.navigation.controls.target,range=this.navigation.range;
      const inside=this.underground.inside(camera.position)||this.network.inside(camera.position),ground=this.surroundings.elevation(camera.position),below=camera.position.y<ground-.02,concealed=inside||below;
      this.surroundings.setUnderground(concealed);
      this.surroundings.update(camera.position,target,range);
      const mainDistance=this.underground.update(camera.position,target),nearestNetwork=this.network.nearest(camera.position),distance=Math.min(mainDistance,nearestNetwork?.distance??Infinity);
      this.terrainUniforms.portalApproach.value=this.network.portalProximity(camera.position);
      this.networkModel.update(camera.position,inside);
      this.reveal.update(camera,!below);
      this.atmosphere.update(camera,ground,inside,below);(this.scene.background as THREE.Color).set(inside?'#101519':below?'#26333b':'#a9bdc6');
      (this.scene.fog as THREE.FogExp2).color.set(inside?'#151d22':below?'#26333b':'#a9bdc6');(this.scene.fog as THREE.FogExp2).density=inside?18:below?.18:.055;
      if(concealed)this.renderer.shadowMap.needsUpdate=false;
      else if(this.shadowsHidden||camera.position.distanceTo(this.shadowPosition)>.04||this.shadowTiles!==this.surroundings.contextCount){this.renderer.shadowMap.needsUpdate=true;this.shadowPosition.copy(camera.position);this.shadowTiles=this.surroundings.contextCount;}
      this.shadowsHidden=concealed;
      this.navigation.updateClipping(Math.abs(camera.position.y-ground),Math.min(this.underground.alignment.boreDistance(camera.position),nearestNetwork?.distance??Infinity));
      const closest=this.underground.alignment.west.nearest(target),center=this.underground.alignment.point(closest*this.underground.alignment.west.length);
      const networkTarget=this.network.nearest(target);this.terrainUniforms.revealCenter.value.copy(networkTarget&&networkTarget.distance<center.distanceTo(target)?networkTarget.point:center);
      this.terrainUniforms.revealRadius.value=THREE.MathUtils.clamp(range*.38,.12,.9);
      this.terrainUniforms.terrainOpacity.value=THREE.MathUtils.lerp(.045,.6,THREE.MathUtils.smoothstep(distance,.12,2));
      if(below)this.terrainUniforms.revealRadius.value=Math.max(.5,range*3);
      this.traces.visible=false;
      this.state.selected=this.route.landmarks.reduce((a,b)=>Math.abs(a.position-this.navigation.progress)<Math.abs(b.position-this.navigation.progress)?a:b).id;
      this.renderer.info.reset();this.renderer.render(this.scene,camera);
      // Draw the inspected system through the surroundings, preserving its own depth.
      if(this.underground.hasSelection){const background=this.scene.background;this.scene.background=null;this.renderer.autoClear=false;this.renderer.clearDepth();camera.layers.set(1);this.renderer.render(this.scene,camera);camera.layers.set(0);this.renderer.autoClear=true;this.scene.background=background;}
      this.placeLabels();
      const detail=inside?'Inside the tunnel':this.networkModel.detailCount&&nearestNetwork&&nearestNetwork.distance<mainDistance?(nearestNetwork.bore.kind==='station'?'Emergency stop':'Access & connecting tunnels'):this.underground.detailed?(distance<.23?'Tunnel systems':'Tunnel structure'):'Open landscape';
      Object.assign(this.host.dataset,{network:this.selectedNetwork,networkPaths:String(this.route.network?.paths.length||0),emergencyStops:String(this.network.stations.length),networkDetails:String(this.networkModel.detailCount),nearNetwork:nearestNetwork?.bore.feature||''});
      Object.assign(this.host.dataset,{navigation:'free-flight',camera:this.navigation.snapshot().pose.join(','),progress:this.navigation.progress.toFixed(6),playing:String(this.navigation.playing),lod:detail,tiles:String(this.surroundings.count),areas:this.surroundings.ids.join(','),buildings:String(this.surroundings.buildingCount),trees:String(this.surroundings.treeCount),streaming:String(!this.surroundings.settled),sections:String(this.underground.count),drawCalls:String(this.renderer.info.render.calls),triangles:String(this.renderer.info.render.triangles),terrainOpacity:this.terrainUniforms.terrainOpacity.value.toFixed(3),inside:String(inside)});
      if(time-this.lastEmit>100||!moving){this.lastEmit=time;this.callbacks.navigation({...this.navigation.snapshot(),detail,opacity:this.terrainUniforms.terrainOpacity.value*this.state.terrainOpacity,tiles:this.surroundings.count,sections:this.underground.count,settled:!moving});}
      if(moving)this.requestRender();
    });
  }
  private placeLabels(){
    const occupied:{x:number;y:number}[]=[],camera=this.navigation.camera;
    if(this.underground.inside(camera.position)||this.network.inside(camera.position)){for(const {el}of [...this.labels,...this.networkLabels])el.hidden=true;return;}
    for(const {el,id,point}of [...this.networkLabels].sort((a,b)=>Number(b.id===this.selectedNetwork)-Number(a.id===this.selectedNetwork))){
      const v=point.clone().project(camera),x=(v.x*.5+.5)*this.host.clientWidth,y=(-v.y*.5+.5)*this.host.clientHeight,range=point.distanceTo(camera.position);
      const show=range<9&&range>.1&&v.z>-1&&v.z<1&&x>60&&x<this.host.clientWidth-60&&y>180&&y<this.host.clientHeight-220&&!occupied.some(p=>Math.abs(p.x-x)<170&&Math.abs(p.y-y)<38);
      el.hidden=!show;el.classList.toggle('selected',id===this.selectedNetwork);el.setAttribute('aria-pressed',String(id===this.selectedNetwork));if(show){el.style.left=`${x}px`;el.style.top=`${y}px`;occupied.push({x,y});}
    }
    for(const{landmark,el}of [...this.labels].sort((a,b)=>Number(b.landmark.id===this.state.selected)-Number(a.landmark.id===this.state.selected))){
      const v=new THREE.Vector3(landmark.x,this.surroundings.elevation(landmark)+.03,landmark.z).project(camera),x=(v.x*.5+.5)*this.host.clientWidth,y=(-v.y*.5+.5)*this.host.clientHeight;
      const show=Math.hypot(landmark.x-camera.position.x,landmark.z-camera.position.z)<5&&this.navigation.range>.4&&v.z>-1&&v.z<1&&x>30&&x<this.host.clientWidth-30&&y>180&&y<this.host.clientHeight-220&&!occupied.some(p=>Math.abs(p.x-x)<130&&Math.abs(p.y-y)<30);
      el.hidden=!show;el.classList.toggle('selected',landmark.id===this.state.selected);el.setAttribute('aria-pressed',String(landmark.id===this.state.selected));if(show){el.style.left=`${x}px`;el.style.top=`${y}px`;occupied.push({x,y});}
    }
    const compass=document.querySelector<HTMLElement>('#north-arrow');if(compass)compass.style.transform=`rotate(${-THREE.MathUtils.radToDeg(this.navigation.controls.getAzimuthalAngle())}deg)`;
  }
  private pick(event:MouseEvent,approach:boolean){
    if(this.navigation.locked)return;
    const rect=this.renderer.domElement.getBoundingClientRect();this.raycaster.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),this.navigation.camera);
    const pickables:THREE.Object3D[]=[];this.scene.traverseVisible(o=>{if(o instanceof THREE.Mesh)pickables.push(o);});
    const hits=this.raycaster.intersectObjects(pickables,false);let groundHit:THREE.Vector3|undefined;
    for(const hit of hits){
      if(hit.object.userData.coarse){const d=this.underground.alignment.west.nearest(hit.point)*this.underground.alignment.west.length;if(d>this.underground.clip.value.x&&d<this.underground.clip.value.y)continue;}
      if(hit.object.userData.coarseTerrain&&this.surroundings.contains(hit.point))continue;
      if(hit.object.userData.backdrop)continue;
      if(hit.object.userData.terrain){groundHit??=hit.point;continue;}
      if(hit.object.userData.network){this.inspectNetwork(hit.object.userData.network,false);if(approach)this.navigation.frame(hit.point,.05);return;}
      const material=(hit.object as THREE.Mesh).material as THREE.Material;if(material.transparent&&material.opacity<.25)continue;
      const feature=this.surroundings.pick(hit);
      if(feature){this.inspectedFeature(feature,approach);return;}
      const id=hit.object.userData.component,component=componentById(id);
      if(component){this.underground.highlight(id);this.callbacks.inspect({...component});if(approach)this.navigation.frame(hit.point,.035);this.requestRender();return;}
    }
    if(approach&&groundHit)this.navigation.frame(groundHit,Math.max(.03,this.navigation.range*.25));
  }
  inspectComponent(id:string,frame=true){
    const component=componentById(id);if(!component)return;
    this.selectedNetwork='';this.networkModel.highlight('');
    this.underground.highlight(id);this.callbacks.inspect({...component});
    if(frame){let point=this.underground.focusPoint(this.navigation.progress,id);if(id==='access'){const nearest=this.network.bores.filter(b=>b.kind==='access'&&b.id!=='ampass-access').sort((a,b)=>a.path.at(a.path.length).distanceTo(this.navigation.camera.position)-b.path.at(b.path.length).distanceTo(this.navigation.camera.position))[0];if(nearest){point=nearest.path.at(nearest.path.length-.015);this.networkModel.highlight(nearest.feature);}}this.navigation.frame(point,['crosspassage','lining','service','access'].includes(id)?.085:id==='shaft'?.025:.014);}
    this.requestRender();
  }
  inspectNetwork(id:string,frame=true){
    const feature=this.network.feature(id),point=this.network.focus(id),bore=this.network.bores.find(b=>b.id===id);if(!feature||!point||!bore)return;
    this.underground.highlight('');this.surroundings.clearSelection();this.selectedNetwork=id;this.networkModel.highlight(id);this.callbacks.inspect({...feature});
    if(frame){const range='position'in feature?.52:Math.max(.4,bore.path.length*.65),{right,forward}=bore.path.basis(bore.path.length/2);this.navigation.travel(point.clone().addScaledVector(right,range*.72).addScaledVector(forward,range*.3).add(new THREE.Vector3(0,range*.62,0)),point);}
    this.requestRender();
  }
  enterNetwork(id:string){const bore=this.network.bores.find(b=>b.id===id);if(!bore)return;this.inspectNetwork(id,false);const d=bore.kind==='station'?bore.path.length/2:Math.min(.08,bore.path.length/2);this.navigation.travel(bore.path.offset(d,0,this.network.floorHeight(bore,d)+.00165),bore.path.offset(Math.min(bore.path.length,d+.025),0,this.network.floorHeight(bore,Math.min(bore.path.length,d+.025))+.00165));}
  clearInspection(){this.selectedNetwork='';this.networkModel.highlight('');this.underground.highlight('');this.surroundings.clearSelection();this.requestRender();}
  approachTunnel(){const p=this.underground.alignment.point(this.navigation.progress*this.underground.alignment.west.length);this.navigation.frame(p,.12);}
  enterTunnel(){const distance=this.navigation.progress*this.underground.alignment.west.length;this.navigation.travel(this.underground.alignment.point(distance,-35,-1),this.underground.alignment.point(Math.min(this.underground.alignment.west.length,distance+.025),-35,-1));}
  inspectFeature(area:string,id:string,frame=true){const selection=this.surroundings.select(area,id);if(selection)this.inspectedFeature(selection,frame);}
  private inspectedFeature(selection:FeatureSelection,approach:boolean){this.selectedNetwork='';this.networkModel.highlight('');this.underground.highlight('');this.callbacks.inspect(selection.info,selection.area);if(approach)this.navigation.frame(selection.point,selection.info.id.startsWith('tree')?.035:.065);this.requestRender();}
  focus(landmark:Landmark){const p=this.surroundings.centerFor(landmark.id)||landmark;this.navigation.frame(new THREE.Vector3(p.x,this.surroundings.elevation(p),p.z),1.2);this.navigation.progress=landmark.position;}
  reset(){this.navigation.reset();}
  zoom(factor:number){this.navigation.zoom(factor);}
  focusCanvas(){this.renderer.domElement.focus({preventScroll:true});}
  captureCamera(){return this.navigation.snapshot().pose;}
  restoreCamera(values:number[]){return this.navigation.restore(values);}
  dispose(){this.disposed=true;cancelAnimationFrame(this.raf);this.events.abort();this.observer.disconnect();this.navigation.dispose();this.underground.dispose();this.networkModel.dispose();this.detailStream.dispose();this.surroundings.dispose();const texture=(this.terrain.material as THREE.MeshStandardMaterial).map;if(texture){(texture.image as ImageBitmap)?.close?.();texture.dispose();}this.terrainUniforms.corridorMask.value.dispose();this.reveal.dispose();disposeObject(this.scene);this.renderer.dispose();this.renderer.domElement.remove();this.labels.forEach(l=>l.el.remove());this.networkLabels.forEach(l=>l.el.remove());}
}
