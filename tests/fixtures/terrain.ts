import * as THREE from 'three';
import {WorldTiles,type WorldManifest} from '../../src/world/tiles';

// Exercise the real tile lifecycle and WebGL buffer bindings, independent of network timing.
export async function terrainEvictionFrames(){
  const image=document.createElement('canvas');image.width=image.height=8;
  const context=image.getContext('2d')!;context.fillStyle='#285b36';context.fillRect(0,0,8,8);
  const blob=await new Promise<Blob>(resolve=>image.toBlob(value=>resolve(value!)));
  const manifest:WorldManifest={size:9,tileSizeM:4000,tiles:[[0,0],[0,4],[4,0]].map(([x,z],i)=>({id:String(i),name:'Test',center:{x,z},terrain:`${i}.bin`,image:`${i}.jpg`,context:`${i}.json`,uvCorners:[[0,1],[1,1],[0,0],[1,0]],buildings:0,mappedTrees:0,forestPolygons:0})),places:[],counts:{buildings:0,mappedTrees:0},overview:{image:'',uvCorners:[]}};
  const originalFetch=window.fetch;
  window.fetch=async input=>{
    const url=String(input);
    if(url.endsWith('manifest.json'))return Response.json(manifest);
    if(url.endsWith('.bin'))return new Response(new Uint16Array(81).fill(600));
    if(url.endsWith('.jpg'))return new Response(blob);
    return Response.json({id:'empty',name:'Empty',size:9,halfSize:2000,baseElevation:600,buildings:[],trees:[],forests:[],roads:[]});
  };
  const renderer=new THREE.WebGLRenderer({antialias:false});renderer.setSize(128,128);
  const scene=new THREE.Scene();scene.background=new THREE.Color('white');
  const view=new THREE.OrthographicCamera(-5,5,5,-5,.1,30);view.position.set(2,20,2);view.up.set(0,0,-1);view.lookAt(2,0,2);
  const camera=new THREE.Vector3(-7.9,1,0),target=camera.clone().add(new THREE.Vector3(0,0,-1));
  const world=new WorldTiles(()=>.6,()=>{},()=>{},()=>{},mesh=>{
    (mesh.material as THREE.Material).dispose();mesh.material=new THREE.MeshBasicMaterial({color:'#285b36',side:THREE.DoubleSide});
    // The last drawn tile must survive eviction of a different tile using the same LOD.
    mesh.renderOrder=mesh.position.z===4?0:mesh.position.x===4?1:2;
  });
  scene.add(world.root);
  const gl=renderer.getContext(),frames:{pixel:number[];error:number;tiles:number;indexUploads:number}[]=[];
  let indexUploads=0;const bufferData=gl.bufferData;
  gl.bufferData=function(...args:Parameters<typeof bufferData>){if(args[0]===gl.ELEMENT_ARRAY_BUFFER)indexUploads++;Reflect.apply(bufferData,this,args);};
  const frame=()=>{
    renderer.render(scene,view);
    const point=new THREE.Vector3(0,.6,0).project(view),pixel=new Uint8Array(4);
    gl.readPixels(Math.floor((point.x+1)*64),Math.floor((point.y+1)*64),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    frames.push({pixel:Array.from(pixel),error:gl.getError(),tiles:world.count,indexUploads});
  };
  try{
    await world.ready;
    for(let i=0;i<200&&!world.settled;i++){world.update(camera,target,1);await new Promise(resolve=>setTimeout(resolve,10));}
    if(!world.settled)throw new Error('Terrain fixture did not settle');
    frame();frame();
    for(let i=0;i<4;i++){
      camera.x=-8.6;target.x=camera.x;world.update(camera,target,1);frame();frame();
      camera.x=-7.9;target.x=camera.x;
      for(let j=0;j<200;j++){world.update(camera,target,1);if(world.settled)break;await new Promise(resolve=>setTimeout(resolve,10));}
      frame();
    }
    return frames;
  }finally{world.dispose();renderer.dispose();window.fetch=originalFetch;}
}

Object.assign(window,{terrainEvictionFrames});
