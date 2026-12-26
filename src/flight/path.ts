import type {Point} from '../data/types';
import {routeLengths} from '../data/terrain';

/** Distance-parametrized navigation over the mapped polyline, in kilometres. */
export class FlightPath {
  private distances:number[];
  readonly length:number;
  constructor(private points:Point[]){this.distances=routeLengths(points);this.length=this.distances.at(-1)!;}
  at(fraction:number):Point{
    const distance=Math.max(0,Math.min(1,fraction))*this.length;
    let low=1,high=this.points.length-1;
    while(low<high){const mid=(low+high)>>1;if(this.distances[mid]<distance)low=mid+1;else high=mid;}
    const length=this.distances[low]-this.distances[low-1],t=length?(distance-this.distances[low-1])/length:0;
    const a=this.points[low-1],b=this.points[low];return{x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
  }
  heading(fraction:number,direction=1){
    const a=this.at(fraction-.35/this.length),b=this.at(fraction+.35/this.length);
    return Math.atan2((b.x-a.x)*direction,(b.z-a.z)*direction);
  }
  nearest(point:Point){
    let best=Infinity,fraction=0;
    for(let i=1;i<this.points.length;i++){
      const a=this.points[i-1],b=this.points[i],dx=b.x-a.x,dz=b.z-a.z,length2=dx*dx+dz*dz;
      const t=length2?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.z-a.z)*dz)/length2)):0;
      const distance2=(point.x-a.x-t*dx)**2+(point.z-a.z-t*dz)**2;
      if(distance2<best){best=distance2;fraction=(this.distances[i-1]+Math.sqrt(length2)*t)/this.length;}
    }
    return fraction;
  }
  advance(fraction:number,distance:number){return Math.max(0,Math.min(1,fraction+distance/this.length));}
}
