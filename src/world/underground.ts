import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {TunnelAlignment,CHUNK_KM,lateralOffset} from './alignment';
export {TunnelAlignment,CHUNK_KM} from './alignment';
import {TunnelModel} from '../detail/tunnel-model';
import {disposeObject} from '../detail/geometry';
import type {RouteData} from '../data/types';
import {NetworkLayout} from './network-layout';
import {boreVolume,cutGeometry,localCuts,type CutVolume} from './junction-geometry';
import type {DetailStream} from './detail-stream';

interface Chunk {model:{root:THREE.Group;groups:Map<string,THREE.Group>};start:number;end:number;center:number}
/** Display three detailed sections; retain a bounded cache for return dives. */
export class Underground {
  readonly root=new THREE.Group();readonly alignment:TunnelAlignment;
  readonly clip={value:new THREE.Vector2(1e6,-1e6)};
  private chunks=new Map<number,Chunk>();private selected='';
  private activeIndex=-1;private detail=false;
  private cutaway={value:1};
  private cache=new Map<number,Chunk>();private pending=new Set<number>();private wanted=new Set<number>();private disposed=false;
  constructor(private route:RouteData,private network?:NetworkLayout,private stream?:DetailStream,private wake=()=>{}){this.alignment=network?.alignment||new TunnelAlignment(route);this.root.name='illustrative-underground';}
  get count(){return this.chunks.size;}
  get detailed(){return this.detail;}
  get hasSelection(){return !!this.selected&&this.detail;}
  inside(camera:THREE.Vector3){const p=this.alignment.west.nearest(camera),d=p*this.alignment.west.length;return camera.distanceTo(this.alignment.point(d,-35))<.0041||camera.distanceTo(this.alignment.point(d,35))<.0041||camera.distanceTo(this.alignment.point(d,0,-12))<.003;}
  nearestDistance(camera:THREE.Vector3){const p=this.alignment.west.nearest(camera);return camera.distanceTo(this.alignment.point(p*this.alignment.west.length));}
  update(camera:THREE.Vector3,target:THREE.Vector3){
    const distance=this.nearestDistance(camera);
    this.cutaway.value=this.inside(camera)||this.network?.inside(camera)||(this.network?.portalProximity(camera)||0)>0?0:1;
    this.detail=distance<(this.detail?.8:.6);
    if(!this.detail&&(!this.stream||distance>=1.2)){this.wanted.clear();this.cancelPending();if(this.chunks.size)this.clear(!this.stream);return distance;}
    const fraction=this.alignment.west.nearest(camera.distanceTo(target)<.3?target:camera);
    const last=Math.ceil(this.alignment.west.length/CHUNK_KM)-1,index=Math.min(last,Math.floor(fraction*this.alignment.west.length/CHUNK_KM));
    const wanted=this.wanted=new Set([index,index-1,index+1].filter(i=>i>=0&&i<=last));this.cancelPending();
    if(!this.detail){if(this.chunks.size)this.clear(false);for(const i of wanted)if(!this.cache.has(i))this.request(i);return distance;}
    for(const[i,chunk]of this.chunks)if(!wanted.has(i)){this.root.remove(chunk.model.root);if(!this.stream)disposeObject(chunk.model.root);this.chunks.delete(i);}
    for(const i of wanted)if(!this.chunks.has(i)){
      const cached=this.cache.get(i);
      if(cached){this.cache.delete(i);this.cache.set(i,cached);this.chunks.set(i,cached);this.root.add(cached.model.root);this.highlight(this.selected);}
      else if(this.stream)this.request(i);
      else {const chunk=this.build(i);this.chunks.set(i,chunk);this.root.add(chunk.model.root);this.highlight(this.selected);}
    }
    this.activeIndex=index;
    let min=Infinity,max=-Infinity;
    // Clip only a contiguous run of ready sections. A pending middle section stays coarse.
    const available=[...this.chunks.keys()].sort((a,b)=>a-b),run:number[]=[];
    let anchor=this.chunks.has(index)?index:available[0];if(anchor!==undefined){run.push(anchor);for(let i=anchor-1;this.chunks.has(i);i--)run.unshift(i);for(let i=anchor+1;this.chunks.has(i);i++)run.push(i);}
    for(const [id,chunk]of this.chunks){
      chunk.model.root.visible=run.includes(id);if(!chunk.model.root.visible)continue;
      min=Math.min(min,chunk.start);max=Math.max(max,chunk.end);
      const nearby=camera.distanceTo(this.alignment.section(chunk.center).center)<.3;
      // Small fittings are resolved only when they occupy useful screen space.
      for(const[id,group]of chunk.model.groups){
        group.visible=nearby||['lining','invert','walkways','rails','crosspassage','service','shaft','access','niche'].includes(id)||id===this.selected;
        for(const child of group.children)if(child.userData.smallDetail)child.visible=nearby;
      }
    }
    this.clip.value.set(Number.isFinite(min)?min:1e6,Number.isFinite(max)?max:-1e6);return distance;
  }
  private cancelPending(){for(const i of this.pending)if(!this.wanted.has(i)){this.stream?.cancel(`main:${i}`);this.pending.delete(i);}}
  private request(index:number){
    if(this.pending.has(index))return;this.pending.add(index);
    const accepted=this.stream!.request(`main:${index}`,{kind:'main',index},async root=>{
      if(!root){this.pending.delete(index);return;}
      this.configure(root);const ready=await this.stream!.ready(root);
      this.pending.delete(index);if(!ready||this.disposed||!this.wanted.has(index)){disposeObject(root);return;}
      if(this.cache.has(index)){disposeObject(root);this.wake();return;}
      const start=index*CHUNK_KM,end=Math.min(this.alignment.west.length,start+CHUNK_KM);
      this.cache.set(index,{model:{root,groups:new Map(root.children.map(group=>[group.userData.component,group as THREE.Group]))},start,end,center:(start+end)/2});
      for(const [id,chunk]of this.cache)if(this.cache.size>6&&!this.wanted.has(id)){disposeObject(chunk.model.root);this.cache.delete(id);}
      this.wake();
    });if(!accepted)this.pending.delete(index);
  }
  /** CPU construction is also used by the worker and geometry regression tests. */
  build(index:number):Chunk{
    const start=index*CHUNK_KM,end=Math.min(this.alignment.west.length,start+CHUNK_KM),center=(start+end)/2;
    const access=!this.network&&this.route.branches.some(b=>Math.abs(this.alignment.west.nearest(b.points.at(-1)!)*this.alignment.west.length-center)<CHUNK_KM/2);
    const atStation=this.network?.stations.some(s=>Math.abs(s.position*this.alignment.west.length-center)<s.lengthM/2000+CHUNK_KM/2);
    const model=new TunnelModel({length:(end-start)*1000,shaft:index%3===1&&!atStation,access,openRoof:false,junctionCuts:!!this.network});
    const origin=this.alignment.section(center).center,sections=new Map<number,ReturnType<TunnelAlignment['section']>>();
    const worldMatrix=new THREE.Matrix4().makeScale(.001,.001,.001).setPosition(origin);
    const mouths=this.network?.mainCuts(origin,CHUNK_KM/2+.07)||[],crossing=boreVolume(this.alignment.point(center,-35,-.8),this.alignment.point(center,35,-.8),.00165);
    const shaftActive=index%3===1&&!atStation;
    const shaftCuts=shaftActive?[boreVolume(this.alignment.point(center,0,-12),this.alignment.point(center,0,-.8),.0009)]:[];
    const nicheCuts=shaftActive?[boreVolume(this.alignment.point(center+.027,1,-12),this.alignment.point(center+.027,9,-12),.002)]:[];
    const passageWalls:CutVolume[]=[],passageFloors:CutVolume[]=[];let crossesStation=false;
    if(this.network)for(const bore of [...this.network.mainBores,...this.network.bores.filter(b=>b.kind==='station')]){
      const near=bore.path.nearest(origin);if(near.distance>.07)continue;
      if(bore.kind==='station'&&near.distance<bore.radius)crossesStation=true;
      passageWalls.push(...this.network.volumes(bore,near.at-.015,near.at+.015));
      passageFloors.push(...this.network.volumes(bore,near.at-.015,near.at+.015,bore.main?(bore.kind==='rail'?.003095:.0021):this.network.floorWidth(bore,near.at),true));
    }
    const liningCuts=localCuts([...mouths,...(this.network?[crossing,...shaftCuts,...nicheCuts]:[])],worldMatrix),fittingCuts=localCuts(mouths,worldMatrix),crossWalls=localCuts([...passageWalls,...shaftCuts],worldMatrix),crossFloors=localCuts([...passageFloors,...shaftCuts],worldMatrix);
    const shaftWalls=localCuts([...passageWalls,crossing],worldMatrix),nicheWalls=localCuts(passageWalls,worldMatrix);
    const railMouths=localCuts(this.network?.railMouthCuts(origin,CHUNK_KM/2+.07)||[],worldMatrix);
    const warp=(p:THREE.Vector3)=>{
      const z=+p.z.toFixed(5);let s=sections.get(z);if(!s){s=this.alignment.section(center+z/1000);sections.set(z,s);}
      const x=lateralOffset(p.x,s.width*1000);
      return new THREE.Vector3((s.center.x-origin.x)*1000+s.right.x*x,p.y+(s.center.y-origin.y)*1000,(s.center.z-origin.z)*1000+s.right.z*x);
    };
    const instance=new THREE.Matrix4();
    for(const[id,group]of model.groups){
      const batches=new Map<THREE.Material,THREE.BufferGeometry[]>(),smallMaterials=new Set<THREE.Material>();
      for(const object of [...group.children]){
        if(!(object instanceof THREE.Mesh))continue;
        object.updateMatrix();const material=object.material as THREE.Material;
        if(object instanceof THREE.InstancedMesh){
          let kept=0;
          for(let i=0;i<object.count;i++){
            object.getMatrixAt(i,instance);const source=object.matrix.clone().multiply(instance),p=new THREE.Vector3().setFromMatrixPosition(source),at=warp(p);
            if(id==='lining'&&liningCuts.some(c=>c.planes.every(plane=>plane.distanceToPoint(at)<4.4)))continue;
            const x=warp(p.clone().add(new THREE.Vector3(1,0,0))).sub(at),z=warp(p.clone().add(new THREE.Vector3(0,0,1))).sub(at);
            const linear=new THREE.Matrix4().makeBasis(x,new THREE.Vector3(0,1,0),z);source.setPosition(0,0,0);linear.multiply(source).setPosition(at);object.setMatrixAt(kept++,linear);
          }
          object.count=kept;
          object.position.set(0,0,0);object.rotation.set(0,0,0);object.scale.set(1,1,1);object.updateMatrix();
          object.instanceMatrix.needsUpdate=true;object.computeBoundingSphere();object.computeBoundingBox();object.userData.smallDetail=true;continue;
        }
        if(!batches.has(material))batches.set(material,[]);
        if(object instanceof THREE.InstancedMesh)smallMaterials.add(material);
        const n=object instanceof THREE.InstancedMesh?object.count:1;
        for(let i=0;i<n;i++){
          if(object instanceof THREE.InstancedMesh)object.getMatrixAt(i,instance);else instance.identity();
          const geometry=object.geometry.clone().applyMatrix4(object.matrix.clone().multiply(instance));
          const nonIndexed=geometry.index?geometry.toNonIndexed():geometry;
          const positions=nonIndexed.getAttribute('position'),normals=nonIndexed.getAttribute('normal'),out:number[]=[],normalOut:number[]=[],heightOut:number[]=[];
          const triangle=(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,na:THREE.Vector3,nb:THREE.Vector3,nc:THREE.Vector3,depth=0)=>{
            const ab=Math.abs(a.z-b.z),bc=Math.abs(b.z-c.z),ca=Math.abs(c.z-a.z);
            if(Math.max(ab,bc,ca)>14&&depth<12){
              if(ab>=bc&&ab>=ca){const m=a.clone().add(b).multiplyScalar(.5),nm=na.clone().add(nb).normalize();triangle(a,m,c,na,nm,nc,depth+1);triangle(m,b,c,nm,nb,nc,depth+1);}
              else if(bc>=ca){const m=b.clone().add(c).multiplyScalar(.5),nm=nb.clone().add(nc).normalize();triangle(a,b,m,na,nb,nm,depth+1);triangle(a,m,c,na,nm,nc,depth+1);}
              else{const m=c.clone().add(a).multiplyScalar(.5),nm=nc.clone().add(na).normalize();triangle(a,b,m,na,nb,nm,depth+1);triangle(m,b,c,nm,nb,nc,depth+1);}
            }else for(const[p,n]of [[a,na],[b,nb],[c,nc]]){const world=warp(p);if(id==='crosspassage'&&material.userData.tunnelFloor&&crossesStation)world.y-=.125*(1-THREE.MathUtils.smoothstep(Math.abs(p.x),3,8));out.push(...world.toArray());heightOut.push(p.y);const right=sections.get(+p.z.toFixed(5))!.right;normalOut.push(right.x*n.x-right.z*n.z,n.y,right.z*n.x+right.x*n.z);}
          };
          for(let v=0;v<positions.count;v+=3)triangle(new THREE.Vector3().fromBufferAttribute(positions,v),new THREE.Vector3().fromBufferAttribute(positions,v+1),new THREE.Vector3().fromBufferAttribute(positions,v+2),new THREE.Vector3().fromBufferAttribute(normals,v),new THREE.Vector3().fromBufferAttribute(normals,v+1),new THREE.Vector3().fromBufferAttribute(normals,v+2));
          const warped=new THREE.BufferGeometry();warped.setAttribute('position',new THREE.Float32BufferAttribute(out,3));warped.setAttribute('normal',new THREE.Float32BufferAttribute(normalOut,3));warped.setAttribute('sectionHeight',new THREE.Float32BufferAttribute(heightOut,1));
          const cuts=id==='crosspassage'?(material.userData.tunnelFloor?crossFloors:crossWalls):id==='shaft'?shaftWalls:id==='niche'?nicheWalls:id==='walkways'?railMouths:id==='service'&&material.userData.tunnelFloor?[]:['lining','service','cables','firewater','lighting','power'].includes(id)?liningCuts:id==='doors'?fittingCuts:[];
          batches.get(material)!.push(cutGeometry(warped,cuts));
          if(nonIndexed!==geometry)nonIndexed.dispose();geometry.dispose();
        }
        object.geometry.dispose();group.remove(object);
      }
      for(const[material,geometries]of batches){const merged=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());if(merged){const mesh=new THREE.Mesh(merged,material);mesh.userData.component=id;mesh.userData.smallDetail=smallMaterials.has(material);group.add(mesh);}}
    }
    this.configure(model.root);
    model.root.scale.setScalar(.001);model.root.position.copy(origin);model.root.name=`tunnel-section-${index}`;
    return {model,start,end,center};
  }
  private configure(root:THREE.Group){
    const configured=new Set<THREE.Material>();
    for(const group of root.children){const id=group.userData.component;group.traverse(o=>{if(!(o instanceof THREE.Mesh))return;const m=o.material as THREE.MeshStandardMaterial;if(configured.has(m))return;configured.add(m);
      const roof=['lining','service','crosspassage'].includes(id),roofY=id==='service'?-12:id==='crosspassage'?-.8:0;
      m.onBeforeCompile=shader=>{
        shader.uniforms.openRoof=this.cutaway;
        shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>\nvarying vec3 tunnelWorld;${roof?'attribute float sectionHeight; varying float tunnelHeight;':''}`).replace('#include <worldpos_vertex>',`#include <worldpos_vertex>\nvec4 tp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ntp=instanceMatrix*tp;\n#endif\ntunnelWorld=(modelMatrix*tp).xyz;${roof?'tunnelHeight=sectionHeight;':''}`);
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 tunnelWorld;uniform float openRoof;${roof?'varying float tunnelHeight;':''}`).replace('#include <color_fragment>',`#include <color_fragment>\n${roof?`if(openRoof>.5&&tunnelHeight>${roofY+.3})discard;`:''}\nfloat grain=fract(sin(dot(floor(tunnelWorld*18000.),vec3(12.9898,78.233,37.719)))*43758.5453);float patches=sin(tunnelWorld.x*1700.)*sin(tunnelWorld.y*1100.)*sin(tunnelWorld.z*2200.);diffuseColor.rgb*=.96+grain*.05+patches*.025;`);
      };m.customProgramCacheKey=()=>`tunnel-surface-${id}`;
    });}
  }
  highlight(id:string){
    this.selected=id;
    for(const {model}of this.chunks.values()){
      for(const[key,group]of model.groups)group.traverse(o=>{
        if(!(o instanceof THREE.Mesh))return;const m=o.material as THREE.MeshStandardMaterial;
        const ghost=!!id&&key!==id&&['lining','invert','walkways','service','crosspassage'].includes(key);
        const selected=key===id;
        if(m.emissive&&key!=='lighting'){m.emissive.set(selected?'#224951':'#000000');m.emissiveIntensity=selected?.7:0;}
        m.transparent=ghost;m.opacity=ghost?.14:1;m.depthWrite=!ghost;m.depthTest=true;m.forceSinglePass=true;
        o.layers.set(selected?1:0);
      });
    }
  }
  focusPoint(progress:number,id?:string){
    const index=Math.min(Math.ceil(this.alignment.west.length/CHUNK_KM)-1,Math.floor(progress*this.alignment.west.length/CHUNK_KM));
    const center=Math.min(this.alignment.west.length,index*CHUNK_KM+CHUNK_KM/2);
    if(id==='shaft'||id==='niche'){
      const shaftIndex=Math.max(1,Math.min(Math.floor((this.alignment.west.length/CHUNK_KM-2)/3)*3+1,Math.round((index-1)/3)*3+1));
      return this.alignment.point(shaftIndex*CHUNK_KM+CHUNK_KM/2+(id==='niche'?.027:0),id==='niche'?5:0,id==='niche'?-12:-7);
    }
    if(id==='access'){
      const nearest=this.route.branches.map(b=>this.alignment.west.nearest(b.points.at(-1)!)).sort((a,b)=>Math.abs(a-progress)-Math.abs(b-progress))[0];
      const at=Math.floor(nearest*this.alignment.west.length/CHUNK_KM)*CHUNK_KM+CHUNK_KM/2-.03;
      return this.alignment.point(at,-49,-.7);
    }
    const x=id==='service'||id==='crosspassage'?0:id==='doors'?-31:id==='firewater'||id==='lighting'?-31.74:id==='cables'?-37.68:id==='drainage'?-33.4:-35;
    const y=id==='service'?-12:id==='drainage'?-3.42:id==='power'?2:id==='crosspassage'?-.8:-1.6;
    return this.alignment.point(center,x,y);
  }
  get activeSection(){return this.activeIndex;}
  private clear(release=true){if(release)this.chunks.forEach(c=>disposeObject(c.model.root));this.chunks.clear();this.root.clear();this.clip.value.set(1e6,-1e6);this.activeIndex=-1;}
  get cachedCount(){return this.cache.size;}
  dispose(){this.disposed=true;this.wanted.clear();this.cancelPending();this.clear(!this.stream);this.cache.forEach(c=>disposeObject(c.model.root));this.cache.clear();}
}
