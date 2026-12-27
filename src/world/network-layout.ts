import * as THREE from 'three';
import {TunnelAlignment} from './alignment';
import type {NetworkPath,NetworkPoint,NetworkStation,RouteData} from '../data/types';
import {boreVolume,floorVolume,type CutVolume} from './junction-geometry';

/** Distances and nearest points are fully 3D, including sloping lateral routes. */
export class SpatialPath {
  readonly points:THREE.Vector3[];readonly distances=[0];readonly length:number;readonly bounds:THREE.Box3;
  constructor(points:NetworkPoint[]){this.points=points.map(p=>new THREE.Vector3(p.x,p.y,p.z));this.bounds=new THREE.Box3().setFromPoints(this.points);for(let i=1;i<this.points.length;i++)this.distances.push(this.distances.at(-1)!+this.points[i].distanceTo(this.points[i-1]));this.length=this.distances.at(-1)!;}
  at(d:number){d=THREE.MathUtils.clamp(d,0,this.length);let lo=1,hi=this.points.length-1;while(lo<hi){const m=(lo+hi)>>1;if(this.distances[m]<d)lo=m+1;else hi=m;}const n=this.distances[lo]-this.distances[lo-1];return this.points[lo-1].clone().lerp(this.points[lo],n?(d-this.distances[lo-1])/n:0);}
  nearest(p:THREE.Vector3){let distance=Infinity,at=0;for(let i=1;i<this.points.length;i++){const a=this.points[i-1],b=this.points[i],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,t=THREE.MathUtils.clamp(((p.x-a.x)*dx+(p.y-a.y)*dy+(p.z-a.z)*dz)/(dx*dx+dy*dy+dz*dz||1),0,1),d=(p.x-a.x-t*dx)**2+(p.y-a.y-t*dy)**2+(p.z-a.z-t*dz)**2;if(d<distance){distance=d;at=this.distances[i-1]+t*(this.distances[i]-this.distances[i-1]);}}return{distance:Math.sqrt(distance),at,point:this.at(at)};}
  basis(d:number){const forward=this.at(d+.002).sub(this.at(d-.002)).normalize(),right=new THREE.Vector3(forward.z,0,-forward.x).normalize();return{forward,right,up:new THREE.Vector3().crossVectors(forward,right).normalize()};}
  offset(d:number,x=0,y=0){const {right,up}=this.basis(d);return this.at(d).addScaledVector(right,x).addScaledVector(up,y);}
}
export interface NetworkBore {id:string;feature:string;kind:NetworkPath['kind']|'station'|'escape'|'exhaust';radius:number;path:SpatialPath;portals:number[];main?:boolean}
export interface Opening {point:THREE.Vector3;end?:THREE.Vector3;radius:number}
export interface Junction {child:NetworkBore;parent:NetworkBore;at:number;parentAt:number;span:number}
export class NetworkLayout {
  readonly bores:NetworkBore[]=[];
  readonly mainBores:NetworkBore[]=[];readonly junctions:Junction[]=[];readonly portalOpenings:Opening[]=[];
  private lining=new Map<string,CutVolume[]>();private floors=new Map<string,CutVolume[]>();
  readonly features:(NetworkPath|NetworkStation)[];
  readonly stations:NetworkStation[];
  constructor(readonly route:RouteData,readonly alignment=new TunnelAlignment(route)){
    this.stations=route.network?.stations||[];this.features=[...this.stations,...(route.network?.paths||[])];
    for(const p of route.network?.paths||[])this.bores.push({id:p.id,feature:p.id,kind:p.kind,radius:p.radiusM/1000,path:new SpatialPath(p.points),portals:p.portals});
    for(const s of this.stations){
      const d=s.position*alignment.west.length,start=d-s.lengthM/2000,end=d+s.lengthM/2000;
      this.bores.push({id:s.id,feature:s.id,kind:'station',radius:.004,path:new SpatialPath(Array.from({length:51},(_,i)=>alignment.point(start+(end-start)*i/50,0))),portals:[]});
      for(let offset=-.225;offset<=.226;offset+=.09)for(const lane of [-35,35]){
        const a=alignment.point(d+offset,0,-.8),b=alignment.point(d+offset,lane,-.8);
        this.bores.push({id:`${s.id}-escape-${offset}-${lane}`,feature:s.id,kind:'escape',radius:.0022,path:new SpatialPath([a,b]),portals:[]});
        if(offset+.045<.25){const c=alignment.point(d+offset+.045,0,2.1),e=alignment.point(d+offset+.045,lane,2.1);
          this.bores.push({id:`${s.id}-exhaust-${offset}-${lane}`,feature:s.id,kind:'exhaust',radius:.001,path:new SpatialPath([c,e]),portals:[]});}
      }
    }
    for(const [id,x,y,radius]of [['main-west',-35,0,.00405],['main-east',35,0,.00405],['main-service',0,-12,.003]] as const){
      const distances=new Set([0,alignment.west.length]);for(let d=.02;d<alignment.west.length;d+=.02)distances.add(d);
      const source=route.tubes?.[0].points||route.main;let distance=0;for(let i=1;i<source.length;i++){distance+=Math.hypot(source[i].x-source[i-1].x,source[i].z-source[i-1].z);distances.add(distance);}
      this.mainBores.push({id,feature:'',kind:id==='main-service'?'service':'rail',main:true,radius,path:new SpatialPath([...distances].sort((a,b)=>a-b).map(d=>alignment.point(d,x,y))),portals:id==='main-service'?[]:[0,-1]});
    }
    // A branch enters the side of a gallery, never its uncapped end plane.
    const trens=this.bores.find(b=>b.id==='trens-access'),gallery=this.bores.find(b=>b.id==='trens-stop');
    if(trens&&gallery){const points=trens.path.points.map(p=>p.clone());points[points.length-1]=gallery.path.at(gallery.path.length-.015);trens.path=new SpatialPath(points);}
    this.connect();
    for(const bore of this.bores.filter(b=>b.kind==='station'))for(let d=.333/2;d<alignment.west.length;d+=.333){const point=alignment.point(d);if(bore.path.nearest(point).distance<bore.radius)this.lining.set(bore.id,[...this.liningCuts(bore),boreVolume(alignment.point(d,-35,-.8),alignment.point(d,35,-.8),.00165)]);}
    for(const bore of [...this.bores,...this.mainBores])for(const end of bore.portals){const d=end===0?0:bore.path.length,inside=end===0?Math.min(.04,bore.path.length):Math.max(0,bore.path.length-.04),outside=bore.path.at(d).addScaledVector(bore.path.basis(d).forward,end===0?-.02:.02);this.portalOpenings.push({point:outside,end:bore.path.at(inside),radius:bore.radius+.00045});}
  }
  private connect(){
    const parents=[...this.mainBores,...this.bores.filter(b=>!['escape','exhaust'].includes(b.kind))];
    for(const child of this.bores)for(const end of [0,-1]){
      if(child.portals.includes(end)||child.kind==='station')continue;
      const at=end===0?0:child.path.length,point=child.path.at(at);
      const candidates=parents.filter(p=>p!==child&&p.path.bounds.distanceToPoint(point)<p.radius+.0002).map(parent=>({parent,...parent.path.nearest(point)})).filter(p=>p.distance<p.parent.radius*.96+.0002).sort((a,b)=>a.distance-b.distance);
      const match=candidates[0];if(!match)continue;
      const angle=new THREE.Vector3().crossVectors(child.path.basis(at).forward,match.parent.path.basis(match.at).forward).length();
      const span=Math.min(.3,Math.max(.025,(child.radius+match.parent.radius)*1.5/Math.max(.05,angle)));
      this.junctions.push({child,parent:match.parent,at,parentAt:match.at,span});
    }
    // At a large-to-small bore transition the parent floor can lie below the small
    // bore's invert. Lower the short terminal approach instead of leaving a step or
    // drawing the floor outside its lining. These short approaches are illustrative.
    const shifts=new Map<NetworkBore,{at:number;offset:number;up:THREE.Vector3}[]>();
    for(const j of this.junctions){
      if(j.child.kind==='exhaust')continue;
      const normal=j.parent.path.basis(j.parentAt).up,parentFloor=j.parent.path.offset(j.parentAt,0,this.floorHeight(j.parent,j.parentAt)),up=j.child.path.basis(j.at).up;
      const required=normal.dot(parentFloor.sub(j.child.path.at(j.at)))/Math.max(.1,normal.dot(up)),limit=-j.child.radius*.8;
      if(required<limit){if(!shifts.has(j.child))shifts.set(j.child,[]);shifts.get(j.child)!.push({at:j.at,offset:required-limit,up});}
    }
    for(const [bore,adjustments]of shifts){const old=bore.path;bore.path=new SpatialPath(old.points.map((p,i)=>{const point=p.clone();for(const shift of adjustments)point.addScaledVector(shift.up,shift.offset*(1-THREE.MathUtils.smoothstep(Math.abs(old.distances[i]-shift.at),.008,.05)));return point;}));}
    for(const j of this.junctions){if(j.at>0)j.at=j.child.path.length;j.parentAt=j.parent.path.nearest(j.child.path.at(j.at)).at;}
    const add=(id:string,cuts:CutVolume[])=>this.lining.set(id,[...(this.lining.get(id)||[]),...cuts]);
    for(const j of this.junctions){
      add(j.child.id,this.volumes(j.parent,j.parentAt-j.span,j.parentAt+j.span));
      add(j.parent.id,this.volumes(j.child,j.at-j.span,j.at+j.span));
      const width=j.parent.main?(j.parent.kind==='rail'?(j.child.kind==='rail'?.001575:.003095):.0021):this.floorWidth(j.parent,j.parentAt);
      this.floors.set(j.child.id,[...(this.floors.get(j.child.id)||[]),...this.volumes(j.parent,j.parentAt-j.span,j.parentAt+j.span,width,true)]);
      // Include a third bore at a shared mouth (for example the northern bypass fork).
      for(const other of parents){
        if(other===j.child||other===j.parent||other.path.bounds.distanceToPoint(j.child.path.at(j.at))>j.span+other.radius+j.child.radius)continue;
        let near=other.path.nearest(j.child.path.at(j.at));
        for(let d=Math.max(0,j.at-j.span);d<=Math.min(j.child.path.length,j.at+j.span);d+=.004){const candidate=other.path.nearest(j.child.path.at(d));if(candidate.distance<near.distance)near=candidate;}
        if(near.distance<other.radius+j.child.radius){add(j.child.id,this.volumes(other,near.at-j.span,near.at+j.span));add(other.id,this.volumes(j.child,j.at-j.span,j.at+j.span));}
      }
    }
  }
  volumes(bore:NetworkBore,start:number,end:number,width=bore.radius,floor=false){
    start=Math.max(0,start);end=Math.min(bore.path.length,end);if(end-start<1e-8)return [];
    const rows=new Set([start,end]);for(let d=start+.02;d<end;d+=.02)rows.add(d);for(const d of bore.path.distances)if(d>start&&d<end)rows.add(d);
    const distances=[...rows].sort((a,b)=>a-b),cuts:CutVolume[]=[];
    for(let i=1;i<distances.length;i++){if(distances[i]-distances[i-1]<1e-7)continue;const a=bore.path.at(distances[i-1]),b=bore.path.at(distances[i]);cuts.push(floor?floorVolume(a,b,width):boreVolume(a,b,width));}
    return cuts;
  }
  liningCuts(bore:NetworkBore){return this.lining.get(bore.id)||[];}
  floorCuts(bore:NetworkBore){return this.floors.get(bore.id)||[];}
  mainCuts(center:THREE.Vector3,radius:number){return this.mainBores.flatMap(b=>this.liningCuts(b)).filter(c=>c.bounds.distanceToPoint(center)<radius);}
  railMouthCuts(center:THREE.Vector3,radius:number){return this.junctions.filter(j=>j.parent.main&&j.child.kind==='rail'&&j.child.path.at(j.at).distanceTo(center)<radius+j.span).flatMap(j=>this.volumes(j.child,j.at-j.span,j.at+j.span));}
  floorHeight(bore:NetworkBore,d:number,depth=0):number {
    let height=bore.main?(bore.kind==='rail'?-.00227:-.001875):-bore.radius*.6;
    if(depth>4)return height;
    for(const j of this.junctions){
      if(j.child!==bore)continue;const distance=Math.abs(d-j.at),blend=1-THREE.MathUtils.smoothstep(distance,Math.min(j.span,bore.path.length*.15),Math.min(j.span+.04,bore.path.length*.5));if(!blend)continue;
      const parent=j.parent,parentHeight=parent.main&&parent.kind==='rail'&&bore.kind==='rail'?-.00265:this.floorHeight(parent,j.parentAt,depth+1);
      const point=parent.path.offset(j.parentAt,0,parentHeight),normal=parent.path.basis(j.parentAt).up,axis=bore.path.at(d),up=bore.path.basis(d).up;
      const target=normal.dot(point.sub(axis))/Math.max(.1,normal.dot(up));height=THREE.MathUtils.lerp(height,target,blend);
    }
    return THREE.MathUtils.clamp(height,-bore.radius*.92,bore.radius*.5);
  }
  floorWidth(bore:NetworkBore,d:number){const height=this.floorHeight(bore,d);return Math.sqrt(Math.max(0,bore.radius*bore.radius-height*height));}
  connectedEnd(bore:NetworkBore,end:number){const at=end===0?0:bore.path.length;return this.junctions.some(j=>j.child===bore&&Math.abs(j.at-at)<.001||j.parent===bore&&Math.abs(j.parentAt-at)<bore.radius*2);}
  nearest(p:THREE.Vector3){let best:{bore:NetworkBore;distance:number;at:number;point:THREE.Vector3}|undefined;for(const bore of this.bores){if(best&&bore.path.bounds.distanceToPoint(p)>best.distance)continue;const n=bore.path.nearest(p);if(!best||n.distance<best.distance)best={bore,...n};}return best;}
  portalProximity(p:THREE.Vector3){let distance=Infinity;for(const o of this.portalOpenings)distance=Math.min(distance,p.distanceTo(o.point));return 1-THREE.MathUtils.smoothstep(distance,.02,.045);}
  inside(p:THREE.Vector3){return this.bores.some(b=>b.kind!=='exhaust'&&b.path.bounds.distanceToPoint(p)<b.radius&&b.path.nearest(p).distance<b.radius*.96);}
  feature(id:string){return this.features.find(f=>f.id===id);}
  focus(id:string){const bore=this.bores.find(b=>b.id===id);return bore?bore.path.at(bore.path.length/2):undefined;}
}
