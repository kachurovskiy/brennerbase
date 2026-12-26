/// <reference types="node" />
import {readFileSync} from 'node:fs';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import * as THREE from 'three';
import {Navigation} from './navigation';
import {TunnelAlignment,Underground,CHUNK_KM} from './underground';
import {FlightPath} from '../flight/path';
import {sampleMeshHeight} from '../data/terrain';
import type {RouteData,TerrainMeta} from '../data/types';

const route:RouteData=JSON.parse(readFileSync('public/data/route.json','utf8')),meta:TerrainMeta=JSON.parse(readFileSync('public/data/terrain.json','utf8'));
const bytes=readFileSync('public/data/terrain.bin'),heights=new Uint16Array(meta.width*meta.height);for(let i=0;i<heights.length;i++)heights[i]=bytes.readUInt16LE(i*2);
const ground=(p:{x:number;z:number})=>sampleMeshHeight(meta,heights,p.x,p.z)/1000;
const create=()=>new Navigation(Object.assign(new EventTarget(),{focus(){},setPointerCapture(){},hasPointerCapture(){return false;}}) as unknown as HTMLCanvasElement,route,meta,ground,()=>{});
beforeEach(()=>{vi.stubGlobal('window',new EventTarget());vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false,querySelector(){return null;}}));vi.stubGlobal('matchMedia',()=>({matches:true}));});
afterEach(()=>vi.unstubAllGlobals());

describe('one continuous camera',()=>{
  it('parameterizes routes by distance, including duplicate vertices',()=>{
    const path=new FlightPath([{x:0,z:0},{x:0,z:0},{x:3,z:0},{x:3,z:4}]);expect(path.at(5/7)).toEqual({x:3,z:2});expect(path.nearest({x:4,z:2})).toBeCloseTo(5/7);
  });
  it('follows the full mapped route in both directions, above the displayed terrain, and stops',()=>{
    const nav=create(),p=nav.path.at(0);nav.restore([p.x,ground(p)+1.4,p.z-.8,p.x,ground(p),p.z]);nav.speed=1.8;
    let time=1000;
    for(const direction of [1,-1]){
      nav.direction=direction;nav.toggleFollow();let previous=nav.camera.position.clone(),steps=0;
      while(nav.playing&&steps++<2500){time+=50;nav.update(time);expect(Math.hypot(nav.camera.position.x-previous.x,nav.camera.position.z-previous.z)).toBeLessThan(.2);expect(nav.camera.position.y-ground(nav.camera.position)).toBeGreaterThanOrEqual(.11999);previous.copy(nav.camera.position);}
      expect(nav.playing).toBe(false);expect(nav.progress).toBe(direction===1?1:0);
    }
    nav.dispose();
  });
  it('allows underground movement, normalizes diagonals and clears held inputs on blur',()=>{
    const nav=create();nav.restore([0,.79,0,0,.79,.02]);nav.hold('KeyW',true);nav.hold('KeyD',true);let time=1000;nav.update(time);const start=nav.camera.position.clone();
    for(let i=0;i<20;i++)nav.update(time+=50);
    expect(nav.camera.position.distanceTo(start)).toBeGreaterThan(.001);expect(nav.camera.position.distanceTo(start)).toBeLessThan(.0015);
    nav.hold('KeyW',false);nav.hold('KeyD',false);nav.hold('KeyQ',true);nav.update(time+=50);expect(nav.camera.position.y).toBeLessThan(.79);
    window.dispatchEvent(new Event('blur'));const end=nav.camera.position.clone();nav.update(time+=5000);nav.update(time+=50);expect(nav.camera.position.equals(end)).toBe(true);nav.dispose();
  });
  it('restores a shared camera paused, rejects invalid poses, and suspends motion behind dialogs',()=>{
    const nav=create();const pose=[2,.8,2,2,.79,2.1];expect(nav.restore(pose)).toBe(true);expect(nav.snapshot().pose).toEqual(pose);expect(nav.playing).toBe(false);
    expect(nav.restore([Infinity,0,0,0,0,0])).toBe(false);expect(nav.restore([0,0,0,0,0,0])).toBe(false);expect(nav.snapshot().pose).toEqual(pose);
    nav.toggleFollow();window.dispatchEvent(Object.assign(new Event('keydown'),{code:'Escape'}));expect(nav.playing).toBe(false);
    nav.toggleFollow();vi.spyOn(document,'querySelector').mockReturnValue({} as Element);expect(nav.update(1000)).toBe(false);expect(nav.playing).toBe(false);nav.dispose();
  });
  it('resolves roads at village scale while retaining centimetre-scale close inspection',()=>{
    const nav=create();nav.restore([0,2,0,0,.8,0]);nav.updateClipping(1.2,1.2);
    // Approximate one depth-buffer step at the target, assuming 24-bit depth.
    const precisionM=()=>nav.range**2*(nav.camera.far-nav.camera.near)/(nav.camera.far*nav.camera.near*(2**24-1))*1000;
    expect(precisionM()).toBeLessThan(.1);
    nav.restore([0,.8,0,0,.79,0]);nav.updateClipping(.0004,.01);
    expect(nav.camera.near).toBeLessThan(.0005);expect(precisionM()).toBeLessThan(.001);nav.dispose();
  });
  it('flies along camera pitch, accelerates and brakes without an orbit pivot',()=>{
    const nav=create();nav.restore([.5,2,2,.5,2.2,1.8]);const start=nav.camera.position.clone(),heading=nav.controls.target.clone().sub(start);let time=1000;
    nav.hold('KeyW',true);nav.update(time);for(let i=0;i<30;i++)nav.update(time+=50);
    expect(nav.camera.position.y).toBeGreaterThan(start.y+.005);expect(nav.camera.position.z).toBeLessThan(start.z-.005);
    expect(nav.controls.target.clone().sub(nav.camera.position).distanceTo(heading)).toBeLessThan(1e-10);
    const fast=nav.snapshot().velocity;nav.hold('KeyW',false);for(let i=0;i<70;i++)nav.update(time+=50);
    expect(fast).toBeGreaterThan(5);expect(nav.snapshot().velocity).toBe(0);const stopped=nav.camera.position.clone();nav.update(time+=50);expect(nav.camera.position.equals(stopped)).toBe(true);nav.dispose();
  });
});
describe('continuous underground detail',()=>{
  it('anchors both circular bores to the mapped alignments and preserves diameter',()=>{
    const alignment=new TunnelAlignment(route);
    for(const progress of [0,.15,.55,.88,1]){
      const d=progress*alignment.west.length,west=alignment.west.at(progress),east=alignment.east.at(alignment.east.nearest(west));
      expect(alignment.point(d,-35).distanceTo(new THREE.Vector3(west.x,.79,west.z))).toBeLessThan(.00001);
      expect(alignment.point(d,35).distanceTo(new THREE.Vector3(east.x,.79,east.z))).toBeLessThan(.00001);
      expect(alignment.point(d,-35-4.05).distanceTo(alignment.point(d,-35+4.05))).toBeCloseTo(.0081,7);
      expect(alignment.point(d,-3,-12).distanceTo(alignment.point(d,3,-12))).toBeCloseTo(.006,7);
    }
  });
  it('retains a bounded, contiguous window while moving and unloads detail at corridor scale',()=>{
    const underground=new Underground(route),alignment=underground.alignment,d=.55*alignment.west.length;
    for(const at of [d,d+CHUNK_KM*2,d+CHUNK_KM*5]){
      const point=alignment.point(at),camera=point.clone().add(new THREE.Vector3(.025,.03,.025));underground.update(camera,point);
      expect(underground.count).toBe(3);expect(underground.clip.value.y-underground.clip.value.x).toBeGreaterThan(.8);
      const boxes=underground.root.children.map(child=>new THREE.Box3().setFromObject(child));expect(boxes.every(box=>!box.isEmpty()&&Number.isFinite(box.min.x))).toBe(true);
    }
    underground.update(new THREE.Vector3(40,40,40),new THREE.Vector3());expect(underground.count).toBe(0);underground.dispose();
  },15000);
});
