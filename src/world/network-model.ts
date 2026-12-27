import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {disposeObject,shell as portalShell} from '../detail/geometry';
import {NetworkLayout,SpatialPath,type NetworkBore,type Opening} from './network-layout';
import {cutGeometry} from './junction-geometry';

/** Portal masks remove terrain covering the mouths; tunnel apertures are real geometry. */
export function openingShader(shader:{uniforms:{[key:string]:THREE.IUniform};fragmentShader:string},openings:Opening[],worldVarying:string){
  if(!openings.length)return;
  const holes=openings.map(o=>new THREE.Vector4(o.point.x,o.point.y,o.point.z,o.radius));
  shader.uniforms.networkHoles={value:holes};
  shader.uniforms.networkHoleEnds={value:openings.map(o=>o.end||o.point)};
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>\nuniform vec4 networkHoles[${holes.length}];uniform vec3 networkHoleEnds[${holes.length}];`).replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>\nfor(int nh=0;nh<${holes.length};nh++){vec3 axis=networkHoleEnds[nh]-networkHoles[nh].xyz;float along=clamp(dot(${worldVarying}-networkHoles[nh].xyz,axis)/max(dot(axis,axis),1.e-12),0.,1.);if(distance(${worldVarying},networkHoles[nh].xyz+axis*along)<networkHoles[nh].w)discard;}`);
}

/** A cross-section swept along a spatial centerline, with a stable upright frame. */
export function sweep(path:SpatialPath,start:number,end:number,profile:[number,number][]|((d:number)=>[number,number][]),step=.012,closed=false){
  const rings=new Set([start,end]);for(let d=start+step;d<end;d+=step)rings.add(d);for(const d of path.distances)if(d>start&&d<end)rings.add(d);
  const positions:number[]=[],height:number[]=[],chainage:number[]=[],uv:number[]=[],indices:number[]=[],rows=[...rings].sort((a,b)=>a-b),n=(typeof profile==='function'?profile(start):profile).length;
  for(const d of rows){const ring=typeof profile==='function'?profile(d):profile,center=path.at(d),{right,up}=path.basis(d);for(let i=0;i<n;i++){const[x,y]=ring[i];positions.push(center.x+right.x*x+up.x*y,center.y+up.y*y,center.z+right.z*x+up.z*y);height.push(y);chainage.push(d);uv.push(i/(n-1),d*100);}}
  for(let row=1;row<rows.length;row++)for(let i=0;i<(closed?n:n-1);i++){const j=(i+1)%n,a=(row-1)*n+i,b=(row-1)*n+j,c=row*n+j,d=row*n+i;indices.push(a,b,d,b,c,d);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('networkHeight',new THREE.Float32BufferAttribute(height,1));g.setAttribute('networkDistance',new THREE.Float32BufferAttribute(chainage,1));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
const circle=(radius:number,x=0,y=0,sides=24):[number,number][]=>Array.from({length:sides+1},(_,i)=>[x+Math.cos(i/sides*Math.PI*2)*radius,y+Math.sin(i/sides*Math.PI*2)*radius]);
const rectangle=(left:number,right:number,bottom:number,top:number):[number,number][]=>[[left,bottom],[right,bottom],[right,top],[left,top]];
const colors={access:'#d6b684',rail:'#8ec6d0',rescue:'#bdcda7',logistics:'#bda07e',service:'#aba2d2',station:'#b8dca8',escape:'#a9cdb4',exhaust:'#91aebc'};
interface RenderBore {bore:NetworkBore;root:THREE.Group;roof:THREE.IUniform<number>;interval:THREE.IUniform<THREE.Vector2>}
interface Detail {root:THREE.Group;key:number}
export class NetworkModel {
  readonly root=new THREE.Group();private rendered:RenderBore[]=[];private details=new Map<string,Detail>();
  private openRoof={value:1};private selected='';
  constructor(readonly layout:NetworkLayout){
    this.root.name='access-and-emergency-network';
    for(const bore of layout.bores){
      const root=new THREE.Group(),roof={value:0},interval={value:new THREE.Vector2(1e6,-1e6)},r=bore.radius;
      root.name=bore.id;this.root.add(root);const material=new THREE.MeshStandardMaterial({color:colors[bore.kind],roughness:.88,side:THREE.DoubleSide});
      // Do not remove the shell at its own open endpoints, only at intersecting routes.
      this.configureShell(material,roof,interval,false);
      const shell=new THREE.Mesh(cutGeometry(sweep(bore.path,0,bore.path.length,circle(r,0,0,32),.025),layout.liningCuts(bore)),material);shell.userData.network=bore.feature;shell.userData.lining=true;root.add(shell);
      if(bore.kind!=='exhaust'){
        const floor=new THREE.Mesh(cutGeometry(sweep(bore.path,0,bore.path.length,d=>{const width=layout.floorWidth(bore,d),height=layout.floorHeight(bore,d);return [[-width,height],[width,height]];},.01),layout.floorCuts(bore)),new THREE.MeshStandardMaterial({color:bore.kind==='station'?'#aab7a2':'#707e7d',roughness:1,side:THREE.DoubleSide}));floor.userData.network=bore.feature;floor.userData.floor=true;root.add(floor);
      }
      for(const end of [0,-1]){
        const d=end===0?0:bore.path.length,{right,up,forward}=bore.path.basis(d),matrix=new THREE.Matrix4().makeBasis(right,up,forward).setPosition(bore.path.at(d));
        if(bore.portals.includes(end)){
          const collar=new THREE.Mesh(portalShell(r+.00003,.00045,.006,false,[],32).applyMatrix4(matrix),new THREE.MeshStandardMaterial({color:'#b8b9ac',roughness:.9,side:THREE.DoubleSide}));collar.userData.network=bore.feature;root.add(collar);
          const center=bore.path.at(d),height=layout.floorHeight(bore,d),width=layout.floorWidth(bore,d),outside=center.clone().addScaledVector(forward,end===0?-.02:.02);
          const apron=new THREE.Mesh(sweep(new SpatialPath([outside,center]),0,.02,[[-width,height],[width,height]],.01),new THREE.MeshStandardMaterial({color:'#8e958b',roughness:1,side:THREE.DoubleSide}));apron.userData.network=bore.feature;root.add(apron);
        }else{
          // A connected end still needs the part of its face outside the parent bore:
          // otherwise a wider branch leaves an exposed annulus around a smaller gallery.
          const cap=new THREE.Mesh(cutGeometry(new THREE.CircleGeometry(r,32).applyMatrix4(matrix),layout.liningCuts(bore)),new THREE.MeshStandardMaterial({color:colors[bore.kind],roughness:.9,side:THREE.DoubleSide}));cap.userData.network=bore.feature;cap.userData.lining=true;root.add(cap);
        }
      }
      this.rendered.push({bore,root,roof,interval});
    }
    for(const bore of layout.mainBores)for(const end of [0,-1]){
      const d=end===0?0:bore.path.length,{right,up,forward}=bore.path.basis(d),matrix=new THREE.Matrix4().makeBasis(right,up,forward).setPosition(bore.path.at(d));
      const geometry=bore.portals.includes(end)?portalShell(bore.radius+.00003,.00045,.006,false,[],32):new THREE.CircleGeometry(bore.radius,32);
      const mesh=new THREE.Mesh(geometry.applyMatrix4(matrix),new THREE.MeshStandardMaterial({color:'#adb6ab',roughness:.9,side:THREE.DoubleSide}));mesh.userData.portal=bore.portals.includes(end);this.root.add(mesh);
      if(bore.portals.includes(end)){
        const center=bore.path.at(d),outside=center.clone().addScaledVector(forward,end===0?-.02:.02),height=-.00265,width=Math.sqrt(bore.radius*bore.radius-height*height);
        this.root.add(new THREE.Mesh(sweep(new SpatialPath([outside,center]),0,.02,[[-width,height],[width,height]],.01),new THREE.MeshStandardMaterial({color:'#818b81',roughness:1,side:THREE.DoubleSide})));
      }
    }
  }
  private configureShell(material:THREE.MeshStandardMaterial,roof:THREE.IUniform<number>,interval:THREE.IUniform<THREE.Vector2>,detail:boolean){
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{networkRoof:roof,networkOpen:this.openRoof,networkDetail:interval});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float networkHeight;attribute float networkDistance;varying float nh;varying float nd;varying vec3 nw;').replace('#include <begin_vertex>','#include <begin_vertex>\nnh=networkHeight;nd=networkDistance;nw=(modelMatrix*vec4(transformed,1.)).xyz;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float networkRoof;uniform float networkOpen;uniform vec2 networkDetail;varying float nh;varying float nd;varying vec3 nw;').replace('#include <color_fragment>',`#include <color_fragment>\nif(networkOpen>.5&&networkRoof>.5&&nh>.0003)discard;${detail?'':'if(nd>networkDetail.x&&nd<networkDetail.y)discard;'}\nfloat grain=fract(sin(dot(floor(nw*18000.),vec3(12.9898,78.233,37.719)))*43758.5453);diffuseColor.rgb*=.93+grain*.08;`);
    };material.customProgramCacheKey=()=>`network-shell-${detail}`;
  }
  update(camera:THREE.Vector3,inside:boolean){
    this.openRoof.value=inside||this.layout.portalProximity(camera)>0?0:1;
    const ranked=this.rendered.map(r=>({r,...r.bore.path.nearest(camera)})).sort((a,b)=>a.distance-b.distance);
    const wanted=new Set<string>();
    for(const {r,distance}of ranked)r.roof.value=distance<.85?1:0;
    for(const {r,distance,at}of ranked.filter(n=>!['escape','exhaust'].includes(n.r.bore.kind)).slice(0,3)){
      if(distance>.65)continue;wanted.add(r.bore.id);const key=Math.floor(at/.15);
      if(this.details.get(r.bore.id)?.key!==key){this.removeDetail(r.bore.id);this.addDetail(r,key);}
    }
    for(const id of this.details.keys())if(!wanted.has(id))this.removeDetail(id);
  }
  private addDetail(rendered:RenderBore,key:number){
    const{bore,interval,roof}=rendered,path=bore.path,r=bore.radius,start=Math.max(0,key*.15-.3),end=Math.min(path.length,key*.15+.45),root=new THREE.Group();
    const lining=new THREE.MeshStandardMaterial({color:colors[bore.kind],roughness:.88,side:THREE.DoubleSide});this.configureShell(lining,roof,interval,true);
    const liningMesh=new THREE.Mesh(cutGeometry(sweep(path,start,end,circle(r,0,0,32),.008),this.layout.liningCuts(bore)),lining);liningMesh.userData.lining=true;root.add(liningMesh);
    const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
    const concrete=new THREE.MeshStandardMaterial({color:'#b8c2b1',roughness:.8,side:THREE.DoubleSide});
    const steel=new THREE.MeshStandardMaterial({color:'#b5c7c7',metalness:.6,roughness:.4,side:THREE.DoubleSide});
    const red=new THREE.MeshStandardMaterial({color:'#c97858',roughness:.6});
    const blue=new THREE.MeshStandardMaterial({color:'#78b4bd',roughness:.6});
    const green=new THREE.MeshStandardMaterial({color:'#519d7e',emissive:'#153e2e',emissiveIntensity:.3,side:THREE.DoubleSide});
    const light=new THREE.MeshStandardMaterial({color:'#eef4dd',emissive:'#d6e8d0',emissiveIntensity:2});
    const add=(g:THREE.BufferGeometry,m:THREE.Material)=>{if(!batches.has(m))batches.set(m,[]);batches.get(m)!.push(g);};
    const run=(profile:[number,number][],m:THREE.Material,closed=false,followsFloor=false)=>add(sweep(path,start,end,followsFloor?d=>profile.map(([x,y])=>[x,y+this.layout.floorHeight(bore,d)+r*.6] as [number,number]):profile,.012,closed),m);
    const floor=-r*.6;
    run(rectangle(-r*.72,-r*.56,floor,floor+.00028),concrete,true,true);
    run(circle(.0001,r*.7,bore.kind==='station'?.00055:-r*.18,8),red);run(circle(.00014,-r*.7,bore.kind==='station'?.00055:-r*.18,8),blue);
    run(rectangle(-r*.88,-r*.78,0,.00013),steel,true);
    run([[-r*.7,floor+.00029],[-r*.66,floor+.00029]],green,false,true);
    if(bore.kind==='rail'){
      for(const center of bore.id==='inntal-bypass'?[-.0019,.0019]:[0])for(const x of [center-.0007175,center+.0007175])run(rectangle(x-.000035,x+.000035,floor+.000195,floor+.000355),steel,true,true);
      run(circle(.000015,0,.0018,6),steel);
    }
    if(bore.kind==='station'){
      // A sub-ceiling separates the protected lower gallery from the exhaust space.
      run([[-r*.97,.0009],[r*.97,.0009]],concrete);
      for(const x of [-r*.8,r*.8])run([[x-.00008,floor+.0003],[x+.00008,floor+.0003]],green);
    }
    for(let d=Math.ceil(start/.012)*.012;d<end;d+=.012){
      const {right,up,forward}=path.basis(d),matrix=new THREE.Matrix4().makeBasis(right,up,forward).setPosition(path.offset(d,r*.72,bore.kind==='station'?.0003:r*.28));
      add(new THREE.BoxGeometry(.00012,.00012,.0012).applyMatrix4(matrix),light);
      if(Math.round(d/.012)%3===0){const box=new THREE.Matrix4().makeBasis(right,up,forward).setPosition(path.offset(d,-r*.72,floor+.001));add(new THREE.BoxGeometry(.00025,.00055,.00045).applyMatrix4(box),green);}
    }
    for(const[m,geometries]of batches){const flat=geometries.map(g=>{g.deleteAttribute('networkHeight');g.deleteAttribute('networkDistance');return g.index?g.toNonIndexed():g;}),g=mergeGeometries(flat);new Set([...geometries,...flat]).forEach(g=>g.dispose());if(g)root.add(new THREE.Mesh(cutGeometry(g,this.layout.liningCuts(bore)),m));}
    // Materials with no generated mesh are not left in the GPU cache.
    for(const m of [concrete,steel,red,blue,green,light])if(!batches.has(m))m.dispose();
    root.traverse(o=>{if(o instanceof THREE.Mesh)o.userData.network=bore.feature;});root.name=`network-detail-${bore.id}`;
    interval.value.set(start,end);this.root.add(root);this.details.set(bore.id,{root,key});this.highlight(this.selected);
  }
  private removeDetail(id:string){const d=this.details.get(id);if(d){this.root.remove(d.root);disposeObject(d.root);this.details.delete(id);}const r=this.rendered.find(r=>r.bore.id===id);r?.interval.value.set(1e6,-1e6);}
  highlight(id:string){this.selected=id;this.root.traverse(o=>{if(o instanceof THREE.Mesh){const m=o.material as THREE.MeshStandardMaterial;if(m.emissiveIntensity===2)return;m.emissive.set(o.userData.network===id?'#466558':'#000000');m.emissiveIntensity=.25;}});}
  get detailCount(){return this.details.size;}
  dispose(){disposeObject(this.root);this.root.clear();this.details.clear();}
}
