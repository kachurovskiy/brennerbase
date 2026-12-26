import * as THREE from 'three';
import {TunnelAlignment} from './alignment';
import type {NetworkPath,NetworkPoint,NetworkStation,RouteData} from '../data/types';

/** Distances and nearest points are fully 3D, including sloping lateral routes. */
export class SpatialPath {
  readonly points:THREE.Vector3[];readonly distances=[0];readonly length:number;readonly bounds:THREE.Box3;
  constructor(points:NetworkPoint[]){this.points=points.map(p=>new THREE.Vector3(p.x,p.y,p.z));this.bounds=new THREE.Box3().setFromPoints(this.points);for(let i=1;i<this.points.length;i++)this.distances.push(this.distances.at(-1)!+this.points[i].distanceTo(this.points[i-1]));this.length=this.distances.at(-1)!;}
  at(d:number){d=THREE.MathUtils.clamp(d,0,this.length);let lo=1,hi=this.points.length-1;while(lo<hi){const m=(lo+hi)>>1;if(this.distances[m]<d)lo=m+1;else hi=m;}const n=this.distances[lo]-this.distances[lo-1];return this.points[lo-1].clone().lerp(this.points[lo],n?(d-this.distances[lo-1])/n:0);}
  nearest(p:THREE.Vector3){let distance=Infinity,at=0;for(let i=1;i<this.points.length;i++){const a=this.points[i-1],b=this.points[i],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,t=THREE.MathUtils.clamp(((p.x-a.x)*dx+(p.y-a.y)*dy+(p.z-a.z)*dz)/(dx*dx+dy*dy+dz*dz||1),0,1),d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2+(p.z-a.z-t*dz)**2;if(d<distance){distance=d;at=this.distances[i-1]+t*(this.distances[i]-this.distances[i-1]);}}return{distance:Math.sqrt(distance),at,point:this.at(at)};}
  basis(d:number){const forward=this.at(d+.002).sub(this.at(d-.002)).normalize(),right=new THREE.Vector3(forward.z,0,-forward.x).normalize();return{forward,right,up:new THREE.Vector3().crossVectors(forward,right).normalize()};}
  offset(d:number,x=0,y=0){const {right,up}=this.basis(d);return this.at(d).addScaledVector(right,x).addScaledVector(up,y);}
}
export interface NetworkBore {id:string;feature:string;kind:NetworkPath['kind']|'station'|'escape'|'exhaust';radius:number;path:SpatialPath;portals:number[]}
export interface Opening {point:THREE.Vector3;end?:THREE.Vector3;radius:number}
export class NetworkLayout {
  readonly bores:NetworkBore[]=[];readonly openings:Opening[]=[];
  readonly features:(NetworkPath|NetworkStation)[];
  readonly stations:NetworkStation[];
  constructor(readonly route:RouteData,readonly alignment=new TunnelAlignment(route)){
    this.stations=route.network?.stations||[];this.features=[...this.stations,...(route.network?.paths||[])];
    for(const p of route.network?.paths||[])this.bores.push({id:p.id,feature:p.id,kind:p.kind,radius:p.radiusM/1000,path:new SpatialPath(p.points),portals:p.portals});
    for(const s of this.stations){
      const d=s.position*alignment.west.length,start=d-s.lengthM/2000,end=d+s.lengthM/2000;
      this.bores.push({id:s.id,feature:s.id,kind:'station',radius:.004,path:new SpatialPath(Array.from({length:51},(_,i)=>alignment.point(start+(end-start)*i/50,0))),portals:[]});
      // Repeated main cross-passages must not seal the longitudinal safe gallery.
      for(let crossing=.333/2;crossing<alignment.west.length;crossing+=.333)if(crossing>start&&crossing<end)this.openings.push({point:alignment.point(crossing,0,-.8),radius:.005});
      for(let offset=-.225;offset<=.226;offset+=.09)for(const lane of [-35,35]){
        const a=alignment.point(d+offset,0,-.8),b=alignment.point(d+offset,lane,-.8);
        this.bores.push({id:`${s.id}-escape-${offset}-${lane}`,feature:s.id,kind:'escape',radius:.0022,path:new SpatialPath([a,b]),portals:[]});
        this.openings.push({point:alignment.point(d+offset,lane-Math.sign(lane)*3.9,-.8),radius:.0027},{point:alignment.point(d+offset,Math.sign(lane)*3.8,-.8),radius:.0027});
        if(offset+.045<.25){const c=alignment.point(d+offset+.045,0,2.1),e=alignment.point(d+offset+.045,lane,2.1);
          this.bores.push({id:`${s.id}-exhaust-${offset}-${lane}`,feature:s.id,kind:'exhaust',radius:.001,path:new SpatialPath([c,e]),portals:[]});this.openings.push({point:alignment.point(d+offset+.045,lane-Math.sign(lane)*3.4,2.1),radius:.0013},{point:alignment.point(d+offset+.045,Math.sign(lane)*3.3,2.1),radius:.0013});}
      }
    }
    // Both ends of every lateral route make an opening where they meet another bore.
    for(const bore of this.bores.filter(b=>!['escape','exhaust'].includes(b.kind)))for(const d of [0,bore.path.length])this.openings.push({point:bore.path.at(d),radius:bore.radius+.001});
    for(const j of route.network?.joins||[])this.openings.push({point:new THREE.Vector3(j.point.x,j.point.y,j.point.z),radius:j.radiusM/1000});
  }
  nearest(p:THREE.Vector3){let best:{bore:NetworkBore;distance:number;at:number;point:THREE.Vector3}|undefined;for(const bore of this.bores){if(best&&bore.path.bounds.distanceToPoint(p)>best.distance)continue;const n=bore.path.nearest(p);if(!best||n.distance<best.distance)best={bore,...n};}return best;}
  inside(p:THREE.Vector3){return this.bores.some(b=>b.kind!=='exhaust'&&b.path.bounds.distanceToPoint(p)<b.radius&&b.path.nearest(p).distance<b.radius*.96);}
  openingSpheres(center:THREE.Vector3,radius:number){return this.openings.filter(o=>o.point.distanceTo(center)<radius+o.radius).sort((a,b)=>a.point.distanceToSquared(center)-b.point.distanceToSquared(center));}
  terminalOpenings(bore:NetworkBore){
    const holes:Opening[]=[];
    for(const [index,d]of [[0,0],[-1,bore.path.length]]){
      if(bore.portals.includes(index))continue;const p=bore.path.at(d);
      for(const parent of this.bores){if(parent===bore||['escape','exhaust'].includes(parent.kind)||parent.path.bounds.distanceToPoint(p)>parent.radius)continue;const near=parent.path.nearest(p);if(near.distance<parent.radius*.9)holes.push({point:parent.path.at(near.at-.02),end:parent.path.at(near.at+.02),radius:parent.radius});}
      const mainDistance=this.alignment.west.nearest(p)*this.alignment.west.length;
      for(const[x,y,radius]of [[-35,0,.00405],[35,0,.00405],[0,-12,.003]])if(p.distanceTo(this.alignment.point(mainDistance,x,y))<radius)holes.push({point:this.alignment.point(mainDistance-.02,x,y),end:this.alignment.point(mainDistance+.02,x,y),radius});
    }
    return holes;
  }
  feature(id:string){return this.features.find(f=>f.id===id);}
  focus(id:string){const bore=this.bores.find(b=>b.id===id);return bore?bore.path.at(bore.path.length/2):undefined;}
}
