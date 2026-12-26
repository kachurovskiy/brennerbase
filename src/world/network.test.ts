/// <reference types="node" />
import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import type {RouteData} from '../data/types';
import {NetworkLayout,SpatialPath} from './network-layout';
import {NetworkModel,sweep} from './network-model';
import {readState,stateHash} from '../state';
import {sampleMeshHeight} from '../data/terrain';
const route=JSON.parse(readFileSync('public/data/route.json','utf8')) as RouteData;
const layout=new NetworkLayout(route),alignment=layout.alignment;
const bore=(id:string)=>layout.bores.find(b=>b.id===id)!;
describe('lateral network and emergency stops',()=>{
  it('uses mapped access routes and three named evacuation stops with explicit provenance',()=>{
    expect(route.network!.paths).toHaveLength(14);expect(layout.stations.map(s=>s.id)).toEqual(['innsbruck-stop','st-jodok-stop','trens-stop']);
    for(const id of ['ahrental-access','wolf-access','mules-access','ampass-access','tulfes-rescue','trens-access']){
      const feature=route.network!.paths.find(p=>p.id===id)!;expect(feature.wayIds.length).toBeGreaterThan(0);expect(feature.points.length).toBeGreaterThan(40);expect(feature.evidence).toContain('illustrative');expect(feature.source).toMatch(/^https:\/\/www.bbt-se.com\//);
    }
    expect(route.network!.limitations).toContain('Not an exhaustive');
  });
  it('closes the modeled main and branch junctions without mismatched heights',()=>{
    for(const [id,lane,drop]of [['ahrental-access',-35,0],['wolf-access',-35,0],['mules-access',-35,0],['bypass-west',-35,0],['bypass-east',35,0],['aica-service',0,-12]] as const){
      const p=bore(id).path.at(bore(id).path.length),d=alignment.west.nearest(p)*alignment.west.length;let lo=Math.max(0,d-.02),hi=Math.min(alignment.west.length,d+.02);
      for(let i=0;i<45;i++){const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3;if(p.distanceToSquared(alignment.point(a,lane,drop))<p.distanceToSquared(alignment.point(b,lane,drop)))hi=b;else lo=a;}
      expect(p.distanceTo(alignment.point((lo+hi)/2,lane,drop)),id).toBeLessThan(.000003);
    }
    for(const [child,parent,end]of [['ampass-access','tulfes-rescue',true],['tulfes-rescue','bypass-west',true],['bypass-east','inntal-bypass',false],['bypass-west','inntal-bypass',false],['wolf-spoil','wolf-access',true],['trens-access','mules-access',false],['trens-access','trens-stop',true]] as const){
      const b=bore(child),point=b.path.at(end?b.path.length:0);expect(bore(parent).path.nearest(point).distance,`${child} → ${parent}`).toBeLessThan(.000003);
    }
  });
  it('has continuous flyable galleries, 90 m escape spacing and offset exhaust links at every stop',()=>{
    for(const station of layout.stations){
      const center=station.position*alignment.west.length,main=bore(station.id),links=layout.bores.filter(b=>b.feature===station.id&&b.kind==='escape'),ducts=layout.bores.filter(b=>b.feature===station.id&&b.kind==='exhaust');
      expect(main.path.length).toBeCloseTo(.5,3);expect(links).toHaveLength(12);expect(ducts).toHaveLength(10);
      for(const b of [main,...links])for(let d=0;d<b.path.length;d+=.002){const p=b.path.at(d);expect(layout.inside(p)).toBe(true);}
      for(const side of [-35,35])for(let n=0;n<6;n++){
        const d=center-.225+n*.09,p=alignment.point(d,side,-.8),link=links.reduce((a,b)=>a.path.nearest(p).distance<b.path.nearest(p).distance?a:b);expect(link.path.nearest(p).distance).toBeLessThan(1e-6);
        const innerWall=alignment.point(d,side-Math.sign(side)*3.9,-.8);expect(layout.openings.some(o=>o.point.distanceTo(innerWall)<o.radius)).toBe(true);
      }
    }
  });
  it('keeps the northern railway crossover bores vertically separated',()=>{
    const w=bore('bypass-west'),e=bore('bypass-east');let crossings=0;
    for(let d=.6;d<w.path.length-.6;d+=.005){const p=w.path.at(d);for(let t=.6;t<e.path.length-.6;t+=.005){const q=e.path.at(t);if(Math.hypot(p.x-q.x,p.z-q.z)<.003){crossings++;expect(Math.abs(p.y-q.y)).toBeGreaterThan(w.radius+e.radius+.001);}}}
    expect(crossings).toBeGreaterThan(0);
  });
  it('cuts passage shells out of parent galleries instead of obstructing their interiors',()=>{
    for(const b of layout.bores.filter(b=>b.kind==='escape')){
      const holes=layout.terminalOpenings(b);expect(holes.length).toBeGreaterThanOrEqual(2);
      for(const d of [0,b.path.length]){const wall=b.path.offset(d,b.radius,0);expect(holes.some(h=>new THREE.Line3(h.point,h.end||h.point).closestPointToPoint(wall,true,new THREE.Vector3()).distanceTo(wall)<h.radius)).toBe(true);}
      const wall=b.path.offset(b.path.length/2,b.radius,0);expect(holes.some(h=>new THREE.Line3(h.point,h.end||h.point).closestPointToPoint(wall,true,new THREE.Vector3()).distanceTo(wall)<h.radius)).toBe(false);
    }
  });
  it('anchors surface portal floors to the prepared elevation cells',()=>{
    const world=JSON.parse(readFileSync('public/data/world/manifest.json','utf8'));
    const meta=JSON.parse(readFileSync('public/data/terrain.json','utf8')),raw=readFileSync('public/data/terrain.bin'),coarse=new Uint16Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
    for(const p of route.network!.paths)for(const index of p.portals){const point=p.points.at(index)!,cell=world.tiles.find((t:any)=>point.x*1000>=t.bounds.minX&&point.x*1000<=t.bounds.maxX&&point.z*1000>=t.bounds.minZ&&point.z*1000<=t.bounds.maxZ),buffer=readFileSync('public/data/world/'+cell.terrain),size=world.size,c=(point.x*1000-cell.bounds.minX)/world.tileSizeM*(size-1),r=(point.z*1000-cell.bounds.minZ)/world.tileSizeM*(size-1),x=Math.floor(c),z=Math.floor(r),a=c-x,b=r-z;
      const at=(x:number,z:number)=>{const px=cell.bounds.minX/1000+x*world.tileSizeM/(size-1)/1000,pz=cell.bounds.minZ/1000+z*world.tileSizeM/(size-1)/1000,edge=Math.min(x,z,size-1-x,size-1-z)*world.tileSizeM/(size-1)/1000;return THREE.MathUtils.lerp(sampleMeshHeight(meta,coarse,px,pz),buffer.readUInt16LE((z*size+x)*2),THREE.MathUtils.smoothstep(edge,0,.15));};
      const height=a+b<=1?at(x,z)+a*(at(x+1,z)-at(x,z))+b*(at(x,z+1)-at(x,z)):at(x+1,z+1)+(1-a)*(at(x,z+1)-at(x+1,z+1))+(1-b)*(at(x+1,z)-at(x+1,z+1));
      expect(Math.abs(point.y*1000-p.radiusM*.6-height),p.id).toBeLessThan(.01);
    }
  });
  it('keeps bounded detail and finite sweep geometry while flying between distant routes',()=>{
    const model=new NetworkModel(layout);
    for(const id of ['ahrental-access','trens-stop','tulfes-rescue','wolf-access']){
      const p=layout.focus(id)!;model.update(p,true);expect(model.detailCount).toBeGreaterThan(0);expect(model.detailCount).toBeLessThanOrEqual(3);
    }
    model.update(new THREE.Vector3(40,40,40),false);expect(model.detailCount).toBe(0);model.dispose();
    const path=new SpatialPath([{x:0,y:0,z:0},{x:0,y:.2,z:1},{x:1,y:.3,z:2}]),g=sweep(path,0,path.length,[[-.004,0],[.004,0]],.02);
    expect([...g.getAttribute('position').array].every(Number.isFinite)).toBe(true);expect([...g.getAttribute('normal').array].every(Number.isFinite)).toBe(true);g.dispose();
  });
  it('restores named network selections from shared links without accepting unknown IDs',()=>{
    const ids=layout.features.map(f=>f.id),state=readState('#component=trens-stop&at=.79',['brenner'],ids);expect(state.component).toBe('trens-stop');expect(readState(stateHash(state),['brenner'],ids)).toEqual(state);expect(readState('#component=unknown',['brenner'],ids).component).toBe('');
  });
});
