import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {FlightPath} from '../flight/path';
import {TunnelModel} from '../detail/tunnel-model';
import {disposeObject} from '../detail/geometry';
import type {RouteData} from '../data/types';

export const CHUNK_KM=.333;
function lateralOffset(x:number,width:number){
  if(x<=-30.6)return-width/2+x+35;
  if(x>=30.6)return width/2+x-35;
  if(Math.abs(x)<=3.3)return x;
  return Math.sign(x)*(3.3+(Math.abs(x)-3.3)*(width/2-7.7)/27.3);
}
/** Horizontal mapping only. The constant vertical level is explicitly illustrative. */
export class TunnelAlignment {
  readonly west:FlightPath;readonly east:FlightPath;
  constructor(readonly route:RouteData){this.west=new FlightPath(route.tubes?.[0].points||route.main);this.east=new FlightPath(route.tubes?.[1].points||route.main);}
  section(distance:number){
    const w=this.west.at(distance/this.west.length),e=this.east.at(this.east.nearest(w));
    let dx=e.x-w.x,dz=e.z-w.z,width=Math.hypot(dx,dz);
    if(width<.008){const angle=this.west.heading(distance/this.west.length);dx=Math.cos(angle)*.07;dz=-Math.sin(angle)*.07;width=.07;}
    return{center:new THREE.Vector3(w.x+dx/2,this.route.displayHeightM/1000,w.z+dz/2),right:new THREE.Vector3(dx/width,0,dz/width),width};
  }
  point(distance:number,x=0,y=0){
    const s=this.section(distance),width=s.width*1000;
    // Keep each 8.1 m bore circular; stretch only the connection between the bores.
    const lateral=lateralOffset(x,width);
    return s.center.addScaledVector(s.right,lateral/1000).add(new THREE.Vector3(0,y/1000,0));
  }
}

interface Chunk {model:TunnelModel;start:number;end:number;center:number}
/** Bounded sliding window: only three detailed sections exist, wherever the visitor flies. */
export class Underground {
  readonly root=new THREE.Group();readonly alignment:TunnelAlignment;
  readonly clip={value:new THREE.Vector2(1e6,-1e6)};
  private chunks=new Map<number,Chunk>();private selected='';
  private activeIndex=-1;private detail=false;
  private cutaway={value:1};
  constructor(private route:RouteData){this.alignment=new TunnelAlignment(route);this.root.name='illustrative-underground';}
  get count(){return this.chunks.size;}
  get detailed(){return this.detail;}
  get hasSelection(){return !!this.selected&&this.detail;}
  inside(camera:THREE.Vector3){const p=this.alignment.west.nearest(camera),d=p*this.alignment.west.length;return camera.distanceTo(this.alignment.point(d,-35))<.0041||camera.distanceTo(this.alignment.point(d,35))<.0041||camera.distanceTo(this.alignment.point(d,0,-12))<.003;}
  nearestDistance(camera:THREE.Vector3){const p=this.alignment.west.nearest(camera);return camera.distanceTo(this.alignment.point(p*this.alignment.west.length));}
  update(camera:THREE.Vector3,target:THREE.Vector3){
    const distance=this.nearestDistance(camera);
    this.cutaway.value=this.inside(camera)?0:1;
    this.detail=distance<(this.detail?.8:.6);
    if(!this.detail){if(this.chunks.size)this.clear();return distance;}
    const fraction=this.alignment.west.nearest(camera.distanceTo(target)<.3?target:camera);
    const last=Math.ceil(this.alignment.west.length/CHUNK_KM)-1,index=Math.min(last,Math.floor(fraction*this.alignment.west.length/CHUNK_KM));
    const wanted=new Set([index-1,index,index+1].filter(i=>i>=0&&i<=last));
    for(const[i,chunk]of this.chunks)if(!wanted.has(i)){this.root.remove(chunk.model.root);disposeObject(chunk.model.root);this.chunks.delete(i);}
    for(const i of wanted)if(!this.chunks.has(i))this.add(i);
    this.activeIndex=index;
    let min=Infinity,max=-Infinity;
    for(const chunk of this.chunks.values()){
      const a=this.alignment.section(chunk.start).center.z,b=this.alignment.section(chunk.end).center.z;min=Math.min(min,a,b);max=Math.max(max,a,b);
      // Small fittings are resolved only when they occupy useful screen space.
      for(const[id,group]of chunk.model.groups){
        const nearby=camera.distanceTo(this.alignment.section(chunk.center).center)<.3;
        group.visible=nearby||['lining','invert','walkways','rails','crosspassage','service','shaft','access','niche'].includes(id)||id===this.selected;
        for(const child of group.children)if(child.userData.smallDetail)child.visible=nearby;
      }
    }
    this.clip.value.set(min,max);return distance;
  }
  private add(index:number){
    const start=index*CHUNK_KM,end=Math.min(this.alignment.west.length,start+CHUNK_KM),center=(start+end)/2;
    const access=this.route.branches.some(b=>Math.abs(this.alignment.west.nearest(b.points.at(-1)!)*this.alignment.west.length-center)<CHUNK_KM/2);
    const model=new TunnelModel({length:(end-start)*1000,shaft:index%3===1,access,openRoof:false});
    const origin=this.alignment.section(center).center,sections=new Map<number,ReturnType<TunnelAlignment['section']>>();
    const warp=(p:THREE.Vector3)=>{
      const z=+p.z.toFixed(5);let s=sections.get(z);if(!s){s=this.alignment.section(center+z/1000);sections.set(z,s);}
      const x=lateralOffset(p.x,s.width*1000);
      return new THREE.Vector3((s.center.x-origin.x)*1000+s.right.x*x,p.y,(s.center.z-origin.z)*1000+s.right.z*x);
    };
    const instance=new THREE.Matrix4();
    for(const[id,group]of model.groups){
      const batches=new Map<THREE.Material,THREE.BufferGeometry[]>(),smallMaterials=new Set<THREE.Material>();
      for(const object of [...group.children]){
        if(!(object instanceof THREE.Mesh))continue;
        object.updateMatrix();const material=object.material as THREE.Material;
        if(object instanceof THREE.InstancedMesh){
          for(let i=0;i<object.count;i++){
            object.getMatrixAt(i,instance);const source=object.matrix.clone().multiply(instance),p=new THREE.Vector3().setFromMatrixPosition(source),at=warp(p);
            const x=warp(p.clone().add(new THREE.Vector3(1,0,0))).sub(at),z=warp(p.clone().add(new THREE.Vector3(0,0,1))).sub(at);
            const linear=new THREE.Matrix4().makeBasis(x,new THREE.Vector3(0,1,0),z);source.setPosition(0,0,0);linear.multiply(source).setPosition(at);object.setMatrixAt(i,linear);
          }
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
          const positions=nonIndexed.getAttribute('position'),normals=nonIndexed.getAttribute('normal'),out:number[]=[],normalOut:number[]=[];
          const triangle=(a:THREE.Vector3,b:THREE.Vector3,c:THREE.Vector3,na:THREE.Vector3,nb:THREE.Vector3,nc:THREE.Vector3,depth=0)=>{
            const ab=Math.abs(a.z-b.z),bc=Math.abs(b.z-c.z),ca=Math.abs(c.z-a.z);
            if(Math.max(ab,bc,ca)>14&&depth<12){
              if(ab>=bc&&ab>=ca){const m=a.clone().add(b).multiplyScalar(.5),nm=na.clone().add(nb).normalize();triangle(a,m,c,na,nm,nc,depth+1);triangle(m,b,c,nm,nb,nc,depth+1);}
              else if(bc>=ca){const m=b.clone().add(c).multiplyScalar(.5),nm=nb.clone().add(nc).normalize();triangle(a,b,m,na,nb,nm,depth+1);triangle(a,m,c,na,nm,nc,depth+1);}
              else{const m=c.clone().add(a).multiplyScalar(.5),nm=nc.clone().add(na).normalize();triangle(a,b,m,na,nb,nm,depth+1);triangle(m,b,c,nm,nb,nc,depth+1);}
            }else for(const[p,n]of [[a,na],[b,nb],[c,nc]]){out.push(...warp(p).toArray());const right=sections.get(+p.z.toFixed(5))!.right;normalOut.push(right.x*n.x-right.z*n.z,n.y,right.z*n.x+right.x*n.z);}
          };
          for(let v=0;v<positions.count;v+=3)triangle(new THREE.Vector3().fromBufferAttribute(positions,v),new THREE.Vector3().fromBufferAttribute(positions,v+1),new THREE.Vector3().fromBufferAttribute(positions,v+2),new THREE.Vector3().fromBufferAttribute(normals,v),new THREE.Vector3().fromBufferAttribute(normals,v+1),new THREE.Vector3().fromBufferAttribute(normals,v+2));
          const warped=new THREE.BufferGeometry();warped.setAttribute('position',new THREE.Float32BufferAttribute(out,3));warped.setAttribute('normal',new THREE.Float32BufferAttribute(normalOut,3));batches.get(material)!.push(warped);
          if(nonIndexed!==geometry)nonIndexed.dispose();geometry.dispose();
        }
        object.geometry.dispose();group.remove(object);
      }
      for(const[material,geometries]of batches){const merged=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());if(merged){const mesh=new THREE.Mesh(merged,material);mesh.userData.component=id;mesh.userData.smallDetail=smallMaterials.has(material);group.add(mesh);}}
    }
    const configured=new Set<THREE.Material>();
    for(const[id,group]of model.groups)group.traverse(o=>{if(!(o instanceof THREE.Mesh))return;const m=o.material as THREE.MeshStandardMaterial;if(configured.has(m))return;configured.add(m);
      const roof=['lining','service','crosspassage'].includes(id),roofY=this.route.displayHeightM/1000+(id==='service'?-.012:id==='crosspassage'?-.0008:0);
      m.onBeforeCompile=shader=>{shader.uniforms.openRoof=this.cutaway;shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 tunnelWorld;').replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvec4 tp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\ntp=instanceMatrix*tp;\n#endif\ntunnelWorld=(modelMatrix*tp).xyz;');shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 tunnelWorld;uniform float openRoof;').replace('#include <color_fragment>',`#include <color_fragment>\n${roof?`if(openRoof>.5&&tunnelWorld.y>${roofY+.0003})discard;`:''}\nfloat grain=fract(sin(dot(floor(tunnelWorld*18000.),vec3(12.9898,78.233,37.719)))*43758.5453);float patches=sin(tunnelWorld.x*1700.)*sin(tunnelWorld.y*1100.)*sin(tunnelWorld.z*2200.);diffuseColor.rgb*=.96+grain*.05+patches*.025;`);};m.customProgramCacheKey=()=>`tunnel-surface-${id}`;
    });
    model.root.scale.setScalar(.001);model.root.position.copy(origin);model.root.name=`tunnel-section-${index}`;
    this.root.add(model.root);this.chunks.set(index,{model,start,end,center});this.highlight(this.selected);
  }
  highlight(id:string){
    this.selected=id;
    for(const {model}of this.chunks.values()){
      model.highlight(id);
      for(const[key,group]of model.groups)group.traverse(o=>{
        if(!(o instanceof THREE.Mesh))return;const m=o.material as THREE.MeshStandardMaterial;
        const ghost=!!id&&key!==id&&['lining','invert','walkways','service','crosspassage'].includes(key);
        const selected=key===id;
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
  private clear(){this.chunks.forEach(c=>disposeObject(c.model.root));this.chunks.clear();this.root.clear();this.clip.value.set(1e6,-1e6);this.activeIndex=-1;}
  dispose(){this.clear();}
}
