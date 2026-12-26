import {describe,it,expect} from 'vitest';
import {readFileSync,statSync} from 'node:fs';
import * as THREE from 'three';
import {terrainIndices,drapeUV,type WorldManifest} from './tiles';

describe('streamed geographic world',()=>{
  it('retains shared terrain edges and upward faces at every mesh detail level',()=>{
    const size=129;for(const step of [1,2,4]){
      const index=terrainIndices(size,step),used=new Set(index.array);
      for(let i=0;i<size;i++){expect(used.has(i)).toBe(true);expect(used.has((size-1)*size+i)).toBe(true);expect(used.has(i*size)).toBe(true);expect(used.has(i*size+size-1)).toBe(true);}
      for(let i=0;i<index.count;i+=3){const p=[0,1,2].map(j=>{const n=index.getX(i+j);return new THREE.Vector3(n%size,0,Math.floor(n/size));});expect(p[1].sub(p[0]).cross(p[2].sub(p[0])).y).toBeGreaterThan(0);}
    }
  });
  it('maps the north and south terrain edges into the correct image corners',()=>{
    const g=new THREE.PlaneGeometry(4,4,1,1);drapeUV(g,[[.1,.9],[.9,1],[0,0],[1,.1]]);const uv=g.getAttribute('uv');
    expect(uv.getY(0)).toBeCloseTo(.9);expect(uv.getX(1)).toBeCloseTo(.9);expect(uv.getY(2)).toBe(0);expect(uv.getY(3)).toBeCloseTo(.1);g.dispose();
  });
  it('ships every published cell, image and feature file with consistent coverage counts',()=>{
    const manifest=JSON.parse(readFileSync('public/data/world/manifest.json','utf8')) as WorldManifest;
    expect(manifest.tiles).toHaveLength(162);let buildings=0,trees=0;
    for(const cell of manifest.tiles){expect(statSync(`public/data/world/${cell.terrain}`).size).toBe(manifest.size**2*2);expect(statSync(`public/data/world/${cell.image}`).size).toBeGreaterThan(1000);expect(statSync(`public/data/world/${cell.context}`).size).toBeGreaterThan(100);buildings+=cell.buildings;trees+=cell.mappedTrees;}
    expect(buildings).toBe(manifest.counts.buildings);expect(buildings).toBeGreaterThan(70000);expect(trees).toBe(manifest.counts.mappedTrees);
    const left=readFileSync('public/data/world/4-8.bin'),right=readFileSync('public/data/world/5-8.bin');for(let r=0;r<manifest.size;r++)expect(left.readUInt16LE((r*manifest.size+manifest.size-1)*2)).toBe(right.readUInt16LE(r*manifest.size*2));
  });
});
