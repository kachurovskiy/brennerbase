import * as THREE from 'three';
import {Atmosphere} from '../../src/world/atmosphere';
import {NetworkLayout} from '../../src/world/network-layout';
import {Underground} from '../../src/world/underground';
import {DetailStream} from '../../src/world/detail-stream';
import {NetworkModel} from '../../src/world/network-model';

export async function transitionProbe(progress?:number){
  const layout=new NetworkLayout(await (await fetch('./data/route.json')).json()),stream=new DetailStream(layout.route),underground=new Underground(layout.route,layout,stream),network=new NetworkModel(layout,false,stream);
  const at=layout.alignment.point(layout.alignment.west.length*(progress??layout.stations[1].position)),timings:number[]=[],frames:number[]=[],counts:number[]=[];let previous=performance.now();
  const expectNetwork=(layout.nearest(at.clone().add(new THREE.Vector3(0,.3,0)))?.distance??Infinity)<.65;
  const update=(height:number)=>{const camera=at.clone().add(new THREE.Vector3(0,height,0)),start=performance.now();underground.update(camera,at);network.update(camera,height<.01);timings.push(performance.now()-start);};
  update(1.2);update(.3);
  const until=performance.now()+30000;
  while((underground.count<3||(expectNetwork&&network.detailCount<1))&&performance.now()<until){await new Promise(requestAnimationFrame);const now=performance.now();frames.push(now-previous);previous=now;update(.3);}
  const roots=[...underground.root.children];counts.push(underground.count);
  const bounds=new THREE.Box3().setFromObject(underground.root),boundsHeight=bounds.getSize(new THREE.Vector3()).y,boundsDistance=bounds.distanceToPoint(at);
  update(1.2);counts.push(underground.count);update(.3);counts.push(underground.count);
  const reused=roots.every(root=>underground.root.children.includes(root)),cached=underground.cachedCount,networkCached=network.cachedCount;
  underground.dispose();network.dispose();stream.dispose();
  const renderer=new THREE.WebGLRenderer(),scene=new THREE.Scene(),atmosphere=new Atmosphere(),camera=new THREE.PerspectiveCamera(60,1,.0001,10);
  renderer.setSize(64,64);scene.add(atmosphere.root,new THREE.Mesh(new THREE.BoxGeometry(.01,.01,.01),new THREE.MeshStandardMaterial()));camera.position.set(0,0,.03);
  let compilations=0;scene.traverse(o=>{if(o instanceof THREE.Mesh)(o.material as THREE.Material).onBeforeCompile=()=>{compilations++;};});
  const programs:number[]=[];for(const inside of [false,true,false,true]){atmosphere.update(camera,0,inside);renderer.render(scene,camera);programs.push(compilations);}
  renderer.dispose();return {maxUpdate:Math.max(...timings),maxFrameGap:Math.max(...frames),programs,counts,reused,cached,networkCached,expectNetwork,boundsHeight,boundsDistance};
}
Object.assign(window,{transitionProbe});
