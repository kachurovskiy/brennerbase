import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { components } from './catalog';
import { cylinderBetween, shell, type ShellOpening } from './geometry';

export class TunnelModel {
  root=new THREE.Group();
  groups=new Map<string,THREE.Group>();
  private shellMeshes:{mesh:THREE.Mesh;radius:number;thickness:number;length:number;openings?:ShellOpening[]}[]=[];
  constructor(private options:{length?:number;connections?:boolean;shaft?:boolean;access?:boolean;openRoof?:boolean;junctionCuts?:boolean}={}){
    for(const component of components){const group=new THREE.Group();group.name=component.name;group.userData.component=component.id;this.groups.set(component.id,group);this.root.add(group);}
    this.build();
    this.batchStatic();
    const originals=new Set<THREE.Material>();
    for(const [id,group]of this.groups){
      const copies=new Map<THREE.Material,THREE.Material>();
      group.traverse(object=>{
        object.userData.component=id;
        if(object instanceof THREE.Mesh){const original=object.material as THREE.Material;originals.add(original);if(!copies.has(original))copies.set(original,original.clone());object.material=copies.get(original)!;}
      });
    }
    originals.forEach(material=>material.dispose());
  }
  private material(color:THREE.ColorRepresentation,metalness=0,roughness=.8){return new THREE.MeshStandardMaterial({color,roughness,metalness,side:THREE.DoubleSide});}
  private box(id:string,size:number[],position:number[],material:THREE.Material){
    if(id==='crosspassage'&&size[1]<.5)material.userData.tunnelFloor=true;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(...size as [number,number,number]),material);mesh.position.fromArray(position);this.groups.get(id)!.add(mesh);return mesh;
  }
  private pipe(id:string,a:number[],b:number[],r:number,material:THREE.Material){const mesh=cylinderBetween(new THREE.Vector3().fromArray(a),new THREE.Vector3().fromArray(b),r,material);this.groups.get(id)!.add(mesh);return mesh;}
  private lining(id:string,radius:number,thickness:number,length:number,position:number[],color:string,openings:ShellOpening[]=[]){
    const mesh=new THREE.Mesh(shell(radius,thickness,length,(id==='shaft'&&!this.options.junctionCuts)||(this.options.openRoof??true),openings),this.material(color));mesh.position.fromArray(position);this.groups.get(id)!.add(mesh);
    this.shellMeshes.push({mesh,radius,thickness,length,openings});return mesh;
  }
  private build(){
    const length=this.options.length??120,half=length/2;
    const concrete=this.material('#a0a9a4'),steel=this.material('#a4b9ba',.65,.3),dark=this.material('#36464e',.25,.7);
    const sleepers=this.material('#7a8580'),walk=this.material('#adb69d');
    const copper=this.material('#d5b875',.6,.3),drain=this.material('#65bec8',.3,.4),fire=this.material('#ce7953',.25,.45);
    const cable=this.material('#9b8dc2',.2,.6),door=this.material('#7dafa0',.25,.5);
    const light=new THREE.MeshStandardMaterial({color:'#fff6cd',emissive:'#ffe4a0',emissiveIntensity:2});
    const sign=new THREE.MeshStandardMaterial({color:'#60b48c',emissive:'#225340',emissiveIntensity:.3});
    for(const x of [-35,35]){
      const openings:ShellOpening[]=this.options.connections===false||this.options.junctionCuts?[]:[{start:-1.55,end:1.55,angle:x<0?-0.2:Math.PI+.2,halfAngle:.4}];
      if(x<0&&this.options.access!==false)openings.push({start:-32.2,end:-27.8,angle:Math.PI+.15,halfAngle:.55});
      this.lining('lining',4.05,.35,length,[x,0,0],'#afb4a9',openings);
      // Narrow rings articulate segment joints without repeating a full shell.
      const ringPositions=Array.from({length:Math.floor(length/3)+1},(_,i)=>-half+i*3).filter(z=>!openings.some(h=>z>=h.start&&z<=h.end));
      const rings=new THREE.InstancedMesh(shell(4.04,.035,.035,this.options.openRoof??true,[],18),this.material('#697f7b'),ringPositions.length);
      const ringTransform=new THREE.Object3D();ringPositions.forEach((z,i)=>{ringTransform.position.set(x,0,z);ringTransform.updateMatrix();rings.setMatrixAt(i,ringTransform.matrix);});
      this.groups.get('lining')!.add(rings);this.shellMeshes.push({mesh:rings,radius:4.04,thickness:.035,length:.035});
      this.box('invert',[5.3,.42,length],[x,-3.04,0],concrete);
      this.box('invert',[3.15,.18,length],[x,-2.74,0],sleepers);
      for(const railX of [-.7175,.7175]){
        this.box('rails',[.07,.15,length],[x+railX,-2.37,0],steel);
        this.box('rails',[.14,.03,length],[x+railX,-2.46,0],steel);
      }
      const count=Math.floor((length-1)/.65)+1;
      const instanced=new THREE.InstancedMesh(new THREE.BoxGeometry(2.6,.15,.25),sleepers,count);
      const transform=new THREE.Object3D();
      for(let i=0;i<count;i++){transform.position.set(x,-2.55,-half+.5+i*.65);transform.updateMatrix();instanced.setMatrixAt(i,transform.matrix);}this.groups.get('rails')!.add(instanced);
      for(const side of [-1,1])this.box('walkways',[.83,.42,length],[x+side*2.68,-2.48,0],walk);
      this.pipe('drainage',[x+1.6,-3.42,-half],[x+1.6,-3.42,half],.16,drain);
      this.pipe('drainage',[x-2.65,-2.94,-half],[x-2.65,-2.94,half],.09,drain);
      this.pipe('firewater',[x+3.26,-1.82,-half],[x+3.26,-1.82,half],.105,fire);
      this.box('cables',[.42,.16,length],[x-2.68,-2.17,0],dark);
      for(let i=0;i<4;i++)this.pipe('cables',[x-2.84+i*.1,-2.04,-half],[x-2.84+i*.1,-2.04,half],.035,cable);
      this.pipe('power',[x,1.98,-half],[x,1.98,half],.025,copper);
      this.pipe('power',[x,2.52,-half],[x,2.52,half],.018,copper);
      for(let z=-half+6;z<=half-6;z+=12){
        this.pipe('power',[x-2.7,2.5,z],[x+.6,2.5,z],.05,steel);
        this.pipe('power',[x,1.98,z],[x,2.52,z],.018,copper);
        this.box('lighting',[.18,.15,1.1],[x+3.46,.2,z],light);
        this.box('lighting',[.05,.32,.6],[x+3.63,-.65,z],sign);
      }
      for(let z=-half+12;z<=half-12;z+=24){
        this.pipe('firewater',[x+3.26,-1.82,z],[x+3.26,-1.0,z],.07,fire);
        this.pipe('firewater',[x+3.26,-1,z],[x+2.94,-1,z],.08,fire);
        this.box('firewater',[.12,.25,.25],[x+2.93,-1,z],fire);
        const coupler=new THREE.Mesh(new THREE.TorusGeometry(.117,.025,6,16),steel);coupler.position.set(x+3.26,-1.82,z);this.groups.get('firewater')!.add(coupler);
        this.box('drainage',[.5,.04,.5],[x+1.6,-2.64,z],dark);
      }
      const entranceX=x+(x<0?4:-4);
      const leaf=this.box('doors',[.16,2.3,1.8],[entranceX+(x<0?.9:-.9),-1.22,-.9],door);leaf.rotation.y=Math.PI/2;
      this.box('doors',[.2,2.5,.12],[entranceX,-1.2,-.96],steel);
      this.box('doors',[.2,2.5,.12],[entranceX,-1.2,.96],steel);
      this.box('doors',[.2,.12,2.04],[entranceX,.05,0],steel);
      this.pipe('doors',[leaf.position.x-.5,-1.2,-1.03],[leaf.position.x+.5,-1.2,-1.03],.035,steel);
    }
    const crossingLength=this.options.junctionCuts?70:62;
    const crossing=this.lining('crosspassage',1.65,.25,crossingLength,[0,-.8,0],'#b3a68e',this.options.shaft===false||this.options.junctionCuts?[]:[{start:-.9,end:.9,angle:Math.PI*1.5,halfAngle:.6}]);crossing.rotation.y=Math.PI/2;
    if(this.options.shaft===false||this.options.junctionCuts)this.box('crosspassage',[crossingLength,.15,2.8],[0,-2.35,0],concrete);
    else {const side=crossingLength/2-1;this.box('crosspassage',[side,.15,2.8],[-1-side/2,-2.35,0],concrete);this.box('crosspassage',[side,.15,2.8],[1+side/2,-2.35,0],concrete);}
    this.lining('service',3,.3,length,[0,-12,0],'#8c92a2',this.options.shaft===false||this.options.junctionCuts?[]:[{start:25.2,end:28.8,angle:-.15,halfAngle:.75},{start:-.9,end:.9,angle:Math.PI/2,halfAngle:.32}]);
    this.box('service',[4.2,.25,length],[0,-14.0,0],concrete);
    this.pipe('service',[1.85,-13.7,-half],[1.85,-13.7,half],.2,drain);
    // The sample shaft connects the representative cross-passage to the lower tube.
    const shaft=this.lining('shaft',.9,.18,10,[0,-6.7,0],'#82a4b0');shaft.rotation.x=Math.PI/2;
    for(const x of [-.34,.34])this.pipe('shaft',[x,-13.8,-.4],[x,-2.3,-.4],.035,steel);
    for(let y=-13.6;y<=-2.3;y+=.32)this.pipe('shaft',[-.34,y,-.4],[.34,y,-.4],.025,steel);
    const niche=this.lining('niche',2,.3,8,[5,-12,27],'#8d9eaa');niche.rotation.y=Math.PI/2;
    const nicheEnd=new THREE.Mesh(new THREE.CircleGeometry(2,32),niche.material);nicheEnd.rotation.y=Math.PI/2;nicheEnd.position.set(9,-12,27);this.groups.get('niche')!.add(nicheEnd);
    this.box('niche',[8,.2,3.8],[5,-13.9,27],concrete);
    for(let i=0;i<5;i++){
      this.box('niche',[.65,1.9,.55],[3+i*1.05,-12.85,28.2],dark);
      this.box('niche',[.58,1.7,.06],[3+i*1.05,-12.85,27.89],steel);
      this.box('niche',[.08,.12,.08],[3+i*1.05+.15,-12.4,27.82],sign);
    }
    const access=this.lining('access',2.4,.3,20,[-49,-.7,-30],'#b2a08a');access.rotation.y=Math.PI/2;
    this.box('access',[20,.2,4.0],[-49,-2.8,-30],concrete);
    const remove=(id:string)=>{const group=this.groups.get(id)!;group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});group.clear();this.shellMeshes=this.shellMeshes.filter(s=>s.mesh.parent);};
    if(this.options.connections===false){remove('crosspassage');remove('doors');}
    if(this.options.shaft===false){remove('shaft');remove('niche');}
    if(this.options.access===false)remove('access');
  }
  private batchStatic(){
    const shells=new Set(this.shellMeshes.map(item=>item.mesh));
    for(const group of this.groups.values()){
      const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
      for(const object of [...group.children]){
        if(!(object instanceof THREE.Mesh)||object instanceof THREE.InstancedMesh||shells.has(object))continue;
        object.updateMatrix();const geometry=object.geometry.clone().applyMatrix4(object.matrix);
        const material=object.material as THREE.Material;
        if(!batches.has(material))batches.set(material,[]);batches.get(material)!.push(geometry);
        object.geometry.dispose();group.remove(object);
      }
      for(const[material,geometries]of batches){const merged=mergeGeometries(geometries);geometries.forEach(g=>g.dispose());if(merged)group.add(new THREE.Mesh(merged,material));}
    }
  }
  setRoof(open:boolean){for(const item of this.shellMeshes){item.mesh.geometry.dispose();item.mesh.geometry=shell(item.radius,item.thickness,item.length,open,item.openings);}}
  setVisibility(hidden:Set<string>,isolate:string|null){for(const[id,group]of this.groups)group.visible=!hidden.has(id)&&(!isolate||id===isolate);}
  highlight(id:string|null){
    for(const[key,group]of this.groups)group.traverse(object=>{
      if(object instanceof THREE.Mesh){const m=object.material as THREE.MeshStandardMaterial;if(m.emissive&&key!=='lighting'){m.emissive.set(key===id?'#224951':'#000000');m.emissiveIntensity=key===id?.7:0;}}
    });
  }
  bounds(id?:string){return new THREE.Box3().setFromObject(id?this.groups.get(id)!:this.root);}
}
