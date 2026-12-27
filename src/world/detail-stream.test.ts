import {afterEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {DetailStream,packDetail,unpackDetail} from './detail-stream';
import {Underground} from './underground';
import {CHUNK_KM} from './alignment';
import type {RouteData} from '../data/types';

const route=JSON.parse(readFileSync('public/data/route.json','utf8')) as RouteData;
afterEach(()=>vi.unstubAllGlobals());
function section(){const root=new THREE.Group(),group=new THREE.Group();group.userData.component='lining';group.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial()));root.add(group);return root;}
function scheduler(){
  const pending=new Map<string,(root?:THREE.Group)=>unknown>();
  const stream={request(key:string,_job:unknown,done:(root?:THREE.Group)=>unknown){pending.set(key,done);return true;},cancel(key:string){pending.delete(key);},ready:async()=>true};
  return {stream:stream as unknown as DetailStream,pending,async finish(){for(const [key,done]of [...pending]){pending.delete(key);await done(section());}}};
}
describe('streamed tunnel detail',()=>{
  it('transfers geometry, instance transforms and picking metadata intact',()=>{
    const root=new THREE.Group(),g=new THREE.PlaneGeometry(2,2).toNonIndexed(),m=new THREE.MeshStandardMaterial({color:'#345678'}),mesh=new THREE.InstancedMesh(g,m,2);
    mesh.userData.component='lining';mesh.setMatrixAt(1,new THREE.Matrix4().makeTranslation(3,0,0));root.add(mesh);root.position.set(10,.7,-3);root.scale.setScalar(.001);
    const {json,buffers}=packDetail(root),received=structuredClone(json,{transfer:buffers}),restored=unpackDetail(received),copy=restored.children[0] as THREE.InstancedMesh;
    expect(restored.position.toArray()).toEqual([10,.7,-3]);expect(restored.scale.x).toBe(.001);
    expect(mesh.instanceMatrix.array.byteLength).toBe(0);expect(copy.count).toBe(2);expect(copy.userData.component).toBe('lining');
    const matrix=new THREE.Matrix4();copy.getMatrixAt(1,matrix);expect(new THREE.Vector3().setFromMatrixPosition(matrix).x).toBe(3);
    restored.updateMatrixWorld(true);expect(new THREE.Raycaster(new THREE.Vector3(10.003,.7,-2.999),new THREE.Vector3(0,0,-1)).intersectObject(copy).length).toBeGreaterThan(0);
    copy.geometry.dispose();(copy.material as THREE.Material).dispose();m.dispose();g.dispose();
  });
  it('cancels stale work without dispatching overlapping worker jobs',()=>{
    class WorkerStub {static instance:WorkerStub;onmessage!:(e:{data:unknown})=>void;onerror!:()=>void;postMessage=vi.fn();terminate=vi.fn();constructor(){WorkerStub.instance=this;}}
    vi.stubGlobal('Worker',WorkerStub);const stream=new DetailStream(route),worker=WorkerStub.instance,old=vi.fn(),fresh=vi.fn();
    stream.request('old',{kind:'main',index:0},old);stream.cancel('old');stream.request('new',{kind:'main',index:1},fresh);
    expect(worker.postMessage).toHaveBeenCalledTimes(2);worker.onmessage({data:{key:'old',json:packDetail(section()).json}});
    expect(old).not.toHaveBeenCalled();expect(worker.postMessage).toHaveBeenCalledTimes(3);
    worker.onmessage({data:{key:'new',json:packDetail(section()).json}});expect(fresh).toHaveBeenCalledOnce();stream.dispose();expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it('reuses sections on a return dive, bounds retention, and rejects late completions',async()=>{
    const jobs=scheduler(),model=new Underground(route,undefined,jobs.stream),at=model.alignment.west.length*.55;
    const visit=(d:number,height=.1)=>{const target=model.alignment.point(d);model.update(target.clone().add(new THREE.Vector3(0,height,0)),target);};
    visit(at);expect(model.count).toBe(0);await jobs.finish();visit(at);expect(model.count).toBe(3);const first=[...model.root.children];
    visit(at,1.2);expect(model.count).toBe(0);visit(at);expect(model.root.children).toEqual(first);expect(jobs.pending.size).toBe(0);
    for(let i=1;i<=5;i++){visit(at+i*CHUNK_KM*3);await jobs.finish();visit(at+i*CHUNK_KM*3);expect(model.count).toBe(3);expect(model.cachedCount).toBeLessThanOrEqual(6);}
    visit(at+CHUNK_KM*25);const late=[...jobs.pending.values()][0];visit(at,1.2);const root=section(),released=vi.fn();(root.children[0].children[0] as THREE.Mesh).geometry.addEventListener('dispose',released);
    await late(root);expect(released).toHaveBeenCalledOnce();expect(model.count).toBe(0);model.dispose();expect(model.cachedCount).toBe(0);
  });
});
