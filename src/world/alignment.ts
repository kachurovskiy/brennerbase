import * as THREE from 'three';
import {FlightPath} from '../flight/path';
import type {RouteData} from '../data/types';

export const CHUNK_KM=.333;
export function lateralOffset(x:number,width:number){
  if(x<=-30.6)return-width/2+x+35;
  if(x>=30.6)return width/2+x-35;
  if(Math.abs(x)<=3.3)return x;
  return Math.sign(x)*(3.3+(Math.abs(x)-3.3)*(width/2-7.7)/27.3);
}
/** OSM plan alignment and an illustrative longitudinal profile, not survey/BIM data.
 * Base rail levels: Sill Gorge 600 m, Alpine divide 790 m, Fortezza 745 m.
 * BBT's published 790 m summit is a maximum, not the elevation of the entire tunnel.
 * Terrain-derived portal blends and interpolation are illustrative; see data/NOTICE.md.
 */
export class TunnelAlignment {
  readonly west:FlightPath;readonly east:FlightPath;readonly summit:number;
  constructor(readonly route:RouteData){
    this.west=new FlightPath(route.tubes?.[0].points||route.main);this.east=new FlightPath(route.tubes?.[1].points||route.main);
    this.summit=(route.landmarks.find(p=>p.id==='brenner')?.position??.55)*this.west.length;
  }
  railElevation(distance:number){
    const d=THREE.MathUtils.clamp(distance,0,this.west.length);
    const base=d<=this.summit?THREE.MathUtils.lerp(600,790,d/this.summit):THREE.MathUtils.lerp(790,745,(d-this.summit)/(this.west.length-this.summit));
    // Illustrative two-kilometre approaches meet the prepared portal terrain.
    const portals=this.route.portalElevationsM;
    return (base+(portals?(portals.north-600)*(1-THREE.MathUtils.smoothstep(d,0,2))+(portals.south-745)*(1-THREE.MathUtils.smoothstep(this.west.length-d,0,2)):0))/1000;
  }
  axisElevation(distance:number){return this.railElevation(distance)+.0023;}
  section(distance:number){
    const w=this.west.at(distance/this.west.length),e=this.east.at(this.east.nearest(w));
    let dx=e.x-w.x,dz=e.z-w.z,width=Math.hypot(dx,dz);
    if(width<.008){const angle=this.west.heading(distance/this.west.length);dx=Math.cos(angle)*.07;dz=-Math.sin(angle)*.07;width=.07;}
    return{center:new THREE.Vector3(w.x+dx/2,this.axisElevation(distance),w.z+dz/2),right:new THREE.Vector3(dx/width,0,dz/width),width};
  }
  point(distance:number,x=0,y=0){const s=this.section(distance);return s.center.addScaledVector(s.right,lateralOffset(x,s.width*1000)/1000).add(new THREE.Vector3(0,y/1000,0));}
  boreDistance(camera:THREE.Vector3){
    const d=this.west.nearest(camera)*this.west.length;
    return Math.min(camera.distanceTo(this.point(d,-35)),camera.distanceTo(this.point(d,35)),camera.distanceTo(this.point(d,0,-12)));
  }
}

/** Rings share the detailed model's cross-section basis and exact chunk boundaries. */
export function coarseTube(alignment:TunnelAlignment,x:number,y:number,radius:number){
  return coarseProfile(alignment,x,y,Array.from({length:33},(_,i)=>{const a=i/32*Math.PI*2;return [Math.cos(a)*radius*1000,Math.sin(a)*radius*1000];}));
}
export function coarseFloor(alignment:TunnelAlignment,x:number,y:number,width:number){return coarseProfile(alignment,x,y,[[-width,0],[width,0]]);}
function coarseProfile(alignment:TunnelAlignment,x:number,y:number,profile:number[][]){
  const length=alignment.west.length,distances=new Set([0,length]);
  // Keep the mapped bends and exact detail seams; straight distant runs need fewer rings.
  for(let d=.1;d<length;d+=.1)distances.add(d);
  for(const tube of alignment.route.tubes||[{points:alignment.route.main}])for(const point of tube.points)distances.add(alignment.west.nearest(point)*length);
  for(let d=CHUNK_KM;d<length;d+=CHUNK_KM)distances.add(d);
  const rings=[...distances].sort((a,b)=>a-b),positions:number[]=[],chainage:number[]=[],indices:number[]=[],sides=profile.length-1;
  for(const d of rings){const section=alignment.section(d);for(let i=0;i<=sides;i++){
    const offset=lateralOffset(x+profile[i][0],section.width*1000)/1000;
    positions.push(section.center.x+section.right.x*offset,section.center.y+(y+profile[i][1])/1000,section.center.z+section.right.z*offset);chainage.push(d);
  }}
  for(let r=1;r<rings.length;r++)for(let i=0;i<sides;i++){const a=(r-1)*(sides+1)+i,b=r*(sides+1)+i;indices.push(a,a+1,b,b,a+1,b+1);}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('chainage',new THREE.Float32BufferAttribute(chainage,1));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
