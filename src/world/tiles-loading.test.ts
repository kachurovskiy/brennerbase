import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import * as THREE from 'three';
import {WorldTiles,type WorldManifest} from './tiles';
import type {SurfaceData} from '../detail/types';

// Test the real request lifecycle without needing a GPU or constructing forest geometry.
vi.mock('../detail/surface-model',async()=>{
  const {Group}=await import('three');
  return {SurfaceModel:class {
    root=new Group();treeCount=9;
    constructor(public data:SurfaceData){}
    updateDetail=vi.fn();dispose(){this.root.clear();}
  }};
});
const manifest:WorldManifest={size:3,tileSizeM:4000,tiles:[{id:'one',name:'Forest',center:{x:0,z:0},terrain:'one.bin',image:'one.jpg',context:'one.json',uvCorners:[[0,1],[1,1],[0,0],[1,0]],buildings:0,mappedTrees:9,forestPolygons:1}],places:[],counts:{buildings:0,mappedTrees:9},overview:{image:'overview.jpg',uvCorners:[]}};
const camera=new THREE.Vector3(0,2,0),target=new THREE.Vector3(0,1,-1);
let world:WorldTiles|undefined;
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('window',new EventTarget());vi.stubGlobal('createImageBitmap',async()=>({close:vi.fn()}));camera.set(0,2,0);});
afterEach(()=>{world?.dispose();world=undefined;vi.useRealTimers();vi.unstubAllGlobals();});
function fixture(failures:Record<string,number>={},override?:(file:string,attempt:number)=>Promise<unknown>|undefined,data=manifest){
  const counts=new Map<string,number>(),requests:{file:string;cache?:RequestCache}[]=[],statuses:string[]=[];
  vi.stubGlobal('fetch',vi.fn(async(url:string,init:RequestInit)=>{
    const file=url.split('/').at(-1)!,attempt=(counts.get(file)||0)+1;counts.set(file,attempt);requests.push({file,cache:init.cache});
    const special=override?.(file,attempt);if(special)return special;
    return {ok:attempt>(failures[file]||0),json:async()=>file==='manifest.json'?data:{baseElevation:600,buildings:[]},arrayBuffer:async()=>new Uint16Array(data.size**2).fill(600).buffer,blob:async()=>new Blob()};
  }));
  world=new WorldTiles(()=>.6,()=>world?.update(camera,target,1),s=>statuses.push(s),()=>{},()=>{});
  return {counts,requests,statuses};
}
const flush=()=>vi.advanceTimersByTimeAsync(30);

describe('scenery request recovery',()=>{
  it('resumes nearby scenery detail one cell per frame after an underground trip',async()=>{
    const data={...manifest,tiles:[0,1,2].map(i=>({...manifest.tiles[0],id:String(i),center:{x:i*4,z:0},terrain:`${i}.bin`,image:`${i}.jpg`,context:`${i}.json`}))};
    fixture({},undefined,data);await world!.ready;await flush();await flush();
    const tiles=[...(world as any).tiles.values()] as {model:{updateDetail:ReturnType<typeof vi.fn>}}[];
    expect(tiles).toHaveLength(3);tiles.forEach(t=>t.model.updateDetail.mockClear());
    const wake=vi.spyOn(world as any,'wake').mockImplementation(()=>{});
    world!.setUnderground(true);camera.x=1;world!.update(camera,target,1);
    expect(tiles.reduce((n,t)=>n+t.model.updateDetail.mock.calls.length,0)).toBe(0);
    world!.setUnderground(false);world!.update(camera,target,1);
    expect(tiles.reduce((n,t)=>n+t.model.updateDetail.mock.calls.length,0)).toBe(1);expect(wake).toHaveBeenCalled();
    world!.update(camera,target,1);world!.update(camera,target,1);
    expect(tiles.reduce((n,t)=>n+t.model.updateDetail.mock.calls.length,0)).toBe(3);
  });
  it('keeps trees and buildings when imagery fails and retries imagery without rebuilding scenery',async()=>{
    const {counts,requests}=fixture({'one.jpg':2});await world!.ready;await flush();
    expect(world!.ids).toEqual(['one']);expect(world!.treeCount).toBe(9);expect(world!.settled).toBe(false);
    const model=world!.root.children.find(o=>o instanceof THREE.Group),terrain=world!.root.children.find(o=>o instanceof THREE.Mesh) as THREE.Mesh;
    expect(terrain.visible).toBe(false);expect((terrain.material as THREE.MeshStandardMaterial).map).toBeNull();
    expect(world!.holes.value.every(h=>h.z===0)).toBe(true);expect(world!.elevation({x:0,z:0})).toBe(.6);
    await vi.advanceTimersByTimeAsync(2000);expect(counts.get('one.jpg')).toBe(2);
    await vi.advanceTimersByTimeAsync(4000);expect(counts.get('one.jpg')).toBe(3);expect(world!.settled).toBe(true);
    expect(terrain.visible).toBe(true);expect(world!.holes.value.filter(h=>h.z>0)).toHaveLength(1);
    expect(world!.root.children).toContain(model);expect(counts.get('one.json')).toBe(1);
    expect(requests.filter(r=>r.file==='one.jpg').map(r=>r.cache)).toEqual(['default','reload','reload']);
  });
  it.each(['one.bin','one.json','manifest.json'])('recovers %s automatically while the camera is idle, with backoff',async file=>{
    const {counts}=fixture({[file]:2});await world!.ready;await flush();expect(world!.settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);expect(counts.get(file)).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);expect(counts.get(file)).toBe(2);
    await vi.advanceTimersByTimeAsync(3000);expect(counts.get(file)).toBe(2);
    await vi.advanceTimersByTimeAsync(1100);expect(counts.get(file)).toBe(3);expect(world!.ids).toEqual(['one']);expect(world!.settled).toBe(true);
  });
  it('retries immediately on reconnect, and keeps newly loaded models hidden underground',async()=>{
    const {counts}=fixture({'one.json':1});world!.setUnderground(true);await world!.ready;await flush();
    window.dispatchEvent(new Event('online'));await flush();expect(counts.get('one.json')).toBe(2);expect(world!.settled).toBe(true);
    const model=world!.root.children.find(o=>o instanceof THREE.Group)!;expect(model.visible).toBe(false);world!.setUnderground(false);expect(model.visible).toBe(true);
  });
  it('ignores a stale failed request after leaving and returning to the same cell',async()=>{
    let rejectOld!:(error:Error)=>void;
    const {counts,statuses}=fixture({},(file,attempt)=>file==='one.json'&&attempt===1?new Promise((_resolve,reject)=>rejectOld=reject):undefined);
    await world!.ready;await flush();camera.x=15;world!.update(camera,target,1);expect(world!.count).toBe(0);
    camera.x=0;world!.update(camera,target,1);await flush();expect(world!.settled).toBe(true);
    rejectOld(new Error('Late network failure'));await flush();expect(world!.settled).toBe(true);expect(statuses.at(-1)).not.toContain('unavailable');
    await vi.advanceTimersByTimeAsync(8000);expect(counts.get('one.json')).toBe(2);
  });
  it('cancels retries when disposed or when a failed cell leaves the working set',async()=>{
    const {counts}=fixture({'one.json':99});await world!.ready;await flush();camera.x=15;world!.update(camera,target,1);
    await vi.advanceTimersByTimeAsync(60000);expect(counts.get('one.json')).toBe(1);
    camera.x=0;world!.update(camera,target,1);await flush();expect(counts.get('one.json')).toBe(2);
    world!.dispose();world=undefined;window.dispatchEvent(new Event('online'));await vi.advanceTimersByTimeAsync(60000);expect(counts.get('one.json')).toBe(2);
  });
  it('keeps the regional landscape visible until delayed imagery has decoded',async()=>{
    let decode!:(bitmap:unknown)=>void;
    vi.stubGlobal('createImageBitmap',()=>new Promise(resolve=>decode=resolve));
    fixture();await world!.ready;await flush();
    const terrain=world!.root.children.find(o=>o instanceof THREE.Mesh) as THREE.Mesh;
    expect(world!.ids).toEqual(['one']);expect(terrain.visible).toBe(false);expect(world!.holes.value.every(h=>h.z===0)).toBe(true);
    decode({close:vi.fn()});await flush();
    expect(terrain.visible).toBe(true);expect(world!.holes.value[0].z).toBe(2);expect(world!.settled).toBe(true);
  });
  it('owns stable per-tile index buffers across altitude changes and neighbor eviction',async()=>{
    const other={...manifest.tiles[0],id:'two',center:{x:4,z:0},terrain:'two.bin',image:'two.jpg',context:'two.json'};
    fixture({},undefined,{...manifest,size:129,tiles:[...manifest.tiles,other]});await world!.ready;await flush();
    const meshes=world!.root.children.filter(o=>o instanceof THREE.Mesh) as THREE.Mesh[];
    const terrain=meshes.find(m=>m.userData.worldCell==='one')!,neighbor=meshes.find(m=>m!==terrain)!;
    const index=terrain.geometry.getIndex()!,array=index.array;
    expect(index).not.toBe(neighbor.geometry.getIndex());expect(array).toBeInstanceOf(Uint16Array);
    const near=terrain.geometry.drawRange.count;
    camera.y=8;world!.update(camera,target,1);const far=terrain.geometry.drawRange.count;
    expect(far).toBeLessThan(near/8);
    camera.y=2;world!.update(camera,target,1);expect(terrain.geometry.drawRange.count).toBe(near);
    camera.set(-8.6,2,0);world!.update(camera,target,1);expect(world!.count).toBe(1);
    expect(terrain.geometry.getIndex()).toBe(index);expect(index.array).toBe(array);
    expect(terrain.geometry.drawRange.count).toBe(far);
  });
  it('does not reupload terrain topology while hovering around a LOD boundary',async()=>{
    camera.y=.6;fixture({},undefined,{...manifest,size:129});await world!.ready;await flush();
    const terrain=world!.root.children.find(o=>o instanceof THREE.Mesh) as THREE.Mesh;
    camera.x=4.3;world!.update(camera,target,1);const index=terrain.geometry.getIndex()!,version=index.version;
    expect(terrain.userData.step).toBe(2);
    for(const x of [3.95,4.05,3.8,4.1]){camera.x=x;world!.update(camera,target,1);}
    expect(index.version).toBe(version);expect(terrain.userData.step).toBe(2);
    camera.x=3.5;world!.update(camera,target,1);expect(terrain.userData.step).toBe(1);expect(index.version).toBeGreaterThan(version);
  });
  it('retains loaded cells when small heading changes reorder equally distant scenery',async()=>{
    const cells=Array.from({length:17},(_,i)=>{const a=i/17*Math.PI*2;return {...manifest.tiles[0],id:String(i),center:{x:8*Math.cos(a),z:8*Math.sin(a)},terrain:`${i}.bin`,image:`${i}.jpg`,context:`${i}.json`};});
    fixture({},undefined,{...manifest,size:9,tiles:cells});await world!.ready;
    for(let i=0;i<20&&!world!.settled;i++)await flush();
    expect(world!.count).toBe(16);const meshes=world!.root.children.filter(o=>o instanceof THREE.Mesh);
    const original=target.clone();
    try{for(const x of [-.03,.03,-.05,.05]){target.x=x;world!.update(camera,target,1);await flush();expect(world!.root.children.filter(o=>o instanceof THREE.Mesh)).toEqual(meshes);}}
    finally{target.copy(original);}
  });
});
