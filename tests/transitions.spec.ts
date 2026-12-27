import {test,expect} from '@playwright/test';
import {build} from 'vite';
import {resolve} from 'node:path';

test('surface transitions keep shader programs stable and reuse tunnel detail',async({page})=>{
  test.setTimeout(120000);
  const bundle=await build({configFile:false,publicDir:false,logLevel:'silent',build:{write:false,minify:false,lib:{entry:resolve('tests/fixtures/transitions.ts'),formats:['es']}}});
  const output=Array.isArray(bundle)?bundle[0]:bundle;if(!('output' in output))throw new Error('Missing fixture bundle');
  const script=output.output.find(c=>c.type==='chunk')!;if(script.type!=='chunk')throw new Error('Missing fixture script');
  for(const item of output.output)if(item.type==='asset')await page.route(`**/${item.fileName}`,route=>route.fulfill({contentType:'text/javascript',body:typeof item.source==='string'?item.source:Buffer.from(item.source)}));
  await page.route('**/transition-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Surface transition regression</title>'}));
  await page.goto('./transition-test');await page.addScriptTag({type:'module',content:script.code});
  for(const progress of [.55,undefined]){
    const result=await page.evaluate(p=>(window as any).transitionProbe(p),progress);console.log(JSON.stringify(result));
    expect(result.programs.every((n:number)=>n===result.programs[0])).toBe(true);
    expect(result.counts).toEqual([3,0,3]);expect(result.reused).toBe(true);expect(result.cached).toBeLessThanOrEqual(6);if(result.expectNetwork)expect(result.networkCached).toBeGreaterThan(0);
    expect(result.maxUpdate).toBeLessThan(80);expect(result.maxFrameGap).toBeLessThan(250);
    expect(result.boundsHeight).toBeLessThan(.1);expect(result.boundsDistance).toBeLessThan(.01);
  }
});
