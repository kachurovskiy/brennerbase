import {describe,it,expect,vi} from 'vitest';
import * as THREE from 'three';
import {shell,pointInPolygon,disposeObject} from './geometry';
import {TunnelModel} from './tunnel-model';
import {SurfaceModel} from './surface-model';
import {woodlandTrees} from './woodland';
import type {SurfaceData} from './types';
import {readState,stateHash} from '../state';

describe('physical inspection model',()=>{
  it('creates a real opening through a closed lining, preserving the adjacent wall',()=>{
    const mesh=new THREE.Mesh(shell(4,.3,20,false,[{start:-1,end:1,angle:0,halfAngle:.35}]),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    mesh.updateMatrixWorld();
    const opening=new THREE.Raycaster(new THREE.Vector3(8,0,0),new THREE.Vector3(-1,0,0),0,5);
    const adjacent=new THREE.Raycaster(new THREE.Vector3(8,0,3),new THREE.Vector3(-1,0,0),0,5);
    expect(opening.intersectObject(mesh)).toHaveLength(0);expect(adjacent.intersectObject(mesh).length).toBeGreaterThan(0);
    expect(Array.from(mesh.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);disposeObject(mesh);
  });
  it('keeps every selectable system physical and independent when isolating and restoring',()=>{
    const model=new TunnelModel();expect(model.groups.size).toBe(15);
    for(const [id,group]of model.groups){expect(new THREE.Box3().setFromObject(group).isEmpty(),id).toBe(false);}
    model.setVisibility(new Set(),'shaft');expect([...model.groups.values()].filter(g=>g.visible)).toHaveLength(1);
    model.setRoof(false);model.setRoof(true);model.setVisibility(new Set(['rails']),null);
    expect(model.groups.get('lining')!.visible).toBe(true);expect(model.groups.get('rails')!.visible).toBe(false);disposeObject(model.root);
  });
  it('keeps procedural woodland placement within concave polygons',()=>{
    const polygon=[[0,0],[4,0],[4,1],[1,1],[1,4],[0,4]];
    expect(pointInPolygon(.5,3,polygon)).toBe(true);expect(pointInPolygon(3,3,polygon)).toBe(false);
  });
  it('fills large woodlands throughout a cell while preserving roads and building clearings',()=>{
    const polygon=[[-2000,-2000],[2000,-2000],[2000,0],[0,0],[0,2000],[-2000,2000],[-2000,-2000]];
    const data:SurfaceData={id:'dense-forest',name:'test',size:2,halfSize:2000,baseElevation:0,buildings:[{id:1,name:null,type:'house',height:8,heightSource:'estimate',points:[[-510,-510],[-390,-510],[-390,-390],[-510,-390],[-510,-510]]}],trees:[],forests:[{id:2,points:polygon}],roads:[{id:3,kind:'primary',points:[[-1800,-1000],[1800,-1000]]}],osmTimestamp:'',accuracy:''};
    const trees=woodlandTrees(data);expect(trees.length).toBeGreaterThan(50000);expect(trees.length).toBeLessThan(82000);
    for(const tree of trees){expect(pointInPolygon(tree.x,tree.z,polygon)).toBe(true);expect(pointInPolygon(tree.x,tree.z,data.buildings[0].points)).toBe(false);}
    expect(trees.filter(t=>t.x>1000&&t.z< -1000).length).toBeGreaterThan(4000);
    expect(trees.some(t=>t.x> -1700&&t.x<1700&&Math.abs(t.z+1000)<3)).toBe(false);
    expect(woodlandTrees(data)).toEqual(trees);
  });
  it('drapes surface features on the actual terrain triangles',()=>{
    const model=new SurfaceModel({id:'test',name:'test',size:2,halfSize:1,baseElevation:0,buildings:[],trees:[],forests:[],roads:[],osmTimestamp:'',accuracy:''},new Uint16Array([0,0,0,100]));
    expect(model.elevation(0,0)).toBe(0);expect(model.elevation(.5,.5)).toBe(50);expect(model.elevation(10,10)).toBe(100);disposeObject(model.root);
  });
  it('preserves multipolygon forest clearings and building courtyards',()=>{
    const outer=[[-100,-100],[100,-100],[100,100],[-100,100],[-100,-100]],hole=[[-40,-40],[-40,40],[40,40],[40,-40],[-40,-40]];
    const data:SurfaceData={id:'courtyard',name:'test',size:2,halfSize:100,baseElevation:0,buildings:[],trees:[],forests:[{id:2,points:outer,holes:[hole]}],roads:[],osmTimestamp:'',accuracy:''};
    const trees=woodlandTrees(data);expect(trees.length).toBeGreaterThan(100);expect(trees.every(t=>!pointInPolygon(t.x,t.z,hole))).toBe(true);
    data.forests=[];data.buildings=[{id:1,osmType:'relation',name:'Courtyard',type:'yes',height:8,heightSource:'estimate',points:outer,holes:[hole]}];
    const model=new SurfaceModel(data,new Uint16Array(4),{terrain:false}),mesh=model.groups.get('buildings')!.children[0];mesh.updateMatrixWorld();
    expect(new THREE.Raycaster(new THREE.Vector3(0,20,0),new THREE.Vector3(0,-1,0)).intersectObject(mesh)).toHaveLength(0);
    expect(new THREE.Raycaster(new THREE.Vector3(60,20,0),new THREE.Vector3(0,-1,0)).intersectObject(mesh).length).toBeGreaterThan(0);
    expect(model.selectBuilding(0).source).toContain('/relation/1');model.dispose();
  });
  it('validates detail selections and round-trips surface object links',()=>{
    const state=readState('#detail=surface&component=building-42',['brenner']);
    expect(readState(stateHash(state),['brenner'])).toEqual(state);
    expect(readState('#detail=bad&component=building-NaN',['brenner']).component).toBe('');
    expect(readState('#detail=tunnel&component=drainage',['brenner']).component).toBe('drainage');
  });
  it('resolves facade detail and building selection after flying within an existing cell',()=>{
    const buildings=[0,1800].map((x,i)=>({id:i+1,name:`House ${i+1}`,type:'house',height:8,heightSource:'illustrative',points:[[x,0],[x+10,0],[x+10,10],[x,10],[x,0]]}));
    const model=new SurfaceModel({id:'test',name:'test',size:2,halfSize:2000,baseElevation:0,buildings,trees:[],forests:[],roads:[],osmTimestamp:'',accuracy:''},new Uint16Array(4),{terrain:false,detailAt:{x:0,z:0}});
    const facade=()=>model.groups.get('buildings')!.children.find(o=>o.userData.component==='facades')!;
    const first=facade();expect(model.pick({object:first,instanceId:0} as THREE.Intersection)?.name).toBe('House 1');
    model.updateDetail(1800,0);expect(first.parent).toBeNull();expect(model.pick({object:facade(),instanceId:0} as THREE.Intersection)?.name).toBe('House 2');disposeObject(model.root);
  });
  it('releases every instance buffer while disposing shared geometry and material only once',()=>{
    const root=new THREE.Group(),geometry=new THREE.PlaneGeometry(),material=new THREE.MeshBasicMaterial();
    const a=new THREE.InstancedMesh(geometry,material,2),b=new THREE.InstancedMesh(geometry,material,3);root.add(a,b);
    const releaseA=vi.fn(),releaseB=vi.fn(),releaseGeometry=vi.fn(),releaseMaterial=vi.fn();
    a.addEventListener('dispose',releaseA);b.addEventListener('dispose',releaseB);geometry.addEventListener('dispose',releaseGeometry);material.addEventListener('dispose',releaseMaterial);
    disposeObject(root);
    for(const release of [releaseA,releaseB,releaseGeometry,releaseMaterial])expect(release).toHaveBeenCalledTimes(1);
  });
  it('uses distant scenery at altitude and restores close trees, roads and facades on descent',()=>{
    const data:SurfaceData={id:'test',name:'test',size:2,halfSize:2000,baseElevation:0,
      buildings:[{id:1,name:'House',type:'house',height:8,heightSource:'illustrative',points:[[20,0],[30,0],[30,10],[20,10],[20,0]]}],
      trees:[{id:2,point:[0,0],height:12},{id:3,point:[10,0],height:10}],forests:[],roads:[{id:4,kind:'primary',points:[[-100,50],[100,50]]}],osmTimestamp:'',accuracy:''};
    const model=new SurfaceModel(data,new Uint16Array(4),{terrain:false,detailAt:{x:0,z:0,height:3000}});
    const trees=model.groups.get('trees')!.children as THREE.InstancedMesh[],close=trees.filter(t=>t.userData.closeTrees),distant=trees.find(t=>t.userData.distantTrees)!;
    const facade=()=>model.groups.get('buildings')!.children.find(o=>o.userData.component==='facades');
    expect(close.every(t=>t.count===0)).toBe(true);expect(distant.count).toBe(1);expect(facade()).toBeUndefined();expect(model.groups.get('roads')!.children).toHaveLength(0);
    model.updateDetail(0,0,20);expect(close.every(t=>t.count===2)).toBe(true);expect(distant.count).toBe(2);expect(facade()).toBeDefined();expect(model.groups.get('roads')!.visible).toBe(true);
    const released=vi.fn();facade()!.addEventListener('dispose',released);
    model.updateDetail(0,0,3000);expect(released).toHaveBeenCalledTimes(1);expect(close.every(t=>t.count===0)).toBe(true);expect(facade()).toBeUndefined();expect(model.groups.get('roads')!.visible).toBe(false);
    const matrix=new THREE.Matrix4();distant.getMatrixAt(0,matrix);expect(new THREE.Vector3().setFromMatrixScale(matrix).length()).toBeGreaterThan(0);
    expect(model.treeCount).toBe(2);model.dispose();
  });
});
