import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInPolygon, seededRandom } from './geometry';
import type { PickInfo, SurfaceData } from './types';

export class SurfaceModel {
  root = new THREE.Group();
  groups = new Map<string, THREE.Group>();
  private buildingFaces: { end: number; index: number }[] = [];
  private treeRecords: { x:number; z:number; height:number; mapped:boolean; id:number }[] = [];
  private selection = new THREE.Group();
  private buildingsMesh?: THREE.Mesh;
  private facade?:THREE.InstancedMesh;private facadeOwners:number[]=[];
  private facadeAt={x:Infinity,z:Infinity};private buildingCenters:{x:number;z:number}[]=[];
  constructor(public data: SurfaceData, private heights: Uint16Array,private options:{elevation?:(x:number,z:number)=>number;terrain?:boolean;detailAt?:{x:number;z:number}}={}) {
    for (const id of ['terrain','buildings','trees','roads']) {
      const group = new THREE.Group(); group.userData.component = id;
      this.groups.set(id, group); this.root.add(group);
    }
    if(options.terrain!==false)this.buildTerrain(); this.buildBuildings(); this.buildRoads(); this.buildTrees();
    this.root.add(this.selection);
  }
  elevation(x:number,z:number):number {
    if(this.options.elevation)return this.options.elevation(x,z);
    const {size,halfSize,baseElevation}=this.data;
    const col=THREE.MathUtils.clamp((x+halfSize)/(halfSize*2)*(size-1),0,size-1);
    const row=THREE.MathUtils.clamp((z+halfSize)/(halfSize*2)*(size-1),0,size-1);
    const c=Math.min(size-2,Math.floor(col)),r=Math.min(size-2,Math.floor(row)),a=col-c,b=row-r;
    const nw=this.heights[r*size+c],ne=this.heights[r*size+c+1],sw=this.heights[(r+1)*size+c],se=this.heights[(r+1)*size+c+1];
    // Match PlaneGeometry's SW-to-NE diagonal so draped features follow the visible triangles.
    return (a+b<=1?nw+a*(ne-nw)+b*(sw-nw):se+(1-a)*(sw-se)+(1-b)*(ne-se))-baseElevation;
  }
  private buildTerrain() {
    const {size,halfSize}=this.data;
    const geometry=new THREE.PlaneGeometry(halfSize*2,halfSize*2,size-1,size-1);geometry.rotateX(-Math.PI/2);
    const positions=geometry.getAttribute('position');const colors:number[]=[];
    for(let i=0;i<positions.count;i++){
      const x=positions.getX(i),z=positions.getZ(i),h=this.elevation(x,z);positions.setY(i,h);
      const absolute=h+this.data.baseElevation;
      const color=new THREE.Color('#45644b').lerp(new THREE.Color('#9fa58d'),THREE.MathUtils.clamp((absolute-1400)/1800,0,.8));
      const woodland=this.data.forests.some(f=>pointInPolygon(x,z,f.points));if(woodland)color.multiplyScalar(.77);
      colors.push(color.r,color.g,color.b);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
    const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}));
    mesh.userData.component='terrain';this.groups.get('terrain')!.add(mesh);
  }
  private buildBuildings() {
    const geometries:THREE.BufferGeometry[]=[];let faces=0;
    this.data.buildings.forEach((building,index)=>{
      const points=building.points.slice(0,-1);if(points.length<3)return;
      const ground=points.map(p=>this.elevation(p[0],p[1]));
      const roof=Math.max(...ground)+building.height,foundation=Math.min(...ground)-3;
      const vertices:number[]=[],colors:number[]=[];
      const wallColor=new THREE.Color(index%4===0?'#d8c9a9':index%4===1?'#c5c6b7':'#dad7c7');
      const roofColor=new THREE.Color(index%3===0?'#806254':'#52636b');
      const centroid=points.reduce((s,p)=>[s[0]+p[0]/points.length,s[1]+p[1]/points.length],[0,0]);
      this.buildingCenters[index]={x:centroid[0],z:centroid[1]};
      const triangle=(a:number[],b:number[],c:number[],color:THREE.Color)=>{
        vertices.push(...a,...b,...c);for(let n=0;n<3;n++)colors.push(color.r,color.g,color.b);
      };
      for(let i=0;i<points.length;i++){
        const j=(i+1)%points.length,a=points[i],b=points[j];
        if(building.type==='roof'){
          const corners=[[-.16,-.16],[.16,-.16],[.16,.16],[-.16,.16]];
          for(let k=0;k<4;k++){const c=corners[k],d=corners[(k+1)%4],p=[a[0]+c[0],ground[i],a[1]+c[1]],q=[a[0]+d[0],ground[i],a[1]+d[1]],r=[q[0],roof,q[2]],s=[p[0],roof,p[2]];triangle(p,q,r,wallColor);triangle(p,r,s,wallColor);}
        }else{
          triangle([a[0],foundation,a[1]],[b[0],foundation,b[1]],[b[0],roof,b[1]],wallColor);
          triangle([a[0],foundation,a[1]],[b[0],roof,b[1]],[a[0],roof,a[1]],wallColor);
        }
      }
      const shape=points.map(p=>new THREE.Vector2(p[0],p[1]));
      const triangles=THREE.ShapeUtils.triangulateShape(shape,[]);
      for(const [a,b,c]of triangles)triangle([points[a][0],roof,points[a][1]],[points[c][0],roof,points[c][1]],[points[b][0],roof,points[b][1]],roofColor);
      if(building.type!=='roof'&&building.roofShape!=='flat'&&!['industrial','commercial','retail','warehouse'].includes(building.type)&&points.length<=8&&building.height<22){
        let edge=0;for(let i=1;i<points.length;i++)if(points[i]&&Math.hypot(points[(i+1)%points.length][0]-points[i][0],points[(i+1)%points.length][1]-points[i][1])>Math.hypot(points[(edge+1)%points.length][0]-points[edge][0],points[(edge+1)%points.length][1]-points[edge][1]))edge=i;
        const a=points[edge],b=points[(edge+1)%points.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        if(len>0){
          const ux=(b[0]-a[0])/len,uz=(b[1]-a[1])/len,vx=-uz,vz=ux;
          const us=points.map(p=>p[0]*ux+p[1]*uz),vs=points.map(p=>p[0]*vx+p[1]*vz);
          const u0=Math.min(...us),u1=Math.max(...us),v0=Math.min(...vs),v1=Math.max(...vs);
          const area=Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0))/2;
          if(area/((u1-u0)*(v1-v0))>.9&&area<900){
            const vertex=(u:number,v:number,h=roof)=>[u*ux+v*vx,h,u*uz+v*vz];
            const p=vertex(u0,v0),q=vertex(u1,v0),r=vertex(u1,v1),s=vertex(u0,v1);
            const rise=Math.min(3.2,(v1-v0)*.3),t=vertex(u0,(v0+v1)/2,roof+rise),w=vertex(u1,(v0+v1)/2,roof+rise);
            triangle(p,q,w,roofColor);triangle(p,w,t,roofColor);triangle(s,t,w,roofColor);triangle(s,w,r,roofColor);
            triangle(p,t,s,wallColor);triangle(q,r,w,wallColor);
          }
        }
      }
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
      faces+=vertices.length/9;this.buildingFaces.push({end:faces,index});geometries.push(geometry);
    });
    if(!geometries.length)return;
    const merged=mergeGeometries(geometries)!;geometries.forEach(g=>g.dispose());
    this.buildingsMesh=new THREE.Mesh(merged,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.88,side:THREE.DoubleSide}));
    this.buildingsMesh.userData.component='buildings';this.groups.get('buildings')!.add(this.buildingsMesh);
    this.updateDetail(this.options.detailAt?.x||0,this.options.detailAt?.z||0);
  }
  /** Refresh nearby facade instances as the bird moves within an already loaded cell. */
  updateDetail(x:number,z:number){
    if(Math.hypot(x-this.facadeAt.x,z-this.facadeAt.z)<200)return;
    this.facadeAt={x,z};const matrices:THREE.Matrix4[]=[],owners:number[]=[],object=new THREE.Object3D();
    this.data.buildings.forEach((building,index)=>{
      const center=this.buildingCenters[index];if(!center||Math.hypot(center.x-x,center.z-z)>650||building.type==='roof'||building.height>=25)return;
      const points=building.points.slice(0,-1),ground=points.map(p=>this.elevation(p[0],p[1])),roof=Math.max(...ground)+building.height;
      for(let i=0;i<points.length;i++){
        const j=(i+1)%points.length,a=points[i],b=points[j],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<=4||length>=70)continue;
        const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;let nx=dz*.055,nz=-dx*.055;
        if(nx*((a[0]+b[0])/2-center.x)+nz*((a[1]+b[1])/2-center.z)<0){nx=-nx;nz=-nz;}
        const count=Math.min(12,Math.floor(length/3));
        for(let floor=0;floor<Math.min(5,Math.floor(building.height/3));floor++)for(let w=0;w<count;w++){
          const t=(w+1)/(count+1),y=roof-building.height+1.6+floor*3;if(y+1>roof-.3)continue;
          object.position.set(a[0]+(b[0]-a[0])*t+nx,y+.5,a[1]+(b[1]-a[1])*t+nz);object.rotation.y=Math.atan2(nx,nz);object.scale.set(.96,1,1);object.updateMatrix();matrices.push(object.matrix.clone());owners.push(index);
        }
      }
    });
    if(this.facade){this.groups.get('buildings')!.remove(this.facade);this.facade.geometry.dispose();(this.facade.material as THREE.Material).dispose();this.facade=undefined;}
    this.facadeOwners=owners;if(!matrices.length)return;
    this.facade=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({color:'#3c5962',roughness:.36,metalness:.15,side:THREE.DoubleSide}),matrices.length);
    matrices.forEach((m,i)=>this.facade!.setMatrixAt(i,m));this.facade.userData.component='facades';this.facade.userData.area=this.buildingsMesh?.userData.area;this.facade.instanceMatrix.needsUpdate=true;this.facade.computeBoundingSphere();this.groups.get('buildings')!.add(this.facade);
  }
  private buildRoads() {
    const roadVertices:number[]=[],railVertices:number[]=[],waterVertices:number[]=[];
    for(const road of this.data.roads){
      if(['path','footway','steps','track','service','cycleway'].includes(road.kind))continue;
      const width=road.kind==='water'?6:road.kind==='rail'?3:road.kind==='motorway'?14:['primary','secondary','trunk'].includes(road.kind)?7:4;
      const vertices=road.kind==='rail'?railVertices:road.kind==='water'?waterVertices:roadVertices;
      for(let i=1;i<road.points.length;i++){
        const a=road.points[i-1],b=road.points[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!length)continue;
        const nx=-(b[1]-a[1])/length*width/2,nz=(b[0]-a[0])/length*width/2;
        const steps=Math.max(1,Math.ceil(length/12)),widthSteps=Math.max(1,Math.ceil(width/6));
        for(let s=0;s<steps;s++)for(let w=0;w<widthSteps;w++){
          const point=(t:number,side:number)=>{const x=a[0]+(b[0]-a[0])*t+nx*side,z=a[1]+(b[1]-a[1])*t+nz*side;return[x,this.elevation(x,z)+.6,z];};
          const left=w/widthSteps*2-1,right=(w+1)/widthSteps*2-1;
          const p=point(s/steps,left),q=point(s/steps,right),r=point((s+1)/steps,left),t=point((s+1)/steps,right);
          vertices.push(...p,...q,...r,...q,...t,...r);
        }
      }
    }
    for(const[vertices,color]of [[roadVertices,'#52514b'],[railVertices,'#454940'],[waterVertices,'#426d6d']] as const){
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide}));mesh.userData.component='roads';this.groups.get('roads')!.add(mesh);
    }
  }
  private buildTrees() {
    const random=seededRandom(this.data.id.split('').reduce((n,c)=>n+c.charCodeAt(0),0));
    const edge=this.data.halfSize-15;
    this.treeRecords=this.data.trees.filter(t=>Math.abs(t.point[0])<edge&&Math.abs(t.point[1])<edge).slice(0,4000).map(t=>({x:t.point[0],z:t.point[1],height:THREE.MathUtils.clamp(t.height||8+random()*5,3,28),mapped:true,id:t.id}));
    const occupied=new Set<string>();
    for(const road of this.data.roads)for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i],steps=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/8);
      for(let s=0;s<=steps;s++){const x=a[0]+(b[0]-a[0])*s/(steps||1),z=a[1]+(b[1]-a[1])*s/(steps||1);occupied.add(`${Math.round(x/8)},${Math.round(z/8)}`);}
    }
    for(const forest of this.data.forests){
      if(this.treeRecords.length>=2200)break;
      const xs=forest.points.map(p=>p[0]),zs=forest.points.map(p=>p[1]);
      const minX=Math.max(-edge,Math.min(...xs)),maxX=Math.min(edge,Math.max(...xs)),minZ=Math.max(-edge,Math.min(...zs)),maxZ=Math.min(edge,Math.max(...zs));
      if(maxX<=minX||maxZ<=minZ)continue;
      const attempts=Math.min(700,Math.ceil((maxX-minX)*(maxZ-minZ)/400));
      for(let i=0;i<attempts&&this.treeRecords.length<2200;i++){
        const x=minX+random()*(maxX-minX),z=minZ+random()*(maxZ-minZ);
        if(!pointInPolygon(x,z,forest.points)||occupied.has(`${Math.round(x/8)},${Math.round(z/8)}`))continue;
        if(this.data.buildings.some(b=>pointInPolygon(x,z,b.points)))continue;
        this.treeRecords.push({x,z,height:8+random()*8,mapped:false,id:i});
      }
    }
    const count=this.treeRecords.length;if(!count)return;
    const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.18,.28,1,6),new THREE.MeshStandardMaterial({color:'#695f4a',roughness:1}),count);
    const crownParts=Array.from({length:6},(_,i)=>{const g=new THREE.ConeGeometry(2.6-i*.35,2.7-i*.2,9,1),p=g.getAttribute('position');for(let j=0;j<p.count;j++){const v=new THREE.Vector3().fromBufferAttribute(p,j);if(v.y<0){const variation=.78+Math.sin(j*17.31+i*5.7)*.22;v.x*=variation;v.z*=variation;v.y+=Math.sin(j*8.2+i)*.3;p.setXYZ(j,v.x,v.y,v.z);}}g.translate(0,3.1+i*1.03,0);g.computeVertexNormals();return g;});
    const crownGeometry=mergeGeometries(crownParts)!;crownParts.forEach(g=>g.dispose());
    const crowns=new THREE.InstancedMesh(crownGeometry,new THREE.MeshStandardMaterial({color:'#a7bb91',roughness:1}),count);
    const object=new THREE.Object3D();
    this.treeRecords.forEach((tree,i)=>{
      const y=this.elevation(tree.x,tree.z);object.position.set(tree.x,y+tree.height*.18,tree.z);object.scale.set(tree.height/10,tree.height*.36,tree.height/10);object.rotation.y=0;object.updateMatrix();trunk.setMatrixAt(i,object.matrix);
      object.position.y=y;object.scale.setScalar(tree.height/10);object.rotation.y=random()*Math.PI;object.updateMatrix();crowns.setMatrixAt(i,object.matrix);
      crowns.setColorAt(i,new THREE.Color().setHSL(.23+random()*.12,.16+random()*.2,.2+random()*.15));
    });
    for(const mesh of [trunk,crowns]){mesh.userData.component='trees';mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();this.groups.get('trees')!.add(mesh);}
  }
  pick(hit:THREE.Intersection):PickInfo|null {
    const component=hit.object.userData.component;
    if(component==='facades'&&hit.instanceId!==undefined)return this.selectBuilding(this.facadeOwners[hit.instanceId]);
    if(component==='buildings'&&hit.faceIndex!==undefined&&hit.faceIndex!==null){
      const record=this.buildingFaces.find(f=>hit.faceIndex!<f.end);if(!record)return null;return this.selectBuilding(record.index);
    }
    if(component==='trees'&&hit.instanceId!==undefined){
      return this.selectTree(hit.instanceId);
    }
    return null;
  }
  selectTree(index:number):PickInfo {
    this.clearSelection();
    const tree=this.treeRecords[index],radius=tree.height*.3;
    const points=Array.from({length:48},(_,i)=>{const a=i/48*Math.PI*2,x=tree.x+Math.cos(a)*radius,z=tree.z+Math.sin(a)*radius;return new THREE.Vector3(x,this.elevation(x,z)+.2,z);});
    const ring=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:'#f5d19c',transparent:true,depthTest:false,depthWrite:false}));ring.renderOrder=10;this.selection.add(ring);
    return{id:`tree-${index}`,name:tree.mapped?'Mapped tree':'Illustrative woodland tree',description:`A procedural tree model, approximately ${Math.round(tree.height)} m tall.`,evidence:tree.mapped?'Location mapped in OSM; species, crown shape and untagged heights are illustrative.':'Procedurally distributed inside a mapped woodland polygon. This is not a surveyed individual tree.',source:tree.mapped?`https://www.openstreetmap.org/node/${tree.id}`:undefined};
  }
  treeCenter(index:number){const t=this.treeRecords[index];return new THREE.Vector3(t.x,this.elevation(t.x,t.z)+t.height*.5,t.z);}
  setVisibility(hidden:Set<string>){for(const[id,group]of this.groups)group.visible=!hidden.has(id);this.selection.visible=!hidden.has('buildings');}
  selectBuilding(index:number):PickInfo {
    const building=this.data.buildings[index];
    this.clearSelection();
    const height=Math.max(...building.points.map(p=>this.elevation(p[0],p[1])))+building.height;
    const positions=building.points.map(p=>new THREE.Vector3(p[0],height+.3,p[1]));
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(positions),new THREE.LineBasicMaterial({color:'#f5d19c',transparent:true,depthTest:false,depthWrite:false}));line.renderOrder=10;this.selection.add(line);
    return{id:`building-${index}`,name:building.name||`Building · ${building.id}`,description:`Mapped ${building.type==='yes'?'building':building.type} footprint. Display height: ${Math.round(building.height)} m.`,evidence:`Height: ${building.heightSource}. Roof and facade are simplified illustrative volumes, not a photogrammetric model.`,source:`https://www.openstreetmap.org/way/${building.id}`};
  }
  clearSelection(){this.selection.children.forEach(child=>{if(child instanceof THREE.Line){child.geometry.dispose();(child.material as THREE.Material).dispose();}});this.selection.clear();}
  buildingCenter(index:number){const b=this.data.buildings[index],x=b.points.reduce((n,p)=>n+p[0],0)/b.points.length,z=b.points.reduce((n,p)=>n+p[1],0)/b.points.length;return new THREE.Vector3(x,this.elevation(x,z)+b.height*.5,z);}
  get treeCount(){return this.treeRecords.length;}
}
