import * as THREE from 'three';
import {SurfaceModel} from '../detail/surface-model';
import {disposeObject} from '../detail/geometry';
import type {SurfaceData,PickInfo} from '../detail/types';
import type {Point} from '../data/types';

interface Area {id:string;name:string;globalCenter:Point}
interface Tile {model:SurfaceModel;area:Area}
export interface Feature {area:string;id:string;name:string}
export interface FeatureSelection {info:PickInfo;point:THREE.Vector3;area:string}

export class Surroundings {
  readonly root=new THREE.Group();
  readonly holes={value:[new THREE.Vector3(1e6,1e6,0),new THREE.Vector3(1e6,1e6,0)]};
  private areas:Area[]=[];private tiles=new Map<string,Tile>();
  private pending=new Map<string,AbortController>();private failed=new Set<string>();private wanted=new Set<string>();
  private disposed=false;private abort=new AbortController();private notice='';private manifestFailed=false;
  constructor(private ground:(p:Point)=>number,private wake:()=>void,private onStatus:(message:string)=>void,private onFeatures:()=>void,private terrainMaterial:(mesh:THREE.Mesh)=>void){this.root.name='mapped-surroundings';void this.manifest();}
  private async manifest(){
    try{
      const response=await fetch(`${import.meta.env.BASE_URL}data/context/manifest.json`,{signal:this.abort.signal});if(!response.ok)throw new Error('Missing index');
      const data:Area[]=await response.json();if(this.disposed)return;
      this.areas=data.filter(a=>a.globalCenter&&Number.isFinite(a.globalCenter.x)&&Number.isFinite(a.globalCenter.z));this.manifestFailed=false;this.wake();
    }catch{if(!this.disposed){this.manifestFailed=true;this.status('Local surroundings unavailable. Navigation still works.');}}
  }
  update(camera:THREE.Vector3,target:THREE.Vector3,range:number){
    const distance=(a:Area)=>Math.min(Math.hypot(a.globalCenter.x-camera.x,a.globalCenter.z-camera.z),Math.hypot(a.globalCenter.x-target.x,a.globalCenter.z-target.z));
    const nearby=range<9?this.areas.filter(a=>distance(a)<3.5).sort((a,b)=>distance(a)-distance(b)).slice(0,2):[];
    this.wanted=new Set(nearby.map(a=>a.id));let changed=false;
    for(const[id,tile]of this.tiles)if(!this.wanted.has(id)){this.root.remove(tile.model.root);disposeObject(tile.model.root);this.tiles.delete(id);changed=true;}
    for(const[id,abort]of this.pending)if(!this.wanted.has(id)){abort.abort();this.pending.delete(id);}
    for(const area of nearby)if(!this.tiles.has(area.id)&&!this.pending.has(area.id)&&!this.failed.has(area.id))void this.load(area);
    for(const {model,area}of this.tiles.values()){
      model.groups.get('trees')!.visible=range<3.6;
      model.groups.get('buildings')!.visible=range<7;
      const hidden=new THREE.Vector3(area.globalCenter.x,area.globalCenter.z,model.data.halfSize/1000);
      this.holes.value[[...this.tiles.keys()].indexOf(area.id)].copy(hidden);
    }
    for(let i=this.tiles.size;i<2;i++)this.holes.value[i].set(1e6,1e6,0);
    if(changed)this.onFeatures();
    if(this.manifestFailed)return;
    const loaded=nearby.filter(a=>this.tiles.has(a.id));
    if(loaded.length)this.status(`Mapped surroundings · ${loaded.map(a=>a.name).join(' / ')}`);
    else if(this.pending.size)this.status('Loading nearby terrain, buildings and trees…');
    else if(nearby.some(a=>this.failed.has(a.id)))this.status('Local surroundings unavailable. Retry details below.');
    else this.status(range>=9?'Zoom in for buildings, trees and tunnel systems':'Terrain only here · detailed surroundings cover six areas');
  }
  private async load(area:Area){
    const abort=new AbortController();this.pending.set(area.id,abort);
    try{
      const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(20000)]);
      const [json,binary]=await Promise.all([fetch(`${import.meta.env.BASE_URL}data/context/${area.id}.json`,{signal}),fetch(`${import.meta.env.BASE_URL}data/context/${area.id}.bin`,{signal})]);
      if(!json.ok||!binary.ok)throw new Error('Missing tile');
      const data:SurfaceData=await json.json(),buffer=await binary.arrayBuffer();
      if(buffer.byteLength!==data.size*data.size*2)throw new Error('Incomplete tile');
      if(this.disposed||abort.signal.aborted||!this.wanted.has(area.id))return;
      const view=new DataView(buffer),heights=new Float32Array(data.size*data.size),spacing=data.halfSize*2/(data.size-1);
      // Blend the outer 350 m into the coarse mesh, avoiding cracks at tile boundaries.
      for(let r=0;r<data.size;r++)for(let c=0;c<data.size;c++){
        const x=-data.halfSize+c*spacing,z=-data.halfSize+r*spacing,edge=data.halfSize-Math.max(Math.abs(x),Math.abs(z));
        const blend=THREE.MathUtils.smoothstep(edge,0,350),coarse=this.ground({x:area.globalCenter.x+x/1000,z:area.globalCenter.z+z/1000})*1000;
        heights[r*data.size+c]=THREE.MathUtils.lerp(coarse,view.getUint16((r*data.size+c)*2,true),blend);
      }
      const elevation=(x:number,z:number)=>{
        const col=THREE.MathUtils.clamp((x+data.halfSize)/spacing,0,data.size-1),row=THREE.MathUtils.clamp((z+data.halfSize)/spacing,0,data.size-1);
        const c=Math.min(data.size-2,Math.floor(col)),r=Math.min(data.size-2,Math.floor(row)),a=col-c,b=row-r;
        const nw=heights[r*data.size+c],ne=heights[r*data.size+c+1],sw=heights[(r+1)*data.size+c],se=heights[(r+1)*data.size+c+1];
        return(a+b<=1?nw+a*(ne-nw)+b*(sw-nw):se+(1-a)*(sw-se)+(1-b)*(ne-se))-data.baseElevation;
      };
      const model=new SurfaceModel(data,new Uint16Array(),{elevation});
      model.root.scale.setScalar(.001);model.root.position.set(area.globalCenter.x,data.baseElevation/1000,area.globalCenter.z);
      model.root.name=`surroundings-${area.id}`;model.root.traverse(o=>{o.userData.area=area.id;});
      model.groups.get('terrain')!.traverse(o=>{if(o instanceof THREE.Mesh)this.terrainMaterial(o);});
      this.tiles.set(area.id,{model,area});this.root.add(model.root);this.onFeatures();
    }catch{if(!abort.signal.aborted)this.failed.add(area.id);}
    finally{if(this.pending.get(area.id)===abort)this.pending.delete(area.id);if(!this.disposed)this.wake();}
  }
  elevation(p:Point){
    for(const{model,area}of this.tiles.values()){
      const x=(p.x-area.globalCenter.x)*1000,z=(p.z-area.globalCenter.z)*1000;
      if(Math.abs(x)<model.data.halfSize&&Math.abs(z)<model.data.halfSize)return(model.elevation(x,z)+model.data.baseElevation)/1000;
    }
    return this.ground(p);
  }
  features(query=''):Feature[]{
    const results:Feature[]=[],text=query.trim().toLowerCase();
    for(const[area,{model}]of this.tiles){
      model.data.buildings.forEach((b,i)=>{const name=b.name||`Building ${b.id}`,search=`${name} ${b.id} ${b.type}`.toLowerCase();if(!text||search.includes(text))results.push({area,id:`building-${i}`,name});});
      for(let i=0;i<model.treeCount;i++){const name=`Tree ${i+1} · ${model.data.name}`;if(!text||name.toLowerCase().includes(text))results.push({area,id:`tree-${i}`,name});}
    }
    return results;
  }
  select(area:string,id:string):FeatureSelection|undefined{
    const tile=this.tiles.get(area);if(!tile)return;
    const index=Number(id.split('-')[1]),tree=id.startsWith('tree-');
    if(!Number.isInteger(index)||index<0||index>=(tree?tile.model.treeCount:tile.model.data.buildings.length))return;
    this.clearSelection();
    const info=tree?tile.model.selectTree(index):tile.model.selectBuilding(index),point=tree?tile.model.treeCenter(index):tile.model.buildingCenter(index);
    tile.model.root.updateWorldMatrix(true,true);tile.model.root.localToWorld(point);this.wake();return{info,point,area};
  }
  pick(hit:THREE.Intersection){
    const area=hit.object.userData.area,tile=this.tiles.get(area);if(!tile)return;
    const info=tile.model.pick(hit);if(info)return this.select(area,info.id);
  }
  get count(){return this.tiles.size;}
  clearSelection(){this.tiles.forEach(t=>t.model.clearSelection());}
  contains(p:Point){return[...this.tiles.values()].some(t=>Math.abs(p.x-t.area.globalCenter.x)<t.model.data.halfSize/1000&&Math.abs(p.z-t.area.globalCenter.z)<t.model.data.halfSize/1000);}
  centerFor(id:string){return this.areas.find(a=>a.id===id)?.globalCenter;}
  get ids(){return[...this.tiles.keys()];}
  retry(){this.failed.clear();if(this.manifestFailed)void this.manifest();this.wake();}
  private status(message:string){if(message!==this.notice){this.notice=message;this.onStatus(message);}}
  dispose(){this.disposed=true;this.abort.abort();this.pending.forEach(a=>a.abort());this.tiles.forEach(t=>disposeObject(t.model.root));this.tiles.clear();this.root.clear();}
}
