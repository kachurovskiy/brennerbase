import * as THREE from 'three';
import {SurfaceModel} from '../detail/surface-model';
import {disposeObject} from '../detail/geometry';
import type {SurfaceData,PickInfo} from '../detail/types';
import type {Point} from '../data/types';
import type {Feature,FeatureSelection} from './surroundings';

export interface WorldCell {id:string;name:string;center:Point;terrain:string;image:string;context:string;uvCorners:number[][];buildings:number;mappedTrees:number;forestPolygons:number}
export interface WorldManifest {size:number;tileSizeM:number;tiles:WorldCell[];places:{id:string;name:string;center:Point}[];counts:{buildings:number;mappedTrees:number};overview:{image:string;uvCorners:number[][]}}
export function terrainIndices(size:number,step:number){
  const index:number[]=[],at=(x:number,z:number)=>z*size+x;
  for(let z=0;z<size-1;z+=step)for(let x=0;x<size-1;x+=step){
    if(step===1||(x>0&&z>0&&x+step<size-1&&z+step<size-1)){index.push(at(x,z),at(x,z+step),at(x+step,z),at(x+step,z),at(x,z+step),at(x+step,z+step));continue;}
    // Keep every edge sample at all detail levels, preventing cracks between cells.
    const ring:number[]=[];
    for(let i=0;i<step;i+=z===0?1:step)ring.push(at(x+i,z));
    for(let i=0;i<step;i+=x+step===size-1?1:step)ring.push(at(x+step,z+i));
    for(let i=0;i<step;i+=z+step===size-1?1:step)ring.push(at(x+step-i,z+step));
    for(let i=0;i<step;i+=x===0?1:step)ring.push(at(x,z+step-i));
    const center=at(x+step/2,z+step/2);for(let i=0;i<ring.length;i++)index.push(center,ring[(i+1)%ring.length],ring[i]);
  }
  return new THREE.BufferAttribute(new Uint32Array(index),1);
}
interface Tile {cell:WorldCell;mesh:THREE.Mesh;heights:Float32Array;texture?:THREE.Texture;model?:SurfaceModel;contextPending?:AbortController;imagePending?:AbortController}
export function drapeUV(geometry:THREE.BufferGeometry,corners:number[][]){
  const uv=geometry.getAttribute('uv');for(let i=0;i<uv.count;i++){const u=uv.getX(i),v=1-uv.getY(i);uv.setXY(i,THREE.MathUtils.lerp(THREE.MathUtils.lerp(corners[0][0],corners[1][0],u),THREE.MathUtils.lerp(corners[2][0],corners[3][0],u),v),THREE.MathUtils.lerp(THREE.MathUtils.lerp(corners[0][1],corners[1][1],u),THREE.MathUtils.lerp(corners[2][1],corners[3][1],u),v));}uv.needsUpdate=true;
}
export async function landscapeTexture(url:string,signal:AbortSignal,retry=false){
  const response=await fetch(url,{signal,cache:retry?'reload':'default'});if(!response.ok)throw new Error('Imagery unavailable');
  const bitmap=await createImageBitmap(await response.blob(),{imageOrientation:'flipY'}),texture=new THREE.Texture(bitmap);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;texture.needsUpdate=true;return texture;
}
function releaseTexture(texture?:THREE.Texture){if(texture){(texture.image as ImageBitmap)?.close?.();texture.dispose();}}

/** Fixed world cells stream around the bird, independent of named places and camera mode. */
export class WorldTiles {
  readonly root=new THREE.Group();readonly holes={value:Array.from({length:16},()=>new THREE.Vector3(1e6,1e6,0))};
  readonly ready:Promise<void>;manifest?:WorldManifest;
  private tiles=new Map<string,Tile>();private pending=new Map<string,AbortController>();private wanted=new Set<string>();
  private failures=new Map<string,{attempt:number;at:number}>();private retryTimer?:ReturnType<typeof setTimeout>;private retryAt=Infinity;
  private abort=new AbortController();private disposed=false;private statusText='';private lastCamera=new THREE.Vector3();private underground=false;private manifestPending=false;
  private lodIndices=new Map<number,THREE.BufferAttribute>();
  constructor(private ground:(p:Point)=>number,private wake:()=>void,private onStatus:(message:string)=>void,private onFeatures:()=>void,private configure:(mesh:THREE.Mesh)=>void){
    this.root.name='streamed-world';this.ready=this.loadManifest();
    window.addEventListener('online',()=>this.retry(),{signal:this.abort.signal});
  }
  private canLoad(key:string){return (this.failures.get(key)?.at??0)<=performance.now();}
  private attempt(key:string){const failure=this.failures.get(key);if(failure)failure.at=Infinity;return !!failure;}
  private failed(key:string){
    const attempt=(this.failures.get(key)?.attempt??0)+1;
    this.failures.set(key,{attempt,at:performance.now()+Math.min(60000,2000*2**(attempt-1))});this.scheduleRetry();
  }
  private scheduleRetry(){
    const at=Math.min(...[...this.failures.values()].map(f=>f.at).filter(t=>t>performance.now()));
    if(at===this.retryAt)return;clearTimeout(this.retryTimer);this.retryAt=at;
    if(Number.isFinite(at))this.retryTimer=setTimeout(()=>{this.retryAt=Infinity;if(!this.disposed)this.wake();},Math.max(0,at-performance.now()));
  }
  private async loadManifest(){
    this.manifestPending=true;const retry=this.attempt('manifest');
    try{const r=await fetch(`${import.meta.env.BASE_URL}data/world/manifest.json`,{signal:AbortSignal.any([this.abort.signal,AbortSignal.timeout(25000)]),cache:retry?'reload':'default'});if(!r.ok)throw new Error();const manifest:WorldManifest=await r.json();if(!this.disposed){this.manifest=manifest;this.failures.delete('manifest');}}
    catch{if(!this.disposed){this.failed('manifest');this.status('Detailed landscape unavailable · retrying automatically');}}
    finally{this.manifestPending=false;if(!this.disposed)this.wake();}
  }
  update(camera:THREE.Vector3,target:THREE.Vector3,_range:number){
    if(this.disposed)return;
    if(!this.manifest){if(!this.manifestPending&&this.canLoad('manifest'))void this.loadManifest();return;}this.lastCamera.copy(camera);
    const distance=(c:WorldCell)=>Math.hypot(c.center.x-camera.x,c.center.z-camera.z);
    const direction=target.clone().sub(camera);direction.y=0;direction.normalize();
    // Always retain the cells beneath the bird; then favour scenery ahead of it.
    const priority=(c:WorldCell)=>{const d=distance(c);return d<3?d:d-Math.max(0,(c.center.x-camera.x)*direction.x+(c.center.z-camera.z)*direction.z)*.35;};
    const nearby=this.manifest.tiles.filter(c=>distance(c)<12).sort((a,b)=>priority(a)-priority(b)).slice(0,16);
    this.wanted=new Set(nearby.map(c=>c.id));
    for(const key of this.failures.keys())if(key!=='manifest'&&!this.wanted.has(key.slice(key.indexOf(':')+1)))this.failures.delete(key);
    for(const[id,tile]of this.tiles)if(!this.wanted.has(id)){this.remove(tile);this.tiles.delete(id);}
    for(const[id,pending]of this.pending)if(!this.wanted.has(id)){pending.abort();this.pending.delete(id);}
    for(const cell of nearby){if(this.pending.size>=4)break;if(!this.tiles.has(cell.id)&&this.canLoad('terrain:'+cell.id)&&!this.pending.has(cell.id))void this.load(cell);}
    let loadingContexts=[...this.tiles.values()].filter(t=>t.contextPending).length;
    let loadingImages=[...this.tiles.values()].filter(t=>t.imagePending).length;
    // Load in the same near/ahead order as terrain, not completion order of old requests.
    for(const cell of nearby){const tile=this.tiles.get(cell.id);if(!tile)continue;
      const distanceToCell=Math.hypot(Math.max(0,Math.abs(camera.x-tile.cell.center.x)-2),Math.max(0,Math.abs(camera.z-tile.cell.center.z)-2)),step=distanceToCell<2?1:distanceToCell<5?2:4;
      if(tile.mesh.userData.step!==step){if(!this.lodIndices.has(step))this.lodIndices.set(step,terrainIndices(this.manifest.size,step));tile.mesh.geometry.setIndex(this.lodIndices.get(step)!);tile.mesh.userData.step=step;}
      if(loadingImages<4&&!tile.texture&&!tile.imagePending&&this.canLoad('image:'+cell.id)){loadingImages++;void this.loadImage(tile);}
      if(loadingContexts<2&&!tile.model&&!tile.contextPending&&this.canLoad('context:'+cell.id)){loadingContexts++;void this.loadContext(tile);}
      if(tile.model?.root.visible)tile.model.updateDetail((camera.x-tile.cell.center.x)*1000,(camera.z-tile.cell.center.z)*1000);
    }
    let i=0;for(const tile of this.tiles.values())if(tile.mesh.visible)this.holes.value[i++].set(tile.cell.center.x,tile.cell.center.z,this.manifest.tileSizeM/2000);
    while(i<16)this.holes.value[i++].set(1e6,1e6,0);
    const contexts=[...this.tiles.values()].filter(t=>t.model).length;
    this.status(this.failures.size?'Some scenery unavailable · retrying automatically':this.pending.size||loadingContexts||loadingImages?`Streaming landscape · ${this.tiles.size} terrain / ${contexts} scenery cells ready`:`${this.tiles.size} terrain cells · ${contexts} scenery cells · satellite landscape`);
    this.scheduleRetry();
  }
  private async load(cell:WorldCell){
    const abort=new AbortController(),key='terrain:'+cell.id,retry=this.attempt(key);this.pending.set(cell.id,abort);
    try{
      const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(25000)]),response=await fetch(`${import.meta.env.BASE_URL}data/world/${cell.terrain}`,{signal,cache:retry?'reload':'default'});if(!response.ok)throw new Error('Missing elevation');
      const buffer=await response.arrayBuffer(),{size,tileSizeM}=this.manifest!;if(buffer.byteLength!==size*size*2)throw new Error('Incomplete elevation');
      if(this.disposed||abort.signal.aborted||!this.wanted.has(cell.id))return;
      const view=new DataView(buffer),heights=new Float32Array(size*size),geometry=new THREE.PlaneGeometry(tileSizeM/1000,tileSizeM/1000,size-1,size-1);geometry.rotateX(-Math.PI/2);
      const position=geometry.getAttribute('position');
      for(let j=0;j<position.count;j++){
        const x=position.getX(j),z=position.getZ(j),edge=tileSizeM/2000-Math.max(Math.abs(x),Math.abs(z));
        const coarse=this.ground({x:x+cell.center.x,z:z+cell.center.z})*1000,h=THREE.MathUtils.lerp(coarse,view.getUint16(j*2,true),THREE.MathUtils.smoothstep(edge,0,.15));heights[j]=h;position.setY(j,h/1000);
      }
      geometry.computeVertexNormals();drapeUV(geometry,cell.uvCorners);
      const material=new THREE.MeshStandardMaterial({color:'#b8bca7',roughness:1,side:THREE.DoubleSide}),mesh=new THREE.Mesh(geometry,material);mesh.position.set(cell.center.x,0,cell.center.z);mesh.receiveShadow=true;this.configure(mesh);mesh.userData.worldCell=cell.id;
      const tile:Tile={cell,mesh,heights};this.tiles.set(cell.id,tile);this.root.add(mesh);this.failures.delete(key);
    }catch{if(!this.disposed&&!abort.signal.aborted&&this.wanted.has(cell.id))this.failed(key);}
    finally{if(this.pending.get(cell.id)===abort)this.pending.delete(cell.id);if(!this.disposed)this.wake();}
  }
  private async loadImage(tile:Tile){
    const abort=new AbortController(),key='image:'+tile.cell.id,retry=this.attempt(key);tile.imagePending=abort;
    try{
      const texture=await landscapeTexture(`${import.meta.env.BASE_URL}data/world/${tile.cell.image}`,AbortSignal.any([abort.signal,AbortSignal.timeout(25000)]),retry);
      if(this.disposed||abort.signal.aborted||this.tiles.get(tile.cell.id)!==tile){releaseTexture(texture);return;}
      tile.texture=texture;const material=tile.mesh.material as THREE.MeshStandardMaterial;material.map=texture;material.color.set('#ffffff');material.needsUpdate=true;this.failures.delete(key);
    }catch{if(!this.disposed&&!abort.signal.aborted&&this.tiles.get(tile.cell.id)===tile)this.failed(key);}
    finally{if(tile.imagePending===abort)tile.imagePending=undefined;if(!this.disposed)this.wake();}
  }
  private sample(tile:Tile,x:number,z:number){
    const{size,tileSizeM}=this.manifest!,half=tileSizeM/2,col=THREE.MathUtils.clamp((x+half)/tileSizeM*(size-1),0,size-1),row=THREE.MathUtils.clamp((z+half)/tileSizeM*(size-1),0,size-1),c=Math.min(size-2,Math.floor(col)),r=Math.min(size-2,Math.floor(row)),a=col-c,b=row-r,h=tile.heights;
    const nw=h[r*size+c],ne=h[r*size+c+1],sw=h[(r+1)*size+c],se=h[(r+1)*size+c+1];return a+b<=1?nw+a*(ne-nw)+b*(sw-nw):se+(1-a)*(sw-se)+(1-b)*(ne-se);
  }
  private async loadContext(tile:Tile){
    const abort=new AbortController(),key='context:'+tile.cell.id,retry=this.attempt(key);tile.contextPending=abort;
    try{
      const r=await fetch(`${import.meta.env.BASE_URL}data/world/${tile.cell.context}`,{signal:AbortSignal.any([abort.signal,AbortSignal.timeout(25000)]),cache:retry?'reload':'default'});if(!r.ok)throw new Error('Missing context');const data:SurfaceData=await r.json();
      // Yield before CPU geometry work so loading feedback can paint.
      await new Promise(resolve=>setTimeout(resolve,16));if(this.disposed||abort.signal.aborted||this.tiles.get(tile.cell.id)!==tile)return;
      const detailAt={x:(this.lastCamera.x-tile.cell.center.x)*1000,z:(this.lastCamera.z-tile.cell.center.z)*1000};
      const model=new SurfaceModel(data,new Uint16Array(),{terrain:false,elevation:(x,z)=>this.sample(tile,x,z)-data.baseElevation,detailAt});
      model.root.scale.setScalar(.001);model.root.position.set(tile.cell.center.x,data.baseElevation/1000,tile.cell.center.z);model.root.traverse(o=>{o.userData.area=tile.cell.id;if(o instanceof THREE.Mesh){o.castShadow=!o.userData.distantTrees;o.receiveShadow=true;}});
      model.root.visible=!this.underground;tile.model=model;this.root.add(model.root);this.failures.delete(key);this.onFeatures();
    }catch{if(!this.disposed&&!abort.signal.aborted&&this.tiles.get(tile.cell.id)===tile)this.failed(key);}
    finally{if(tile.contextPending===abort)tile.contextPending=undefined;if(!this.disposed)this.wake();}
  }
  elevation(p:Point){const tile=[...this.tiles.values()].find(t=>Math.abs(p.x-t.cell.center.x)<2&&Math.abs(p.z-t.cell.center.z)<2);return tile?this.sample(tile,(p.x-tile.cell.center.x)*1000,(p.z-tile.cell.center.z)*1000)/1000:this.ground(p);}
  features(query=''):Feature[]{
    const text=query.trim().toLowerCase(),results:Feature[]=[];
    for(const[area,{model}]of this.tiles){
      if(!model)continue;
      for(let i=0;i<model.data.buildings.length;i++){const b=model.data.buildings[i],name=b.name||`Building ${b.id}`;if(!text||`${name} ${b.id} ${b.type}`.toLowerCase().includes(text))results.push({area,id:`building-${i}`,name});if(results.length===100)return results;}
      // Tree labels contain only their ordinal and place; skip that large list for unrelated building searches.
      if(!text||'tree'.includes(text)||text.includes('tree')||/\d/.test(text)||model.data.name.toLowerCase().includes(text))for(let i=0;i<model.treeCount;i++){const name=`Tree ${i+1} · ${model.data.name}`;if(!text||name.toLowerCase().includes(text))results.push({area,id:`tree-${i}`,name});if(results.length===100)return results;}
    }return results;
  }
  select(area:string,id:string):FeatureSelection|undefined{
    const tile=this.tiles.get(area),model=tile?.model;if(!model||!tile)return;const index=Number(id.split('-')[1]),tree=id.startsWith('tree-');if(!Number.isInteger(index)||index<0||index>=(tree?model.treeCount:model.data.buildings.length))return;
    this.clearSelection();const info=tree?model.selectTree(index):model.selectBuilding(index),point=tree?model.treeCenter(index):model.buildingCenter(index);model.root.updateWorldMatrix(true,true);model.root.localToWorld(point);this.wake();return{info,point,area};
  }
  pick(hit:THREE.Intersection){const area=hit.object.userData.area,model=this.tiles.get(area)?.model;if(!model)return;const info:PickInfo|null=model.pick(hit);if(info)return this.select(area,info.id);}
  clearSelection(){this.tiles.forEach(t=>t.model?.clearSelection());}
  contains(p:Point){return[...this.tiles.values()].some(t=>t.mesh.visible&&Math.abs(p.x-t.cell.center.x)<2&&Math.abs(p.z-t.cell.center.z)<2);}
  centerFor(id:string){return this.manifest?.places.find(p=>p.id===id)?.center;}
  get count(){return this.tiles.size;}get ids(){return[...this.tiles.values()].filter(t=>t.model).map(t=>t.cell.id);}
  get contextCount(){return[...this.tiles.values()].filter(t=>t.model).length;}
  get buildingCount(){return[...this.tiles.values()].reduce((sum,t)=>sum+(t.model?.data.buildings.length||0),0);}
  get treeCount(){return[...this.tiles.values()].reduce((sum,t)=>sum+(t.model?.treeCount||0),0);}
  get settled(){return !!this.manifest&&!!this.wanted.size&&!this.pending.size&&!this.failures.size&&[...this.wanted].every(id=>!!this.tiles.get(id)?.model&&!!this.tiles.get(id)?.texture);}
  setUnderground(inside:boolean){this.underground=inside;for(const tile of this.tiles.values())if(tile.model)tile.model.root.visible=!inside;}
  retry(){for(const failure of this.failures.values()){failure.at=0;failure.attempt=0;}clearTimeout(this.retryTimer);this.retryAt=Infinity;this.wake();}
  private status(text:string){if(text!==this.statusText){this.statusText=text;this.onStatus(text);}}
  private remove(tile:Tile){tile.contextPending?.abort();tile.imagePending?.abort();this.root.remove(tile.mesh);disposeObject(tile.mesh);releaseTexture(tile.texture);if(tile.model){this.root.remove(tile.model.root);tile.model.dispose();}this.onFeatures();}
  dispose(){this.disposed=true;clearTimeout(this.retryTimer);this.abort.abort();this.pending.forEach(p=>p.abort());this.tiles.forEach(t=>this.remove(t));this.tiles.clear();this.root.clear();}
}
