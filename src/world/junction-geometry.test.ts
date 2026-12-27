import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {boreVolume,cutGeometry,localCuts} from './junction-geometry';

describe('physical junction apertures',()=>{
  it('cuts a complete opening through large triangles, preserving area, normals and UVs',()=>{
    const sides=32,geometry=cutGeometry(new THREE.PlaneGeometry(10,10),[boreVolume(new THREE.Vector3(0,0,-1),new THREE.Vector3(0,0,1),1,sides)]);
    const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.updateMatrixWorld();
    expect(new THREE.Raycaster(new THREE.Vector3(0,0,2),new THREE.Vector3(0,0,-1)).intersectObject(mesh)).toHaveLength(0);
    expect(new THREE.Raycaster(new THREE.Vector3(1.01,0,2),new THREE.Vector3(0,0,-1)).intersectObject(mesh).length).toBeGreaterThan(0);
    const p=geometry.getAttribute('position'),uv=geometry.getAttribute('uv'),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();let area=0;
    for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1);c.fromBufferAttribute(p,i+2);area+=b.sub(a).cross(c.sub(a)).length()/2;}
    expect(area).toBeCloseTo(100-sides*Math.sin(2*Math.PI/sides)/2,4);
    for(let i=0;i<p.count;i++){expect(uv.getX(i)).toBeCloseTo(p.getX(i)/10+.5,5);expect(uv.getY(i)).toBeCloseTo(p.getY(i)/10+.5,5);}
    expect(Array.from(geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true);geometry.dispose();(mesh.material as THREE.Material).dispose();
  });
  it('applies kilometre-space cuts to metre-space tunnel geometry without changing the aperture',()=>{
    const matrix=new THREE.Matrix4().makeScale(.001,.001,.001).setPosition(10,.7,-3);
    const cut=boreVolume(new THREE.Vector3(10,.7,-3.002),new THREE.Vector3(10,.7,-2.998),.001);
    const geometry=cutGeometry(new THREE.PlaneGeometry(10,10),localCuts([cut],matrix));
    const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.updateMatrixWorld();
    expect(new THREE.Raycaster(new THREE.Vector3(.5,0,2),new THREE.Vector3(0,0,-1)).intersectObject(mesh)).toHaveLength(0);
    expect(new THREE.Raycaster(new THREE.Vector3(1.1,0,2),new THREE.Vector3(0,0,-1)).intersectObject(mesh).length).toBeGreaterThan(0);geometry.dispose();(mesh.material as THREE.Material).dispose();
  });
});
