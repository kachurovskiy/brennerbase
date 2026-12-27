import * as THREE from 'three';
import type {RouteData} from '../data/types';

export type DetailJob={kind:'main';index:number}|{kind:'network';id:string;index:number};
export type ScenePacket=ReturnType<THREE.Object3D['toJSON']>;

/** Transfer mesh buffers rather than copying millions of numbers onto the rendering thread. */
export function packDetail(root:THREE.Object3D){
  root.updateMatrixWorld(true);
  const json=root.toJSON() as ScenePacket&{geometries?:{uuid:string}[]},geometries=new Map<string,THREE.BufferGeometry>(),instances=new Map<string,THREE.InstancedMesh>(),buffers=new Set<ArrayBuffer>();
  root.traverse(o=>{if(o instanceof THREE.Mesh)geometries.set(o.geometry.uuid,o.geometry);if(o instanceof THREE.InstancedMesh)instances.set(o.uuid,o);});
  const transfer=(attribute:THREE.BufferAttribute)=>{buffers.add(attribute.array.buffer as ArrayBuffer);return attribute.array;};
  for(const entry of json.geometries||[]){
    const data=(entry as any).data,geometry=geometries.get(entry.uuid)!;if(!data)continue;
    for(const [name,attribute]of Object.entries(geometry.attributes))data.attributes[name].array=transfer(attribute as THREE.BufferAttribute);
    if(geometry.index)data.index.array=transfer(geometry.index);
  }
  const visit=(node:any)=>{const mesh=instances.get(node.uuid);if(mesh){node.instanceMatrix.array=transfer(mesh.instanceMatrix);if(mesh.instanceColor)node.instanceColor.array=transfer(mesh.instanceColor);}node.children?.forEach(visit);};visit(json.object);
  return {json,buffers:[...buffers]};
}
export function unpackDetail(json:ScenePacket){return new THREE.ObjectLoader().parse(json) as THREE.Group;}

interface Request {key:string;job:DetailJob;done:(root?:THREE.Group)=>void}
/** One worker and a cancellable queue shared by main and auxiliary tunnel detail. */
export class DetailStream {
  private worker:Worker;private queue:Request[]=[];private active?:Request;private failed=new Set<string>();private stopped=false;
  constructor(route:RouteData,private prepare:(root:THREE.Group)=>Promise<unknown>=async()=>{},private onError:()=>void=()=>{}){
    this.worker=new Worker(new URL('./detail.worker.ts',import.meta.url),{type:'module'});
    this.worker.onmessage=event=>{
      const request=this.active;this.active=undefined;this.busy=false;
      if(request&&request.key===event.data.key){
        try{if(event.data.error)throw new Error(event.data.error);request.done(unpackDetail(event.data.json));}
        catch{this.failed.add(request.key);request.done();this.onError();}
      }
      this.next();
    };
    this.worker.onerror=()=>{this.stopped=true;this.active?.done();this.active=undefined;for(const request of this.queue)request.done();this.queue=[];this.onError();};
    this.worker.postMessage({route});
  }
  request(key:string,job:DetailJob,done:Request['done']){
    if(this.stopped||this.failed.has(key))return false;
    if(this.active?.key===key||this.queue.some(r=>r.key===key))return true;
    this.queue.push({key,job,done});this.next();return true;
  }
  cancel(key:string){this.queue=this.queue.filter(r=>r.key!==key);if(this.active?.key===key)this.active=undefined;}
  private busy=false;
  private next(){if(this.stopped||this.busy)return;const request=this.queue.shift();if(request){this.active=request;this.busy=true;this.worker.postMessage({key:request.key,job:request.job});}}
  async ready(root:THREE.Group){try{if(this.stopped)return false;await this.prepare(root);return !this.stopped;}catch{this.onError();return false;}}
  dispose(){this.stopped=true;this.queue=[];this.active=undefined;this.worker.terminate();}
}
