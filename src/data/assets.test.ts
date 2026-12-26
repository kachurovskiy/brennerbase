/// <reference types="node" />
import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
const json=(name:string)=>JSON.parse(readFileSync(`public/data/${name}`,'utf8'));
describe('published geographic assets',()=>{
  it('provides connected mapped tubes with traceable source IDs',()=>{
    const route=json('route.json'),geo=json('osm-main-tubes.geojson');
    expect(route.tubes).toHaveLength(2);expect(geo.features).toHaveLength(2);expect(route.license).toBe('ODbL-1.0');
    for(const tube of route.tubes){
      expect(tube.wayIds).toHaveLength(4);expect(tube.points.length).toBeGreaterThan(150);
      let length=0;
      for(let i=1;i<tube.points.length;i++){const a=tube.points[i-1],b=tube.points[i];expect(Number.isFinite(b.x)&&Number.isFinite(b.z)).toBe(true);length+=Math.hypot(a.x-b.x,a.z-b.z);}
      expect(length).toBeGreaterThan(50);expect(length).toBeLessThan(60);
    }
  });
  it('ships complete terrain tiles, closed footprints, source metadata and manifest counts',()=>{
    const manifest=json('context/manifest.json');let buildings=0,trees=0;
    expect(manifest).toHaveLength(6);
    for(const entry of manifest){
      const data=json(`context/${entry.id}.json`),buffer=readFileSync(`public/data/context/${entry.id}.bin`);
      expect(buffer.byteLength).toBe(data.size*data.size*2);expect(data.buildings).toHaveLength(entry.buildings);expect(data.trees).toHaveLength(entry.mappedTrees);
      expect(data.osmTimestamp).toBeTruthy();expect(data.license).toBe('ODbL-1.0');
      for(const b of data.buildings){expect(b.points[0]).toEqual(b.points.at(-1));expect(b.height).toBeGreaterThan(0);expect(b.heightSource).toBeTruthy();}
      buildings+=entry.buildings;trees+=entry.mappedTrees;
    }
    expect(buildings).toBe(2260);expect(trees).toBe(594);
  });
});
