import {resolve} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('.cache/browsers');
const {firefox,webkit,expect}=await import('@playwright/test');
const results=[];await mkdir('.cache/screenshots',{recursive:true});
for(const [name,engine]of [['firefox',firefox],['webkit',webkit]]){
  if(process.argv[2]&&process.argv[2]!==name)continue;
  let browser;
  try{
    browser=await engine.launch({headless:true,...(name==='firefox'?{firefoxUserPrefs:{'webgl.force-enabled':true,'gfx.webrender.software':true},env:{...process.env,MOZ_DISABLE_CONTENT_SANDBOX:'1'}}:{})});
    const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:4173/brennerbase/');await page.waitForSelector('#stage[data-ready="true"]',{timeout:20000});
    const panel=async()=>{if(await page.locator('#toggle-map').getAttribute('aria-expanded')!=='true')await page.click('#toggle-map');};
    await expect(page.locator('#stage')).toHaveAttribute('data-areas',/\d-\d/,{timeout:30000});
    await page.screenshot({path:`.cache/screenshots/${name}-world-overview.png`});
    const initial=await page.locator('#stage').getAttribute('data-camera');await page.locator('canvas').focus();await page.keyboard.down('w');await expect(page.locator('#stage')).not.toHaveAttribute('data-camera',initial);await page.keyboard.up('w');await page.keyboard.press('Escape');
    await panel();await page.selectOption('#component-select','shaft');await expect(page.locator('#stage')).toHaveAttribute('data-lod','Tunnel systems');await page.screenshot({path:`.cache/screenshots/${name}-world-shaft.png`});
    await panel();await page.click('#enter-tunnel');await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');await page.screenshot({path:`.cache/screenshots/${name}-world-interior.png`});
    await panel();await page.click('[data-place="brenner"]');await expect(page.locator('#stage')).toHaveAttribute('data-inside','false');
    await panel();await page.locator('.nearby-features summary').click();await page.fill('#feature-search','tree');await page.locator('#feature-list button').first().click();await expect(page.locator('#inspection-name')).toContainText('tree');await page.screenshot({path:`.cache/screenshots/${name}-world-tree.png`});
    await page.click('#flight-start');await page.click('#flight-play');await expect(page.locator('#stage')).toHaveAttribute('data-playing','true');await page.waitForTimeout(1000);await page.keyboard.press('Escape');await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
    await page.setViewportSize({width:390,height:844});await page.click('#reset-view');await page.screenshot({path:`.cache/screenshots/${name}-world-mobile.png`,fullPage:true});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    await expect(page.locator('#flight-settings')).toBeHidden();await page.click('#navigation-settings');await expect(page.locator('#flight-settings')).toBeVisible();await page.locator('#terrain-opacity').fill('40');await expect(page.locator('#terrain-output')).toContainText('40%');await page.click('#navigation-settings');
    await panel();await page.selectOption('#component-select','shaft');await expect(page.locator('#selection-peek')).toBeInViewport();await page.screenshot({path:`.cache/screenshots/${name}-world-mobile-shaft.png`});await page.click('#selection-peek');await expect(page.locator('#inspection-name')).toBeInViewport();await page.click('#close-map');
    await page.click('#controls-button');await expect(page.locator('#controls-dialog')).toBeVisible();await page.keyboard.press('Escape');
    results.push({browser:name,errors,mobileOverflow:overflow,canvases:await page.locator('canvas').count(),inspection:true,flight:true,mobileSettings:true,mobileInspection:true});
    if(errors.length||overflow)process.exitCode=1;
  }catch(error){results.push({browser:name,error:error.message});process.exitCode=1;}
  finally{await browser?.close();}
}
await writeFile('.cache/cross-browser.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
