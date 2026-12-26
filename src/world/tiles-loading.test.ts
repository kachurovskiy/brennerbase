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
    updateDetail(){}dispose(){this.root.clear();}
  }};
});
const manifest:WorldManifest={size:3,tileSizeM:4000,tiles:[{id:'one',name:'Forest',center:{x:0,z:0},terrain:'one.bin',image:'one.jpg',context:'one.json',uvCorners:[[0,1],[1,1],[0,0],[1,0]],buildings:0,mappedTrees:9,forestPolygons:1}],places:[],counts:{buildings:0,mappedTrees:9},overview:{image:'overview.jpg',uvCorners:[]}};
const camera=new THREE.Vector3(0,2,0),target=new THREE.Vector3(0,1,-1);
let world:WorldTiles|undefined;
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('window',new EventTarget());vi.stubGlobal('createImageBitmap',async()=>({close:vi.fn()}));camera.set(0,2,0);});
afterEach(()=>{world?.dispose();world=undefined;vi.useRealTimers();vi.unstubAllGlobals();});
function fixture(failures:Record<string,number>={},override?:(file:string,attempt:number)=>Promise<unknown>|undefined){
  const counts=new Map<string,number>(),requests:{file:string;cache?:RequestCache}[]=[],statuses:string[]=[];
  vi.stubGlobal('fetch',vi.fn(async(url:string,init:RequestInit)=>{
    const file=url.split('/').at(-1)!,attempt=(counts.get(file)||0)+1;counts.set(file,attempt);requests.push({file,cache:init.cache});
    const special=override?.(file,attempt);if(special)return special;
    return {ok:attempt>(failures[file]||0),json:async()=>file==='manifest.json'?manifest:{baseElevation:600,buildings:[]},arrayBuffer:async()=>new Uint16Array(9).fill(600).buffer,blob:async()=>new Blob()};
  }));
  world=new WorldTiles(()=>.6,()=>world?.update(camera,target,1),s=>statuses.push(s),()=>{},()=>{});
  return {counts,requests,statuses};
}
const flush=()=>vi.advanceTimersByTimeAsync(30);

describe('scenery request recovery',()=>{
  it('keeps trees and buildings when imagery fails and retries imagery without rebuilding scenery',async()=>{
    const {counts,requests}=fixture({'one.jpg':2});await world!.ready;await flush();
    expect(world!.ids).toEqual(['one']);expect(world!.treeCount).toBe(9);expect(world!.settled).toBe(false);
    const model=world!.root.children.find(o=>o instanceof THREE.Group),terrain=world!.root.children.find(o=>o instanceof THREE.Mesh) as THREE.Mesh;
    expect(terrain.visible).toBe(true);expect((terrain.material as THREE.MeshStandardMaterial).map).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);expect(counts.get('one.jpg')).toBe(2);
    await vi.advanceTimersByTimeAsync(4000);expect(counts.get('one.jpg')).toBe(3);expect(world!.settled).toBe(true);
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
});
