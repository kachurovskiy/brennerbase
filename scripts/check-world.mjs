import{resolve}from'node:path';
import{mkdir,writeFile}from'node:fs/promises';
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('.cache/browsers');
const{chromium}=await import('@playwright/test');const{default:AxeBuilder}=await import('@axe-core/playwright');
await mkdir('.cache/screenshots',{recursive:true});
const browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const context=await browser.newContext({viewport:{width:1440,height:960},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
try{
  await page.goto('http://127.0.0.1:4173/brennerbase/');await page.waitForSelector('#stage[data-ready="true"]');await page.waitForFunction(()=>document.querySelector('#stage').dataset.areas.split(',').length>=3);await page.waitForTimeout(3000);
  await page.screenshot({path:'.cache/screenshots/world-overview.png'});
  const overview=await page.locator('#stage').evaluate(e=>({...e.dataset}));
  await page.click('#toggle-map');await page.click('[data-place="brenner"]');await page.waitForTimeout(2200);await page.screenshot({path:'.cache/screenshots/world-surface.png'});
  const surface=await page.locator('#stage').evaluate(e=>({...e.dataset}));
  await page.click('#approach-tunnel');await page.waitForTimeout(3500);await page.screenshot({path:'.cache/screenshots/world-tunnel.png'});
  const tunnel=await page.locator('#stage').evaluate(e=>({...e.dataset}));
  await page.click('#toggle-map');await page.selectOption('#component-select','firewater');await page.waitForTimeout(1800);await page.screenshot({path:'.cache/screenshots/world-pipes.png'});
  const pipes=await page.locator('#stage').evaluate(e=>({...e.dataset}));
  const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  await page.click('#toggle-map');await page.click('#enter-tunnel');await page.waitForTimeout(1800);await page.screenshot({path:'.cache/screenshots/world-interior.png'});
  const interior=await page.locator('#stage').evaluate(e=>({...e.dataset}));
  await page.setViewportSize({width:390,height:844});await page.click('#reset-view');await page.waitForTimeout(2200);
  await page.screenshot({path:'.cache/screenshots/world-mobile.png',fullPage:true});
  const result={errors,overview,surface,tunnel,pipes,interior,violations:audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})),mobileOverflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)};
  await writeFile('.cache/world-check.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
