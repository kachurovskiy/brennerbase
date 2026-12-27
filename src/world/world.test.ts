/// <reference types="node" />
import {readFileSync} from 'node:fs';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import * as THREE from 'three';
import {Navigation} from './navigation';
import {TunnelAlignment,Underground,CHUNK_KM} from './underground';
import {FlightPath} from '../flight/path';
import {sampleMeshHeight} from '../data/terrain';
import {coarseTube} from './alignment';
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
    expect(nav.camera.position.distanceTo(start)).toBeGreaterThan(.5);expect(nav.camera.position.distanceTo(start)).toBeLessThan(1.2);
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
  it('maintains useful ground-level speed after close inspection and across frame rates',()=>{
    const fly=(frameMs:number,diagonal=false,precision=false,boost=false)=>{
      const nav=new Navigation({addEventListener(){}} as unknown as HTMLCanvasElement,route,meta,()=>.6,()=>{});
      nav.restore([-10,.605,-10,-10,.605,-10.01]);nav.hold('KeyW',true);if(diagonal)nav.hold('KeyD',true);if(precision)nav.hold('KeyC',true);if(boost)nav.hold('ShiftLeft',true);
      const start=nav.camera.position.clone();nav.update(1000);for(let t=frameMs;t<=2000;t+=frameMs)nav.update(1000+t);
      const distance=start.distanceTo(nav.camera.position);nav.dispose();return distance;
    };
    const fast=fly(20);expect(fast).toBeGreaterThan(1.1);expect(fast).toBeLessThan(1.2);
    for(const frame of [200,500,1000])expect(fly(frame)).toBeCloseTo(fast,8);
    expect(fly(20,true)).toBeCloseTo(fast,8);expect(fly(20,false,false,true)).toBeCloseTo(fast*4,8);
    expect(fly(20,false,true)).toBeGreaterThan(.014);expect(fly(20,false,true)).toBeLessThan(.016);
    expect(fly(20,false,true,true)).toBeCloseTo(fly(20,false,true),8);
  });
  it('keeps precise tube inspection available and never catches up after hiding the tab',()=>{
    const nav=create(),alignment=new TunnelAlignment(route),p=alignment.point(alignment.west.length*.55,-35);
    nav.restore([...p.toArray(),...p.clone().add(new THREE.Vector3(0,0,.01)).toArray()]);nav.hold('KeyE',true);nav.hold('KeyC',true);nav.update(1000);nav.update(2000);
    expect(nav.camera.position.distanceTo(p)).toBeGreaterThan(.001);expect(nav.camera.position.distanceTo(p)).toBeLessThan(.0012);
    Object.defineProperty(document,'hidden',{value:true});document.dispatchEvent(new Event('visibilitychange'));const end=nav.camera.position.clone();nav.update(65000);nav.update(66000);expect(nav.camera.position.equals(end)).toBe(true);nav.dispose();
  });
  it('counts movement held entirely between two delayed render frames',()=>{
    const nav=new Navigation({addEventListener(){}} as unknown as HTMLCanvasElement,route,meta,()=>.6,()=>{});
    nav.restore([-10,.605,-10,-10,.605,-11]);nav.hold('KeyW',true,1000);nav.hold('KeyW',false,2500);
    expect(nav.camera.position.z).toBeLessThan(-10.8);expect(nav.camera.position.z).toBeGreaterThan(-10.9);
    const released=nav.camera.position.clone();nav.update(2400);expect(nav.camera.position.equals(released)).toBe(true);
    nav.update(2600);nav.update(3600);const stopped=nav.camera.position.clone();nav.update(4600);expect(nav.camera.position.distanceTo(stopped)).toBeLessThan(.000001);nav.dispose();
  });
  it('widens the view during boost, restores it during precision, and respects reduced motion',()=>{
    vi.stubGlobal('matchMedia',()=>({matches:false}));const nav=create();nav.restore([-10,3,-10,-10,3,-11]);nav.hold('KeyW',true);nav.hold('ShiftLeft',true);nav.update(1000);
    for(let time=1020;time<=2000;time+=20)nav.update(time);expect(nav.camera.fov).toBeGreaterThan(79);
    nav.hold('KeyC',true);for(let time=2020;time<=3000;time+=20)nav.update(time);expect(nav.camera.fov).toBeLessThan(69);
    vi.stubGlobal('matchMedia',()=>({matches:true}));nav.hold('KeyC',false);for(let time=3020;time<=4000;time+=20)nav.update(time);expect(nav.camera.fov).toBeCloseTo(68,1);nav.dispose();
  });
  it('dollies gently for wheel, trackpad and line input without changing heading or amplifying a distant pivot',()=>{
    const wheel=(delta:number,mode:number,targetDistance:number)=>{
      const nav=new Navigation({addEventListener(){}} as unknown as HTMLCanvasElement,route,meta,()=>.6,()=>{});
      nav.restore([-10,.605,-10,-10,.605,-10+targetDistance]);const start=nav.camera.position.clone(),direction=nav.controls.target.clone().sub(start);
      nav.scroll(delta,mode);nav.update(1000);for(let t=20;t<=1000;t+=20)nav.update(1000+t);
      expect(nav.controls.target.clone().sub(nav.camera.position).distanceTo(direction)).toBeLessThan(1e-10);
      const distance=start.distanceTo(nav.camera.position);nav.dispose();return distance;
    };
    expect(wheel(100,0,100)).toBeCloseTo(wheel(100,0,.01),8);
    expect(wheel(3,1,1)).toBeCloseTo(wheel(48,0,1),8);expect(wheel(6000,0,100)).toBeLessThan(.013);
    expect(wheel(10,0,1)).toBeLessThan(wheel(100,0,1));
    const nav=create();nav.restore([-10,.65,-10,-10,.65,-9]);for(let i=0;i<50;i++)nav.scroll(-6000);
    const start=nav.camera.position.clone();nav.update(1000);for(let t=20;t<=1000;t+=20)nav.update(1000+t);expect(nav.camera.position.distanceTo(start)).toBeLessThan(.2);
    nav.scroll(100);window.dispatchEvent(Object.assign(new Event('keydown'),{code:'Escape'}));const end=nav.camera.position.clone();nav.update(2100);expect(nav.camera.position.equals(end)).toBe(true);nav.dispose();
  });
});
describe('continuous underground detail',()=>{
  it('anchors both circular bores to the mapped alignments and preserves diameter',()=>{
    const alignment=new TunnelAlignment(route);
    for(const progress of [0,.15,.55,.88,1]){
      const d=progress*alignment.west.length,west=alignment.west.at(progress),east=alignment.east.at(alignment.east.nearest(west));
      expect(alignment.point(d,-35).distanceTo(new THREE.Vector3(west.x,alignment.axisElevation(d),west.z))).toBeLessThan(.00001);
      expect(alignment.point(d,35).distanceTo(new THREE.Vector3(east.x,alignment.axisElevation(d),east.z))).toBeLessThan(.00001);
      expect(alignment.point(d,-35-4.05).distanceTo(alignment.point(d,-35+4.05))).toBeCloseTo(.0081,7);
      expect(alignment.point(d,-3,-12).distanceTo(alignment.point(d,3,-12))).toBeCloseTo(.006,7);
    }
  });
  it('meets the terrain at the portals and stays buried beyond the Innsbruck entrance',()=>{
    const alignment=new TunnelAlignment(route),manifest=JSON.parse(readFileSync('public/data/world/manifest.json','utf8'));
    expect(alignment.railElevation(0)).toBeCloseTo(route.portalElevationsM!.north/1000);expect(alignment.railElevation(alignment.summit)).toBeCloseTo(.79);expect(alignment.railElevation(alignment.west.length)).toBeCloseTo(route.portalElevationsM!.south/1000);
    let previous=alignment.axisElevation(0);
    for(let d=.05;d<alignment.west.length;d+=.05){const h=alignment.axisElevation(d);expect(Math.abs(h-previous)).toBeLessThan(.0015);previous=h;}
    for(let d=.05;d<2;d+=.05)for(const x of [-35,35]){
      const p=alignment.point(d,x),cell=manifest.tiles.find((c:{center:{x:number;z:number}})=>Math.abs(p.x-c.center.x)<2&&Math.abs(p.z-c.center.z)<2),bytes=readFileSync('public/data/world/'+cell.terrain);
      const col=(p.x-cell.center.x+2)/4*128,row=(p.z-cell.center.z+2)/4*128,c=Math.floor(col),r=Math.floor(row),a=col-c,b=row-r;
      const h=(dx:number,dz:number)=>bytes.readUInt16LE(((r+dz)*129+c+dx)*2),elevation=a+b<=1?h(0,0)+a*(h(1,0)-h(0,0))+b*(h(0,1)-h(0,0)):h(1,1)+(1-a)*(h(0,1)-h(1,1))+(1-b)*(h(1,0)-h(1,1));
      expect(p.y*1000+4.4,`Crown at ${d.toFixed(2)} km`).toBeLessThan(elevation);
    }
  });
  it('coarse tube rings meet every detailed chunk at the same position and elevation',()=>{
    const alignment=new TunnelAlignment(route),geometry=coarseTube(alignment,-35,0,.0044),chainage=geometry.getAttribute('chainage'),positions=geometry.getAttribute('position');
    const formerBudget=(Math.ceil(alignment.west.length/.02)+Math.ceil(alignment.west.length/CHUNK_KM))*12*6;
    expect(geometry.index!.count,'smooth seams retain the distant tube triangle budget').toBeLessThan(formerBudget*1.1);
    for(let d=CHUNK_KM;d<alignment.west.length;d+=CHUNK_KM){
      let ring=-1;for(let i=0;i<chainage.count;i+=33)if(Math.abs(chainage.getX(i)-d)<.000003){ring=i;break;}
      expect(ring).toBeGreaterThanOrEqual(0);const expected=alignment.point(d,-35+4.4);expect(new THREE.Vector3().fromBufferAttribute(positions,ring).distanceTo(expected)).toBeLessThan(.000003);
    }
    geometry.dispose();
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
