import {test,expect} from '@playwright/test';
import {build} from 'vite';
import {resolve} from 'node:path';

test('connected tunnel mouths render without WebGL errors',async({page},info)=>{
  test.setTimeout(180000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const bundle=await build({configFile:false,publicDir:false,logLevel:'silent',build:{write:false,minify:false,lib:{entry:resolve('tests/fixtures/junctions.ts'),formats:['es']}}});
  const output=Array.isArray(bundle)?bundle[0]:bundle;if(!('output' in output))throw new Error('Missing fixture bundle');
  const script=output.output.find(c=>c.type==='chunk')!;if(script.type!=='chunk')throw new Error('Missing fixture script');
  await page.route('**/junction-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Tunnel junctions</title>'}));
  await page.goto('./junction-test');await page.addScriptTag({type:'module',content:script.code});
  await page.evaluate(async()=>{const w=window as any;Object.assign(w,await w.setupJunctions());});
  for(const id of ['ahrental-access','ampass-access','trens-access','padaster-connection','bypass-west']){
    const result=await page.evaluate(id=>(window as any).showJunction(id),id);
    expect(result.error,id).toBe(0);expect(result.calls).toBeGreaterThan(0);
    for(const hit of result.hits)expect(hit.distance,`${id}: obstruction before the mouth`).toBeGreaterThan(.011);
    await page.locator('canvas').screenshot({path:info.outputPath(`${id}.png`)});
  }
  const portals=await page.evaluate(()=>['main-west','ahrental-access'].map(id=>({id,pose:(window as any).portalPose(id) as number[]})));
  await page.emulateMedia({reducedMotion:'reduce'});
  for(const {id,pose}of portals){
    await page.goto(`./#camera=${pose.join(',')}`);await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');
    await expect(page.locator('#stage')).toHaveAttribute('data-streaming','false',{timeout:45000});
    await page.screenshot({path:info.outputPath(`${id}-portal.png`)});
    const target=pose.slice(3),ahead=target.map((v,i)=>v+(v-pose[i]));
    await page.goto(`./#camera=${[...target,...ahead].join(',')}`);await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');
  }
  expect(errors).toEqual([]);
});
