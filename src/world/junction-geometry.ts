import * as THREE from 'three';

/** A finite convex cutting volume. Distances <= 0 are inside. Units follow the mesh. */
export interface CutVolume {planes:THREE.Plane[];bounds:THREE.Box3}

export function boreVolume(a:THREE.Vector3,b:THREE.Vector3,radius:number,sides=32):CutVolume {
  const axis=b.clone().sub(a).normalize(),right=new THREE.Vector3(axis.z,0,-axis.x);
  if(right.lengthSq()<1e-10)right.set(1,0,0);else right.normalize();
  const up=new THREE.Vector3().crossVectors(axis,right).normalize(),planes:THREE.Plane[]=[];
  // The cut follows the polygonal lining, including its finite ends; no spherical overcut.
  const apothem=radius*Math.cos(Math.PI/sides);
  for(let i=0;i<sides;i++){const angle=(i+.5)/sides*Math.PI*2,n=right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up,Math.sin(angle));planes.push(new THREE.Plane(n,-n.dot(a)-apothem));}
  planes.push(new THREE.Plane(axis.clone().negate(),axis.dot(a)),new THREE.Plane(axis,-axis.dot(b)));
  return {planes,bounds:new THREE.Box3().setFromPoints([a,b]).expandByScalar(radius)};
}

export function floorVolume(a:THREE.Vector3,b:THREE.Vector3,width:number):CutVolume {
  const axis=b.clone().sub(a).normalize(),right=new THREE.Vector3(axis.z,0,-axis.x).normalize(),up=new THREE.Vector3().crossVectors(axis,right).normalize();
  const planes=[new THREE.Plane(axis.clone().negate(),axis.dot(a)),new THREE.Plane(axis,-axis.dot(b))];
  for(const [normal,extent]of [[right,width],[up,.05]] as const)for(const sign of [-1,1]){const n=normal.clone().multiplyScalar(sign);planes.push(new THREE.Plane(n,-n.dot(a)-extent));}
  return {planes,bounds:new THREE.Box3().setFromPoints([a,b]).expandByScalar(Math.max(width,.05))};
}

/** Transform world cuts into the geometry's local coordinate system. */
export function localCuts(cuts:CutVolume[],worldMatrix:THREE.Matrix4){
  const inverse=worldMatrix.clone().invert();
  return cuts.map(c=>({planes:c.planes.map(p=>p.clone().applyMatrix4(inverse)),bounds:c.bounds.clone().applyMatrix4(inverse)}));
}

/** Subtract convex volumes from triangles, retaining interpolated normals/UVs and real apertures.
 * Each plane emits only the outside piece; the remaining inside piece proceeds to the next
 * plane. This partitions the surface without overlapping triangles or centroid-sized holes.
 */
export function cutGeometry(source:THREE.BufferGeometry,cuts:CutVolume[]):THREE.BufferGeometry {
  if(!cuts.length)return source;
  source.computeBoundingBox();cuts=cuts.filter(c=>c.bounds.intersectsBox(source.boundingBox!));if(!cuts.length)return source;
  const attributes=Object.entries(source.attributes).filter((entry):entry is [string,THREE.BufferAttribute]=>entry[1] instanceof THREE.BufferAttribute);
  const offsets:number[]=[];let stride=0;for(const [,attribute]of attributes){offsets.push(stride);stride+=attribute.itemSize;}
  const positionOffset=offsets[attributes.findIndex(([name])=>name==='position')],result:number[][]=attributes.map(()=>[]),index=source.getIndex(),count=index?.count??source.getAttribute('position').count;
  const position=new THREE.Vector3(),bounds=new THREE.Box3();
  const distance=(v:number[],plane:THREE.Plane)=>plane.distanceToPoint(position.fromArray(v,positionOffset));
  const split=(polygon:number[][],plane:THREE.Plane)=>{
    const inside:number[][]=[],outside:number[][]=[];
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],da=distance(a,plane),db=distance(b,plane);
      (da<=0?inside:outside).push(a);
      if((da<0&&db>0)||(da>0&&db<0)){const t=da/(da-db),point=a.map((v,j)=>v+(b[j]-v)*t);inside.push(point);outside.push(point);}
    }
    return {inside,outside};
  };
  for(let i=0;i<count;i+=3){
    const triangle=Array.from({length:3},(_,j)=>{const at=index?index.getX(i+j):i+j,v:number[]=[];for(const [,attribute]of attributes)for(let k=0;k<attribute.itemSize;k++)v.push(attribute.getComponent(at,k));return v;});
    bounds.makeEmpty();for(const v of triangle)bounds.expandByPoint(position.fromArray(v,positionOffset));
    let pieces=[triangle];
    for(const cut of cuts){
      if(!cut.bounds.intersectsBox(bounds))continue;
      const next:number[][][]=[];
      for(const polygon of pieces){
        // Most triangles are wholly outside one half-space: avoid allocations and splitting.
        if(cut.planes.some(p=>polygon.every(v=>distance(v,p)>=0))){next.push(polygon);continue;}
        let remainder=polygon;
        for(const plane of cut.planes){const parts=split(remainder,plane);if(parts.outside.length>=3)next.push(parts.outside);remainder=parts.inside;if(remainder.length<3)break;}
      }
      pieces=next;if(!pieces.length)break;
    }
    for(const polygon of pieces)for(let j=1;j<polygon.length-1;j++)for(const vertex of [polygon[0],polygon[j],polygon[j+1]])for(let k=0;k<attributes.length;k++)for(let n=0;n<attributes[k][1].itemSize;n++)result[k].push(vertex[offsets[k]+n]);
  }
  const geometry=new THREE.BufferGeometry();for(let i=0;i<attributes.length;i++)geometry.setAttribute(attributes[i][0],new THREE.Float32BufferAttribute(result[i],attributes[i][1].itemSize));
  geometry.normalizeNormals();source.dispose();return geometry;
}
