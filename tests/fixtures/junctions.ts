import * as THREE from 'three';
import {NetworkLayout} from '../../src/world/network-layout';
import {NetworkModel} from '../../src/world/network-model';
import {Underground} from '../../src/world/underground';

async function setupJunctions(){
  const layout=new NetworkLayout(await (await fetch('./data/route.json')).json());
  const network=new NetworkModel(layout),underground=new Underground(layout.route,layout);
  const renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(960,640);document.body.style.margin='0';document.body.append(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#16262c');
  scene.add(network.root,underground.root,new THREE.HemisphereLight('#e4f1ef','#7c8175',2.2));
  const light=new THREE.DirectionalLight('#fff1d2',2);light.position.set(-1,3,2);scene.add(light);
  const camera=new THREE.PerspectiveCamera(72,1.5,.00005,2),lamp=new THREE.PointLight('#eef2df',.0001, .06,2);scene.add(lamp);
  const showJunction=(id:string,end=-1)=>{
    const bore=layout.bores.find(b=>b.id===id)||layout.bores.find(b=>b.feature===id&&b.kind==='escape')!;
    const at=end===0?0:bore.path.length,d=at+(end===0?.012:-.012);
    camera.position.copy(bore.path.offset(d,0,layout.floorHeight(bore,d)+.00165));
    const target=bore.path.offset(at,0,layout.floorHeight(bore,at)+.00165);camera.lookAt(target);
    lamp.position.copy(camera.position);network.update(camera.position,true);underground.update(camera.position,target);
    renderer.render(scene,camera);
    const ray=new THREE.Raycaster(camera.position,target.clone().sub(camera.position).normalize(),0,.04);scene.updateMatrixWorld(true);
    const hits=ray.intersectObjects([network.root,underground.root],true).slice(0,6).map(h=>({distance:h.distance,feature:h.object.userData.network,component:h.object.userData.component,parent:h.object.parent?.name}));
    return {error:renderer.getContext().getError(),calls:renderer.info.render.calls,pose:[...camera.position.toArray(),...target.toArray()],hits};
  };
  const portalPose=(id:string)=>{
    const bore=[...layout.bores,...layout.mainBores].find(b=>b.id===id)!,height=layout.floorHeight(bore,0)+.00165;
    const position=bore.path.offset(0,0,height).addScaledVector(bore.path.basis(0).forward,-.014),target=bore.path.offset(.012,0,height);
    return [...position.toArray(),...target.toArray()];
  };
  return {showJunction,portalPose};
}
Object.assign(window,{setupJunctions});
