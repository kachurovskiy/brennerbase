import * as THREE from 'three';

export interface ShellOpening { start:number; end:number; angle:number; halfAngle:number }

export function shell(radius:number,thickness:number,length:number,open:boolean,openings:ShellOpening[]=[],segments=32):THREE.BufferGeometry {
  if(openings.length)return perforatedShell(radius,thickness,length,open,openings,segments);
  const start=open?Math.PI*.9:0,arc=open?Math.PI*1.2:Math.PI*2;
  const points:number[]=[],indices:number[]=[];
  for(let end=0;end<2;end++)for(let wall=0;wall<2;wall++)for(let i=0;i<=segments;i++){
    const theta=start+i/segments*arc,r=radius+wall*thickness;
    points.push(Math.cos(theta)*r,Math.sin(theta)*r,(end-.5)*length);
  }
  const n=segments+1;
  const quad=(a:number,b:number,c:number,d:number)=>indices.push(a,b,c,a,c,d);
  for(let i=0;i<segments;i++){
    quad(i,i+1,2*n+i+1,2*n+i);
    quad(n+i,3*n+i,3*n+i+1,n+i+1);
    quad(i,n+i,n+i+1,i+1);
    quad(2*n+i,2*n+i+1,3*n+i+1,3*n+i);
  }
  if(open){quad(0,2*n,3*n,n);quad(segments,n+segments,3*n+segments,2*n+segments);}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

function perforatedShell(radius:number,thickness:number,length:number,open:boolean,openings:ShellOpening[],segments:number){
  const start=open?Math.PI*.9:0,end=start+(open?Math.PI*1.2:Math.PI*2);
  const angles=Array.from({length:segments+1},(_,i)=>start+(end-start)*i/segments),rows=[-length/2,length/2];
  const holes:ShellOpening[]=[];
  for(const hole of openings){
    rows.push(Math.max(-length/2,hole.start),Math.min(length/2,hole.end));
    for(let shift=-1;shift<=2;shift++){
      const angle=hole.angle+shift*Math.PI*2,low=angle-hole.halfAngle,high=angle+hole.halfAngle;
      if(high<start||low>end)continue;
      holes.push({...hole,angle});angles.push(Math.max(start,low),Math.min(end,high));
    }
  }
  const a=[...new Set(angles)].sort((x,y)=>x-y),z=[...new Set(rows)].sort((x,y)=>x-y);
  const vertices:number[]=[];
  const point=(t:number,d:number,r:number)=>[Math.cos(t)*r,Math.sin(t)*r,d];
  const quad=(p:number[],q:number[],r:number[],s:number[])=>vertices.push(...p,...q,...r,...p,...r,...s);
  const solid=(i:number,j:number)=>i>=0&&i<a.length-1&&j>=0&&j<z.length-1&&!holes.some(h=>Math.abs((a[i]+a[i+1])/2-h.angle)<h.halfAngle&&(z[j]+z[j+1])/2>h.start&&(z[j]+z[j+1])/2<h.end);
  for(let i=0;i<a.length-1;i++)for(let j=0;j<z.length-1;j++){
    if(!solid(i,j))continue;
    const p=point(a[i],z[j],radius),q=point(a[i+1],z[j],radius),r=point(a[i+1],z[j+1],radius),s=point(a[i],z[j+1],radius);
    const P=point(a[i],z[j],radius+thickness),Q=point(a[i+1],z[j],radius+thickness),R=point(a[i+1],z[j+1],radius+thickness),S=point(a[i],z[j+1],radius+thickness);
    quad(p,q,r,s);quad(P,S,R,Q);
    if(!solid(i,j-1))quad(p,P,Q,q);
    if(!solid(i,j+1))quad(s,r,R,S);
    if(!solid(i-1,j)&&(open||i>0||!solid(a.length-2,j)))quad(p,s,S,P);
    if(!solid(i+1,j)&&(open||i<a.length-2||!solid(0,j)))quad(q,Q,R,r);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
  const positions=geometry.getAttribute('position'),normals=geometry.getAttribute('normal');
  for(let i=0;i<positions.count;i++){const radial=new THREE.Vector3(positions.getX(i),positions.getY(i),0).normalize(),normal=new THREE.Vector3().fromBufferAttribute(normals,i),dot=radial.dot(normal);if(Math.abs(dot)>.75){radial.multiplyScalar(Math.sign(dot));normals.setXYZ(i,radial.x,radial.y,0);}}
  return geometry;
}

export function cylinderBetween(a:THREE.Vector3,b:THREE.Vector3,radius:number,material:THREE.Material,segments=12):THREE.Mesh {
  const delta=b.clone().sub(a);const mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,delta.length(),segments),material);
  mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());return mesh;
}

export function disposeObject(root:THREE.Object3D){
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
  root.traverse(object=>{if(object instanceof THREE.Mesh||object instanceof THREE.Line){geometries.add(object.geometry);(Array.isArray(object.material)?object.material:[object.material]).forEach(m=>materials.add(m));}if(object instanceof THREE.InstancedMesh)object.dispose();});
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
}

export function pointInPolygon(x:number,z:number,polygon:number[][]):boolean {
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}

export function seededRandom(seed:number){return()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296;};}
