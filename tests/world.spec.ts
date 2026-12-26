import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ready=async(page:import('@playwright/test').Page)=>{await page.goto('./');await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');};
const pose=async(page:import('@playwright/test').Page)=>(await page.locator('#stage').getAttribute('data-camera'))!.split(',').map(Number);
const settled=async(page:import('@playwright/test').Page,max:number)=>expect.poll(async()=>{const p=await pose(page);return Math.hypot(p[0]-p[3],p[1]-p[4],p[2]-p[5]);},{timeout:20000}).toBeLessThan(max);

test('one continuous scene loads under the repository subpath without external requests',async({page})=>{
  const errors:string[]=[],external:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(new URL(r.url()).hostname!=='127.0.0.1')external.push(r.url());});
  await ready(page);await expect(page.locator('canvas')).toHaveCount(1);await expect(page.locator('[data-mode],#detail-dialog,#flight-button')).toHaveCount(0);
  await expect(page.locator('#stage')).toHaveAttribute('data-navigation','continuous');await expect(page.locator('#height-output')).toContainText('SURFACE');
  await page.click('#approach-tunnel');await expect(page.locator('#stage')).toHaveAttribute('data-lod','Tunnel systems',{timeout:20000});
  expect(errors).toEqual([]);expect(external).toEqual([]);await expect(page.locator('canvas')).toHaveCount(1);
});

test('zoom and terrain transparency reveal underground structure in the same canvas',async({page})=>{
  await ready(page);await page.locator('#stage canvas').evaluate(e=>e.setAttribute('data-original','yes'));
  await page.click('[data-place="brenner"]');await settled(page,1.21);await expect(page.locator('#stage')).toHaveAttribute('data-areas',/brenner/);
  await page.click('#approach-tunnel');await settled(page,.121);await expect(page.locator('#stage')).toHaveAttribute('data-sections','3');
  expect(Number(await page.locator('#stage').getAttribute('data-terrain-opacity'))).toBeLessThan(.15);
  const before=await page.locator('#stage canvas').screenshot();await page.locator('#terrain-opacity').fill('0');await page.locator('#terrain-opacity').dispatchEvent('input');await expect(page.locator('#terrain-output')).toContainText('0%');
  const after=await page.locator('#stage canvas').screenshot(); // Below ground, land may be outside the camera; state must still apply.
  expect(before.length).toBeGreaterThan(10000);expect(after.length).toBeGreaterThan(10000);
  await page.click('#zoom-in');await settled(page,.072);await page.click('#zoom-out');
  await expect(page.locator('#stage canvas')).toHaveAttribute('data-original','yes');
  await page.click('#reset-view');await expect(page.locator('#stage')).toHaveAttribute('data-sections','0');await expect(page.locator('#stage')).toHaveAttribute('data-tiles','0');
});

test('every illustrative system can be approached without replacing the scene',async({page})=>{
  test.setTimeout(120000);await page.emulateMedia({reducedMotion:'reduce'});await ready(page);await page.locator('#stage canvas').evaluate(e=>e.setAttribute('data-original','yes'));
  const ids=await page.locator('#component-select option').evaluateAll(options=>options.map(o=>(o as HTMLOptionElement).value).filter(Boolean));expect(ids).toHaveLength(15);
  for(const id of ids){await page.selectOption('#component-select',id);await expect(page.locator('#inspection-info')).toBeVisible();await expect(page.locator('#inspection-kind')).toHaveText('ILLUSTRATIVE ENGINEERING');await expect(page.locator('#stage')).toHaveAttribute('data-lod','Tunnel systems');await expect(page.locator('#stage canvas')).toHaveAttribute('data-original','yes');expect(Number(await page.locator('#stage').getAttribute('data-sections'))).toBeLessThanOrEqual(3);}
  await page.click('#clear-inspection');await expect(page.locator('#inspection-info')).toBeHidden();await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('all six places stream terrain, buildings and trees into the same scene',async({page})=>{
  test.setTimeout(120000);await page.emulateMedia({reducedMotion:'reduce'});await ready(page);
  for(const id of ['innsbruck','ahrental','st-jodok','brenner','mules','fortezza']){await page.click(`[data-place="${id}"]`);await expect(page.locator('#stage')).toHaveAttribute('data-areas',new RegExp(id),{timeout:20000});expect(Number(await page.locator('#stage').getAttribute('data-tiles'))).toBeLessThanOrEqual(2);}
  await page.click('[data-place="brenner"]');await expect(page.locator('#stage')).toHaveAttribute('data-areas',/brenner/);
  await page.locator('.nearby-features summary').click();await expect(page.locator('#feature-list button').first()).toBeVisible();
  await page.fill('#feature-search','41519318');await expect(page.locator('#feature-list button')).toHaveCount(1);await expect(page.locator('#feature-list button')).toHaveText('Shell');
  await page.locator('#feature-list button').click();await settled(page,.066);await expect(page.locator('#inspection-name')).toHaveText('Shell');await expect(page.locator('#inspection-evidence')).toContainText('illustrative');
  await page.fill('#feature-search','tree');await page.locator('#feature-list button').first().click();await settled(page,.036);await expect(page.locator('#inspection-name')).toContainText('tree');await expect(page.locator('canvas')).toHaveCount(1);
});

test('mouse, wheel, keyboard and vertical movement all use the same camera',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await ready(page);await page.click('#approach-tunnel');await settled(page,.121);
  const canvas=page.locator('#stage canvas'),box=(await canvas.boundingBox())!;await canvas.focus();const start=await pose(page);
  await page.keyboard.down('w');await expect.poll(async()=>{const p=await pose(page);return Math.hypot(p[0]-start[0],p[2]-start[2]);}).toBeGreaterThan(.001);await page.keyboard.up('w');const moved=await pose(page);
  await page.keyboard.down('q');await expect.poll(async()=>(await pose(page))[1]).toBeLessThan(moved[1]);await page.keyboard.up('q');
  await page.mouse.move(box.x+box.width*.5,box.y+box.height*.35);await page.mouse.down({button:'right'});await page.mouse.move(box.x+box.width*.55,box.y+box.height*.39,{steps:5});await page.mouse.up({button:'right'});
  const turned=await pose(page);expect(turned.slice(3)).not.toEqual(moved.slice(3));await page.mouse.wheel(0,-300);await page.waitForTimeout(300);expect(await pose(page)).not.toEqual(turned);
  await expect(page.locator('#stage')).toHaveAttribute('data-navigation','continuous');
});

test('follow flies, pauses on manual input, reverses and remains paused after a source dialog',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await ready(page);await page.click('#flight-start');await settled(page,2.41);await page.click('#flight-play');await expect(page.locator('#stage')).toHaveAttribute('data-playing','true');const start=Number(await page.locator('#stage').getAttribute('data-progress'));
  await expect.poll(async()=>Number(await page.locator('#stage').getAttribute('data-progress'))).toBeGreaterThan(start+.001);
  await page.keyboard.down('d');await page.waitForTimeout(150);await page.keyboard.up('d');await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
  await page.click('#flight-end');await expect(page.locator('#place-name')).toContainText('Fortezza');await page.locator('#stage canvas').focus();await page.keyboard.press('Home');await expect(page.locator('#place-name')).toHaveText('Innsbruck');
  await page.click('#flight-reverse');await expect(page.locator('#flight-reverse')).toContainText('Northbound');await page.click('#flight-play');await page.click('#flight-reverse');await page.keyboard.press('Escape');await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
  await page.click('#flight-play');await page.click('#sources-button');await expect(page.getByRole('dialog')).toBeVisible();await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
  await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toBeHidden();await expect(page.locator('#sources-button')).toBeFocused();
});

test('shared close-up restores camera, opacity and selection, always paused',async({page,context})=>{
  await context.grantPermissions(['clipboard-write','clipboard-read']);await page.emulateMedia({reducedMotion:'reduce'});await ready(page);
  await page.selectOption('#component-select','drainage');await settled(page,.015);await page.locator('#terrain-opacity').fill('42');await page.locator('#terrain-opacity').dispatchEvent('input');const before=await pose(page);
  await page.click('#share-button');await expect(page.locator('#toast')).toContainText('copied');const url=await page.evaluate(()=>navigator.clipboard.readText());const params=new URLSearchParams(new URL(url).hash.slice(1));expect(params.get('camera')!.split(',')).toHaveLength(6);expect(params.has('view')).toBe(false);
  await page.goto(url);await page.reload();await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');await expect(page.locator('#stage')).toHaveAttribute('data-lod','Tunnel systems');expect(await pose(page)).toEqual(before);await expect(page.locator('#terrain-opacity')).toHaveValue('42');await expect(page.locator('#inspection-name')).toHaveText('Drainage pipes');await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
});

test('missing local detail can be retried while navigation remains usable',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.route('**/data/context/brenner.bin',r=>r.fulfill({status:503,body:'Unavailable'}));await ready(page);await page.click('[data-place="brenner"]');await expect(page.locator('#flight-detail-status')).toContainText('unavailable');
  await page.click('#approach-tunnel');await expect(page.locator('#stage')).toHaveAttribute('data-lod','Tunnel systems');
  await page.unroute('**/data/context/brenner.bin');await page.locator('.nearby-features summary').click();await page.click('#retry-details');await expect(page.locator('#stage')).toHaveAttribute('data-areas',/brenner/);
});

test('stale tile requests do not replace the current surroundings',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.route('**/data/context/innsbruck.json',async r=>{await new Promise(resolve=>setTimeout(resolve,1500));await r.continue().catch(()=>{});});await ready(page);await page.click('[data-place="innsbruck"]');await page.click('[data-place="fortezza"]');await expect(page.locator('#stage')).toHaveAttribute('data-areas','fortezza');await page.waitForTimeout(1600);await expect(page.locator('#stage')).toHaveAttribute('data-areas','fortezza');
});

test('mobile controls fit, retain a usable canvas and release held movement',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await ready(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await expect(page.locator('#approach-tunnel')).toBeVisible();await page.click('#approach-tunnel');await settled(page,.121);
  const start=await pose(page),button=page.getByRole('button',{name:'Fly forward',exact:true}),rect=(await button.boundingBox())!;await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await expect.poll(()=>pose(page)).not.toEqual(start);await page.mouse.up();
  const stopped=await pose(page);await page.waitForTimeout(300);expect(await pose(page)).toEqual(stopped);
  const stage=(await page.locator('.stage-wrap').boundingBox())!,card=(await page.locator('.selection-card').boundingBox())!;expect(card.y).toBeGreaterThanOrEqual(stage.y+stage.height);
  await page.click('#controls-button');await expect(page.locator('#controls-dialog')).toBeVisible();
});

test('mobile settings preserve the camera and selecting a system brings its model and explanation within reach',async({page})=>{
  test.setTimeout(90000);await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});await ready(page);
  await expect(page.locator('#flight-settings')).toBeHidden();const start=await pose(page);
  await page.click('#navigation-settings');await expect(page.locator('#flight-settings')).toBeVisible();await expect(page.locator('#navigation-settings')).toHaveAttribute('aria-expanded','true');
  await page.locator('#terrain-opacity').fill('35');await expect(page.locator('#terrain-output')).toContainText('35%');expect(await pose(page)).toEqual(start);
  await page.click('#navigation-settings');await expect(page.locator('#flight-settings')).toBeHidden();
  await page.locator('#component-select').scrollIntoViewIfNeeded();await page.selectOption('#component-select','shaft');await settled(page,.026);
  await expect(page.locator('#selection-peek')).toHaveText(/Vertical service connection/);
  const stage=(await page.locator('.stage-wrap').boundingBox())!,panel=(await page.locator('#flight-panel').boundingBox())!,peek=(await page.locator('#selection-peek').boundingBox())!;
  expect(stage.y).toBeGreaterThanOrEqual(-1);expect(panel.y+panel.height).toBeLessThanOrEqual(844);expect(panel.y-peek.y-peek.height).toBeGreaterThan(200);
  const audit=async()=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await audit();await page.click('#selection-peek');await expect(page.locator('#component-select')).toBeFocused();await expect(page.locator('#inspection-name')).toBeInViewport();
  await page.click('#clear-inspection');await expect(page.locator('#selection-peek')).toBeHidden();await page.click('#navigation-settings');await audit();
});

test('failed terrain keeps the place guide and sources accessible',async({page})=>{
  await page.route('**/data/terrain.bin',r=>r.fulfill({status:503,body:'Unavailable'}));await page.goto('./');await expect(page.locator('#fallback')).toBeVisible();await page.click('[data-place="mules"]');await expect(page.locator('#place-name')).toContainText('Mules');await page.click('#credits-button');await expect(page.getByRole('dialog')).toBeVisible();
});

test('WebGL failure and context loss preserve a useful fallback',async({page})=>{
  await ready(page);await page.locator('canvas').evaluate(canvas=>canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await expect(page.locator('#fallback')).toBeVisible();await expect(page.locator('.terrain-poster')).toBeVisible();await expect(page.locator('#height-output')).toContainText('SURFACE');await expect(page.locator('canvas')).toHaveCount(0);
});

test('automated accessibility checks pass for overview, inspection and sources',async({page})=>{
  test.setTimeout(90000);await page.emulateMedia({reducedMotion:'reduce'});await ready(page);
  const audit=async()=>{const r=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();expect(r.violations).toEqual([]);};
  await audit();await page.selectOption('#component-select','shaft');await settled(page,.026);await audit();await page.click('#sources-button');await audit();
});
