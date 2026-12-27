/// <reference types="node" />
import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import type {RouteData} from '../data/types';
import {NetworkLayout,SpatialPath} from './network-layout';
import {NetworkModel,sweep} from './network-model';
import {Underground} from './underground';
import {readState,stateHash} from '../state';
import {sampleMeshHeight} from '../data/terrain';
const route=JSON.parse(readFileSync('public/data/route.json','utf8')) as RouteData;
const layout=new NetworkLayout(route),alignment=layout.alignment;
const bore=(id:string)=>layout.bores.find(b=>b.id===id)!;
describe('lateral network and emergency stops',()=>{
  it('uses mapped access routes and three named evacuation stops with explicit provenance',()=>{
    expect(route.network!.paths).toHaveLength(16);expect(layout.stations.map(s=>s.id)).toEqual(['innsbruck-stop','st-jodok-stop','trens-stop']);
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
      const b=bore(child),point=b.path.at(end?b.path.length:0);expect(bore(parent).path.nearest(point).distance,`${child} → ${parent}`).toBeLessThan(bore(parent).radius*.8);
    }
  });
  it('has continuous flyable galleries, 90 m escape spacing and offset exhaust links at every stop',()=>{
    for(const station of layout.stations){
      const center=station.position*alignment.west.length,main=bore(station.id),links=layout.bores.filter(b=>b.feature===station.id&&b.kind==='escape'),ducts=layout.bores.filter(b=>b.feature===station.id&&b.kind==='exhaust');
      expect(main.path.length).toBeCloseTo(.5,3);expect(links).toHaveLength(12);expect(ducts).toHaveLength(10);
      for(const b of [main,...links])for(let d=0;d<b.path.length;d+=.002){const p=b.path.at(d);expect(layout.inside(p)).toBe(true);}
      for(const side of [-35,35])for(let n=0;n<6;n++){
        const d=center-.225+n*.09,p=alignment.point(d,side,-.8),link=links.reduce((a,b)=>a.path.nearest(p).distance<b.path.nearest(p).distance?a:b);expect(link.path.nearest(p).distance).toBeLessThan(1e-6);
        expect(layout.junctions.some(j=>j.child===link&&j.parent.main)).toBe(true);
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
      const cuts=layout.liningCuts(b);expect(cuts.length).toBeGreaterThanOrEqual(2);
      const inside=(p:THREE.Vector3)=>cuts.some(c=>c.planes.every(plane=>plane.distanceToPoint(p)<=0));
      for(const d of [0,b.path.length])expect(inside(b.path.offset(d,b.radius,0))).toBe(true);
      expect(inside(b.path.offset(b.path.length/2,b.radius,0))).toBe(false);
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
  it('connects every auxiliary route through the network, including both logistics galleries',()=>{
    const neighbors=new Map<string,Set<string>>();
    for(const j of layout.junctions)for(const [a,b]of [[j.child.id,j.parent.id],[j.parent.id,j.child.id]]){if(!neighbors.has(a))neighbors.set(a,new Set());neighbors.get(a)!.add(b);}
    const reached=new Set(layout.mainBores.map(b=>b.id)),queue=[...reached];
    for(let i=0;i<queue.length;i++)for(const id of neighbors.get(queue[i])||[])if(!reached.has(id)){reached.add(id);queue.push(id);}
    for(const p of route.network!.paths){expect(reached.has(p.id),p.id).toBe(true);const b=bore(p.id);for(const end of [0,-1])if(!b.portals.includes(end))expect(layout.connectedEnd(b,end),`${p.id} end ${end}`).toBe(true);}
    for(const id of ['saxen-connection','padaster-connection']){const p=route.network!.paths.find(p=>p.id===id)!;expect(p.wayIds).toHaveLength(0);expect(p.evidence).toContain('Illustrative model connection only');}
  });
  it('has real unobstructed mouths in auxiliary linings, without relying on a fragment shader',()=>{
    const model=new NetworkModel(layout);model.root.updateMatrixWorld(true);
    const lining:THREE.Object3D[]=[];model.root.traverse(o=>{if(o.userData.lining)lining.push(o);});
    const ray=new THREE.Raycaster();
    for(const j of layout.junctions){
      const end=j.at===0,stop=end?Math.min(.018,j.child.path.length):Math.max(0,j.child.path.length-.018);
      for(let d=0;d<Math.abs(stop-j.at);d+=.002){
        const from=j.child.path.at(j.at+(end?1:-1)*d),to=j.child.path.at(j.at+(end?1:-1)*Math.min(d+.002,Math.abs(stop-j.at))),delta=to.clone().sub(from);
        ray.set(from,delta.clone().normalize());ray.near=.00001;ray.far=delta.length()-.00001;
        expect(ray.intersectObjects(lining,false).length,`${j.child.id} → ${j.parent.id} at ${d}`).toBe(0);
      }
    }
    model.dispose();
  },15000);
  it('eases branch floors onto their parent floor plane at both ends',()=>{
    for(const j of layout.junctions){
      if(j.child.kind==='exhaust'||j.parent.main)continue;
      const floor=j.child.path.offset(j.at,0,layout.floorHeight(j.child,j.at)),parent=j.parent.path.offset(j.parentAt,0,layout.floorHeight(j.parent,j.parentAt)),normal=j.parent.path.basis(j.parentAt).up;
      expect(Math.abs(normal.dot(floor.sub(parent))),`${j.child.id} → ${j.parent.id}`).toBeLessThan(.00001);
    }
  });
  it('cuts the main lining and its segment rings at each access and railway connection',()=>{
    const underground=new Underground(route,layout),ray=new THREE.Raycaster();
    try{
      for(const j of layout.junctions.filter(j=>j.parent.main&&!['escape','exhaust'].includes(j.child.kind))){
        const end=j.at===0,point=j.child.path.at(j.at),camera=j.child.path.at(j.at+(end?.015:-.015));underground.update(camera,point);underground.root.updateMatrixWorld(true);
        const surfaces:THREE.Object3D[]=[];underground.root.traverse(o=>{if(o instanceof THREE.Mesh&&['lining','service'].includes(o.userData.component))surfaces.push(o);});
        for(let d=0;d<.014;d+=.002){const a=j.child.path.at(j.at+(end?d:-d)),b=j.child.path.at(j.at+(end?d+.002:-d-.002)),delta=b.clone().sub(a);ray.set(a,delta.clone().normalize());ray.near=.00001;ray.far=delta.length()-.00001;expect(ray.intersectObjects(surfaces,false).length,`${j.child.id} → ${j.parent.id} at ${d}`).toBe(0);}
        if(j.child.id==='aica-service'){
          const floor=j.parent.path.offset(j.parentAt,0,layout.floorHeight(j.parent,j.parentAt));
          ray.set(floor.clone().add(new THREE.Vector3(0,.001,0)),new THREE.Vector3(0,-1,0));ray.near=0;ray.far=.0011;
          expect(ray.intersectObjects(surfaces,false).length,'service floor retained under its junction').toBeGreaterThan(0);
        }
      }
    }finally{underground.dispose();}
  },60000);
});
