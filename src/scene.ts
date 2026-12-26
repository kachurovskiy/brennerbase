import * as THREE from 'three';
import {Line2} from 'three/addons/lines/Line2.js';
import {LineGeometry} from 'three/addons/lines/LineGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {sampleMeshHeight} from './data/terrain';
import type {AppState,Landmark,Point,RouteData,TerrainMeta} from './data/types';
import {Navigation,type NavigationSnapshot} from './world/navigation';
import {Surroundings,type FeatureSelection} from './world/surroundings';
import {Underground,CHUNK_KM} from './world/underground';
import {componentById} from './detail/catalog';
import {cylinderBetween,disposeObject} from './detail/geometry';
import type {PickInfo} from './detail/types';

export interface SceneSnapshot extends NavigationSnapshot {detail:string;opacity:number;tiles:number;sections:number;settled:boolean}
interface Callbacks {select:(id:string)=>void;inspect:(info:PickInfo,area?:string)=>void;status:(message:string)=>void;features:()=>void;navigation:(snapshot:SceneSnapshot)=>void;lost:()=>void}

export class AtlasScene {
  readonly navigation:Navigation;
  readonly surroundings:Surroundings;
  private scene=new THREE.Scene();private renderer:THREE.WebGLRenderer;
  private underground:Underground;
  private terrain:THREE.Mesh;
  private lines:LineMaterial[]=[];private traces=new THREE.Group();private access=new THREE.Group();
  private labels:{el:HTMLButtonElement;landmark:Landmark}[]=[];
  private observer:ResizeObserver;private events=new AbortController();private raf=0;private disposed=false;
  private state:AppState;private lastEmit=0;private pointer=new THREE.Vector2();private raycaster=new THREE.Raycaster();
  private terrainUniforms={terrainOpacity:{value:.7},terrainVisibility:{value:1},revealCenter:{value:new THREE.Vector3()},revealRadius:{value:50}};

  constructor(private host:HTMLElement,private meta:TerrainMeta,private heights:Uint16Array,private route:RouteData,state:AppState,private callbacks:Callbacks){
    this.state={...state};this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.6));this.renderer.setClearColor(0x000000,0);
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.05;
    this.renderer.info.autoReset=false;this.raycaster.layers.enable(1);
    const canvas=this.renderer.domElement;canvas.tabIndex=0;
    canvas.setAttribute('aria-label','Continuous 3D atlas. Drag to orbit, right drag to look, scroll to zoom, W A S D to fly, Q and E to descend and ascend. Space follows the route; Escape pauses. Double click a feature to approach it.');
    host.prepend(canvas);
    this.scene.add(new THREE.HemisphereLight(0xc8e3ee,0x35463c,2.4));
    const sun=new THREE.DirectionalLight(0xffedcd,3);sun.position.set(-25,50,-20);this.scene.add(sun);
    const fill=new THREE.DirectionalLight(0x9ccbd6,1.2);fill.position.set(30,-5,35);this.scene.add(fill);
    this.scene.traverse(o=>{if(o instanceof THREE.Light)o.layers.enable(1);});
    this.underground=new Underground(route);this.scene.add(this.underground.root);
    this.surroundings=new Surroundings(p=>this.coarseGround(p),()=>this.requestRender(),callbacks.status,callbacks.features,mesh=>this.configureTerrain(mesh));
    this.scene.add(this.surroundings.root);
    this.terrain=this.makeTerrain();this.terrain.userData.coarseTerrain=true;this.configureTerrain(this.terrain,true);this.scene.add(this.terrain);
    this.navigation=new Navigation(canvas,route,meta,p=>this.surroundings.elevation(p),()=>this.requestRender());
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
    const material=mesh.material as THREE.MeshStandardMaterial;material.transparent=true;material.depthWrite=false;material.forceSinglePass=true;mesh.renderOrder=3;mesh.userData.terrain=true;
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,this.terrainUniforms,{tileHoles:this.surroundings.holes});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 atlasWorld;').replace('#include <begin_vertex>','#include <begin_vertex>\natlasWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 atlasWorld; uniform float terrainOpacity; uniform float terrainVisibility; uniform vec3 revealCenter; uniform float revealRadius; uniform vec3 tileHoles[2];');
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        ${coarse?'for(int i=0;i<2;i++){if(abs(atlasWorld.x-tileHoles[i].x)<tileHoles[i].z && abs(atlasWorld.z-tileHoles[i].y)<tileHoles[i].z)discard;}':''}
        float outside=smoothstep(revealRadius*.35,revealRadius,distance(atlasWorld.xz,revealCenter.xz));
        diffuseColor.a*=mix(terrainOpacity,.94,outside)*terrainVisibility;
        float band=abs(fract(atlasWorld.y*4.0+.5)-.5);
        diffuseColor.rgb*=1.0-.08*(1.0-smoothstep(0.0,max(fwidth(atlasWorld.y*4.0),.002),band));`);
    };
    material.customProgramCacheKey=()=>coarse?'atlas-terrain-coarse':'atlas-terrain-local';material.needsUpdate=true;
  }
  private clipCoarse(material:THREE.Material){
    material.onBeforeCompile=shader=>{
      shader.uniforms.detailBounds=this.underground.clip;
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float atlasZ;').replace('#include <begin_vertex>','#include <begin_vertex>\natlasZ=(modelMatrix*vec4(transformed,1.0)).z;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float atlasZ; uniform vec2 detailBounds;').replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(atlasZ>detailBounds.x && atlasZ<detailBounds.y)discard;');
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
      const curve=new Curve(x,y),geometry=new THREE.TubeGeometry(curve,Math.ceil(length/.03),radius,8,false);
      const material=new THREE.MeshStandardMaterial({color,roughness:.8});this.clipCoarse(material);
      const mesh=new THREE.Mesh(geometry,material);mesh.userData.component=id;mesh.userData.coarse=true;this.scene.add(mesh);
      this.line(Array.from({length:600},(_,i)=>curve.getPoint(i/599)),color,this.traces);
    }
    const passages:THREE.BufferGeometry[]=[],mat=new THREE.MeshStandardMaterial({color:0xb8a68d,roughness:.85});this.clipCoarse(mat);
    for(let d=CHUNK_KM/2;d<length;d+=CHUNK_KM){
      const mesh=cylinderBetween(alignment.point(d,-31,-.8),alignment.point(d,31,-.8),.0019,mat);mesh.updateMatrix();passages.push(mesh.geometry.applyMatrix4(mesh.matrix));
    }
    const passageGeometry=mergeGeometries(passages)!;passages.forEach(g=>g.dispose());const passageMesh=new THREE.Mesh(passageGeometry,mat);passageMesh.userData.component='crosspassage';passageMesh.userData.coarse=true;this.scene.add(passageMesh);
    for(const branch of this.route.branches)this.line(branch.points.map((p,i)=>new THREE.Vector3(p.x,THREE.MathUtils.lerp(this.coarseGround(branch.points[0]),this.route.displayHeightM/1000,i/(branch.points.length-1)),p.z)),0xe1b57f,this.access);
    this.scene.add(this.traces,this.access);
  }
  private buildLabels(){
    for(const landmark of this.route.landmarks){const el=document.createElement('button');el.className='map-label';el.textContent=landmark.name;el.type='button';el.setAttribute('aria-label',`Explore ${landmark.name}`);el.addEventListener('click',()=>this.callbacks.select(landmark.id));this.host.append(el);this.labels.push({el,landmark});}
  }
  update(state:AppState){this.state={...state};this.terrainUniforms.terrainVisibility.value=state.terrainOpacity/100;this.requestRender();}
  private resize(){
    const w=this.host.clientWidth,h=this.host.clientHeight;if(!w||!h)return;
    this.renderer.setSize(w,h);const camera=this.navigation.camera,previousAspect=camera.aspect;camera.aspect=w/h;
    const panelHeight=document.querySelector('#flight-panel')?.getBoundingClientRect().height||140;
    this.host.parentElement!.style.setProperty('--hud-height',`${panelHeight}px`);
    // Frame the subject in the usable canvas above the navigation panel.
    const offset=Math.max(0,(panelHeight+(w<650?12:22)-76)/2);
    camera.setViewOffset(w,h,0,Math.round(offset),w,h);camera.updateProjectionMatrix();
    if(Math.abs(previousAspect-camera.aspect)>.001&&this.navigation.range>30)this.navigation.zoom(Math.max(1,.76/previousAspect)/Math.max(1,.76/camera.aspect));
    this.lines.forEach(m=>m.resolution.set(w,h));this.requestRender();
  }
  requestRender(){
    if(this.disposed||this.raf||document.hidden)return;
    this.raf=requestAnimationFrame(time=>{
      this.raf=0;if(this.disposed||document.hidden)return;
      const moving=this.navigation.update(time),camera=this.navigation.camera,target=this.navigation.controls.target,range=this.navigation.range;
      this.surroundings.update(camera.position,target,range);
      const distance=this.underground.update(camera.position,target);
      this.navigation.updateClipping(Math.abs(camera.position.y-this.surroundings.elevation(camera.position)),distance);
      const closest=this.underground.alignment.west.nearest(target),center=this.underground.alignment.point(closest*this.underground.alignment.west.length);
      this.terrainUniforms.revealCenter.value.copy(center);
      this.terrainUniforms.revealRadius.value=THREE.MathUtils.clamp(range*.8,.12,80);
      this.terrainUniforms.terrainOpacity.value=THREE.MathUtils.lerp(.06,.68,THREE.MathUtils.smoothstep(distance,.12,3));
      if(camera.position.y<this.surroundings.elevation(camera.position)-.02)this.terrainUniforms.revealRadius.value=Math.max(.5,range*3);
      this.traces.visible=!this.underground.detailed;this.access.visible=range>.3;
      this.state.selected=this.route.landmarks.reduce((a,b)=>Math.abs(a.position-this.navigation.progress)<Math.abs(b.position-this.navigation.progress)?a:b).id;
      this.renderer.info.reset();this.renderer.render(this.scene,camera);
      // Draw the inspected system through the surroundings, preserving its own depth.
      if(this.underground.hasSelection){this.renderer.autoClear=false;this.renderer.clearDepth();camera.layers.set(1);this.renderer.render(this.scene,camera);camera.layers.set(0);this.renderer.autoClear=true;}
      this.placeLabels();
      const detail=this.underground.detailed?(distance<.23?'Tunnel systems':'Tunnel structure'):this.surroundings.count?'Buildings & landscape':'Alpine corridor';
      Object.assign(this.host.dataset,{navigation:'continuous',camera:this.navigation.snapshot().pose.join(','),progress:this.navigation.progress.toFixed(6),playing:String(this.navigation.playing),lod:detail,tiles:String(this.surroundings.count),areas:this.surroundings.ids.join(','),sections:String(this.underground.count),drawCalls:String(this.renderer.info.render.calls),triangles:String(this.renderer.info.render.triangles),terrainOpacity:this.terrainUniforms.terrainOpacity.value.toFixed(3)});
      if(time-this.lastEmit>100||!moving){this.lastEmit=time;this.callbacks.navigation({...this.navigation.snapshot(),detail,opacity:this.terrainUniforms.terrainOpacity.value*this.state.terrainOpacity,tiles:this.surroundings.count,sections:this.underground.count,settled:!moving});}
      if(moving)this.requestRender();
    });
  }
  private placeLabels(){
    const occupied:{x:number;y:number}[]=[],camera=this.navigation.camera;
    for(const{landmark,el}of [...this.labels].sort((a,b)=>Number(b.landmark.id===this.state.selected)-Number(a.landmark.id===this.state.selected))){
      const v=new THREE.Vector3(landmark.x,this.surroundings.elevation(landmark)+.03,landmark.z).project(camera),x=(v.x*.5+.5)*this.host.clientWidth,y=(-v.y*.5+.5)*this.host.clientHeight;
      const show=this.navigation.range>.4&&v.z>-1&&v.z<1&&x>30&&x<this.host.clientWidth-30&&y>65&&y<this.host.clientHeight-100&&!occupied.some(p=>Math.abs(p.x-x)<130&&Math.abs(p.y-y)<30);
      el.hidden=!show;el.classList.toggle('selected',landmark.id===this.state.selected);el.setAttribute('aria-pressed',String(landmark.id===this.state.selected));if(show){el.style.left=`${x}px`;el.style.top=`${y}px`;occupied.push({x,y});}
    }
    const compass=document.querySelector<HTMLElement>('#north-arrow');if(compass)compass.style.transform=`rotate(${-THREE.MathUtils.radToDeg(this.navigation.controls.getAzimuthalAngle())}deg)`;
  }
  private pick(event:MouseEvent,approach:boolean){
    const rect=this.renderer.domElement.getBoundingClientRect();this.raycaster.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),this.navigation.camera);
    const pickables:THREE.Object3D[]=[];this.scene.traverseVisible(o=>{if(o instanceof THREE.Mesh)pickables.push(o);});
    const hits=this.raycaster.intersectObjects(pickables,false);let groundHit:THREE.Vector3|undefined;
    for(const hit of hits){
      if(hit.object.userData.coarse&&hit.point.z>this.underground.clip.value.x&&hit.point.z<this.underground.clip.value.y)continue;
      if(hit.object.userData.coarseTerrain&&this.surroundings.contains(hit.point))continue;
      if(hit.object.userData.terrain){groundHit??=hit.point;continue;}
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
    this.underground.highlight(id);this.callbacks.inspect({...component});
    if(frame){const point=this.underground.focusPoint(this.navigation.progress,id);this.navigation.frame(point,['crosspassage','lining','service'].includes(id)?.085:id==='shaft'?.025:.014);}
    this.requestRender();
  }
  clearInspection(){this.underground.highlight('');this.surroundings.clearSelection();this.requestRender();}
  approachTunnel(){const p=this.underground.alignment.point(this.navigation.progress*this.underground.alignment.west.length);this.navigation.frame(p,.12);}
  inspectFeature(area:string,id:string,frame=true){const selection=this.surroundings.select(area,id);if(selection)this.inspectedFeature(selection,frame);}
  private inspectedFeature(selection:FeatureSelection,approach:boolean){this.underground.highlight('');this.callbacks.inspect(selection.info,selection.area);if(approach)this.navigation.frame(selection.point,selection.info.id.startsWith('tree')?.035:.065);this.requestRender();}
  focus(landmark:Landmark){const p=this.surroundings.centerFor(landmark.id)||landmark;this.navigation.frame(new THREE.Vector3(p.x,this.surroundings.elevation(p),p.z),1.2);this.navigation.progress=landmark.position;}
  reset(){this.navigation.reset();}
  zoom(factor:number){this.navigation.zoom(factor);}
  focusCanvas(){this.renderer.domElement.focus({preventScroll:true});}
  captureCamera(){return this.navigation.snapshot().pose;}
  restoreCamera(values:number[]){return this.navigation.restore(values);}
  dispose(){this.disposed=true;cancelAnimationFrame(this.raf);this.events.abort();this.observer.disconnect();this.navigation.dispose();this.underground.dispose();this.surroundings.dispose();disposeObject(this.scene);this.renderer.dispose();this.renderer.domElement.remove();this.labels.forEach(l=>l.el.remove());}
}
