import {test,expect} from '@playwright/test';
import {build} from 'vite';
import {resolve} from 'node:path';

test('evicting terrain never blanks an already textured neighboring square',async({page})=>{
  const bundle=await build({configFile:false,publicDir:false,logLevel:'silent',build:{write:false,minify:false,lib:{entry:resolve('tests/fixtures/terrain.ts'),formats:['es']}}});
  const output=Array.isArray(bundle)?bundle[0]:bundle;
  if(!('output' in output))throw new Error('Missing terrain test bundle');
  const script=output.output.find(chunk=>chunk.type==='chunk')!;
  if(script.type!=='chunk')throw new Error('Missing terrain test script');
  await page.route('**/terrain-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Terrain GPU regression</title>'}));
  await page.goto('./terrain-test');await page.addScriptTag({type:'module',content:script.code});
  const frames=await page.evaluate(()=> (window as unknown as {terrainEvictionFrames:()=>Promise<{pixel:number[];error:number;tiles:number;indexUploads:number}[]>}).terrainEvictionFrames());
  expect(new Set(frames.map(frame=>frame.tiles))).toEqual(new Set([2,3]));
  expect(frames[0].pixel[1]).toBeGreaterThan(frames[0].pixel[0]);
  for(const frame of frames){expect(frame.error,'WebGL error after tile eviction').toBe(0);expect(frame.pixel,'retained terrain changed after neighboring eviction').toEqual(frames[0].pixel);}
  for(let i=1;i<frames.length;i++)expect(frames[i].indexUploads-frames[i-1].indexUploads,'retained terrain must not allocate another GPU index buffer').toBe(Math.max(0,frames[i].tiles-frames[i-1].tiles));
});
