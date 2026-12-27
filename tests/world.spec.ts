import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const pose=async(page:Page)=>(await page.locator('#stage').getAttribute('data-camera'))!.split(',').map(Number);
const ready=async(page:Page)=>{await page.emulateMedia({reducedMotion:'reduce'});await page.goto('./');await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');await expect(page.locator('#stage')).toHaveAttribute('data-areas',/\d-\d/,{timeout:30000});};
const panel=async(page:Page)=>{if(await page.locator('#toggle-map').getAttribute('aria-expanded')!=='true')await page.click('#toggle-map');};
const system=async(page:Page,id:string)=>{await panel(page);await page.selectOption('#component-select',id);await expect(page.locator('#selection-peek')).toBeVisible();};
const place=async(page:Page,id:string)=>{await panel(page);await page.click(`[data-place="${id}"]`);};

test('opens inside a viewport-filling geographic world with local assets and one canvas',async({page})=>{
  const errors:string[]=[],external:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(new URL(r.url()).hostname!=='127.0.0.1')external.push(r.url());});
  await ready(page);await expect(page.locator('#stage')).toHaveAttribute('data-navigation','free-flight');await expect(page.locator('canvas')).toHaveCount(1);
  const box=(await page.locator('canvas').boundingBox())!,viewport=page.viewportSize()!;expect(box.x).toBe(0);expect(box.y).toBe(0);expect(box.height).toBe(viewport.height);expect(box.width).toBe(viewport.width);expect((await pose(page))[1]).toBeLessThan(3);
  expect(errors).toEqual([]);expect(external).toEqual([]);await expect(page.locator('#world-panel')).toBeHidden();
});

test('mouse look turns in place and forward flight follows pitch with a clean stop',async({page})=>{
  await ready(page);const canvas=page.locator('canvas');await canvas.focus();const start=await pose(page);
  await page.mouse.move(650,300);await page.mouse.down();await page.mouse.move(720,365,{steps:6});await page.mouse.up();const aimed=await pose(page);
  expect(aimed.slice(0,3)).toEqual(start.slice(0,3));expect(aimed.slice(3)).not.toEqual(start.slice(3));
  await page.keyboard.down('w');await expect.poll(async()=>(await pose(page))[1],{timeout:20000}).toBeLessThan(start[1]-.001);await page.keyboard.up('w');await page.keyboard.press('Escape');
  await expect(page.locator('#hud-speed')).toHaveText('0');const stopped=await pose(page);await page.waitForTimeout(300);expect(await pose(page)).toEqual(stopped);
  await page.keyboard.down('e');await expect.poll(async()=>(await pose(page))[1]).toBeGreaterThan(stopped[1]);await page.keyboard.up('e');await page.keyboard.press('Escape');
});

test('pointer lock captures mouse look and Escape releases it',async({page})=>{
  await ready(page);await page.click('#free-flight');await expect.poll(()=>page.evaluate(()=>document.pointerLockElement?.tagName)).toBe('CANVAS');
  const before=await pose(page);await page.mouse.move(850,400);await expect.poll(()=>pose(page)).not.toEqual(before);
  await page.keyboard.press('Escape');await expect.poll(()=>page.evaluate(()=>document.pointerLockElement===null)).toBe(true);await expect(page.locator('#hud-speed')).toHaveText('0');
});

test('default cruise crosses kilometres, Shift boosts, and C still permits close inspection',async({page})=>{
  test.setTimeout(90000);await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('./#camera=-10,2,-10,-10,2,-11&speed=0.6');await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');await expect(page.locator('#stage')).toHaveAttribute('data-streaming','false',{timeout:60000});
  const fly=async(keys:string[],ms:number)=>{
    await page.locator('canvas').focus();const start=await pose(page);
    for(const key of keys)await page.keyboard.down(key);await page.waitForTimeout(ms);
    for(const key of [...keys].reverse())await page.keyboard.up(key);await page.keyboard.press('Escape');
    await expect(page.locator('#hud-speed')).toHaveText('0');const end=await pose(page);
    return Math.hypot(...end.slice(0,3).map((v,i)=>v-start[i]));
  };
  expect(await fly(['w'],2500)).toBeGreaterThan(1);
  expect(await fly(['Shift','w'],2500)).toBeGreaterThan(3);
  const precise=await fly(['c','e'],1500);expect(precise).toBeGreaterThan(.001);expect(precise).toBeLessThan(.05);
  const end=await pose(page);await page.waitForTimeout(1000);expect(await pose(page)).toEqual(end);
});

test('flies continuously along the route, reverses, pauses and keeps endpoints synchronized',async({page})=>{
  await ready(page);await page.click('#flight-start');await expect(page.locator('#hud-place')).toHaveText('Innsbruck');await page.click('#flight-play');await expect(page.locator('#stage')).toHaveAttribute('data-playing','true');const at=Number(await page.locator('#stage').getAttribute('data-progress'));
  await expect.poll(async()=>Number(await page.locator('#stage').getAttribute('data-progress')),{timeout:20000}).toBeGreaterThan(at+.001);
  await page.keyboard.press('Escape');await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
  await page.click('#navigation-settings');await page.click('#flight-reverse');await expect(page.locator('#flight-reverse')).toContainText('Northbound');
  await page.click('#flight-end');await expect(page.locator('#hud-place')).toContainText('Fortezza');await page.locator('canvas').focus();await page.keyboard.press('Home');await expect(page.locator('#hud-place')).toHaveText('Innsbruck');
});

test('scenery streams across all six places with bounded memory and searchable buildings and trees',async({page})=>{
  test.setTimeout(180000);await ready(page);const areas=new Set<string>();
  for(const id of ['innsbruck','ahrental','st-jodok','brenner','mules','fortezza']){
    await place(page,id);await expect.poll(async()=>Number(await page.locator('#stage').getAttribute('data-tiles'))).toBeGreaterThan(6);await expect(page.locator('#stage')).toHaveAttribute('data-areas',/\d-\d/);expect(Number(await page.locator('#stage').getAttribute('data-tiles'))).toBeLessThanOrEqual(16);areas.add((await page.locator('#stage').getAttribute('data-areas'))!);
  }
  expect(areas.size).toBeGreaterThan(3);await place(page,'brenner');await panel(page);await page.locator('.nearby-features summary').click();await page.fill('#feature-search','41519318');await expect(page.locator('#feature-list button')).toHaveText('Shell',{timeout:30000});await page.locator('#feature-list button').click();await expect(page.locator('#selection-peek')).toContainText('Shell');
  await panel(page);await page.fill('#feature-search','tree');await page.locator('#feature-list button').first().click();await expect(page.locator('#selection-peek')).toContainText('tree');await expect(page.locator('canvas')).toHaveCount(1);
});

test('the same camera enters a complete tube and flies through its interior',async({page})=>{
  await ready(page);await page.locator('canvas').evaluate(e=>e.setAttribute('data-original','yes'));await panel(page);await page.click('#enter-tunnel');await expect(page.locator('#stage')).toHaveAttribute('data-inside','true',{timeout:20000});
  expect((await pose(page))[1]).toBeGreaterThan(.6);expect((await pose(page))[1]).toBeLessThan(.793);const start=await pose(page);
  await page.locator('canvas').focus();await page.keyboard.down('w');await expect.poll(async()=>Math.hypot((await pose(page))[0]-start[0],(await pose(page))[2]-start[2]),{timeout:20000}).toBeGreaterThan(.00005);await page.keyboard.up('w');await page.keyboard.press('Escape');
  // Flight remains available while neighboring worker-built sections arrive progressively.
  await expect(page.locator('#stage')).toHaveAttribute('data-sections','3',{timeout:20000});
  await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');await expect(page.locator('canvas')).toHaveAttribute('data-original','yes');await page.click('#reset-view');await expect(page.locator('#stage')).toHaveAttribute('data-inside','false');await expect(page.locator('#stage')).toHaveAttribute('data-sections','0');
});

test('wheel input stays bounded and the Innsbruck interior follows the northern profile',async({page})=>{
  test.setTimeout(90000);
  await ready(page);await page.mouse.move(900,350);const start=await pose(page);
  for(let i=0;i<8;i++)await page.mouse.wheel(0,-1200);
  await page.waitForTimeout(1000);const moved=await pose(page);
  expect(Math.hypot(...moved.slice(0,3).map((v,i)=>v-start[i]))).toBeLessThan(.8);
  for(let i=0;i<3;i++)expect(moved[i+3]-moved[i]).toBeCloseTo(start[i+3]-start[i],4);
  await page.keyboard.press('Escape');await page.click('#flight-start');await panel(page);await page.click('#enter-tunnel');
  await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');expect((await pose(page))[1]).toBeLessThan(.62);expect((await pose(page))[1]).toBeGreaterThan(.59);
});

test('towns and woodland remain populated away from Innsbruck',async({page})=>{
  test.setTimeout(180000);await ready(page);
  for(const id of ['st-jodok','brenner','mules','fortezza']){
    const before=await pose(page);await place(page,id);await expect.poll(()=>pose(page)).not.toEqual(before);await expect(page.locator('#stage')).toHaveAttribute('data-streaming','false',{timeout:45000});
    expect(Number(await page.locator('#stage').getAttribute('data-buildings')),id).toBeGreaterThan(500);
    expect(Number(await page.locator('#stage').getAttribute('data-trees')),id).toBeGreaterThan(50000);
    const cells=(await page.locator('#stage').getAttribute('data-areas'))!.split(',');expect(cells.length).toBeGreaterThan(4);expect(cells.length).toBeLessThanOrEqual(16);
    const camera=await pose(page);expect(cells).toContain(`${Math.floor((camera[0]+18)/4)}-${Math.floor((camera[2]+34)/4)}`);
  }
});

test('all 15 engineering systems can be approached, explained and cleared in the world',async({page})=>{
  test.setTimeout(120000);await ready(page);const ids=await page.locator('#component-select option').evaluateAll(o=>o.map(v=>(v as HTMLOptionElement).value).filter(Boolean));expect(ids).toHaveLength(15);
  for(const id of ids){await system(page,id);await expect(page.locator('#stage')).toHaveAttribute('data-sections','3',{timeout:20000});await expect(page.locator('#inspection-kind')).toHaveText('ILLUSTRATIVE ENGINEERING');await expect(page.locator('canvas')).toHaveCount(1);}
  await page.click('#selection-peek');await expect(page.locator('#inspection-name')).toBeVisible();await page.click('#clear-inspection');await expect(page.locator('#selection-peek')).toBeHidden();
});

test('all three emergency stops have connected interiors in the same world',async({page})=>{
  test.setTimeout(180000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await ready(page);
  await expect(page.locator('#network-select option[value]:not([value=""])')).toHaveCount(19);
  for(const id of ['innsbruck-stop','st-jodok-stop','trens-stop']){
    await panel(page);await page.selectOption('#network-select',id);await expect(page.locator('#stage')).toHaveAttribute('data-network',id,{timeout:20000});
    await expect(page.locator('#selection-peek')).toContainText('emergency stop');await expect(page.locator('#inspection-description')).toContainText('not a passenger station');await expect(page.locator('#inspection-evidence')).toContainText('illustrative');
    await page.click('#selection-peek');await page.click('#enter-network');await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');await expect(page.locator('#stage')).toHaveAttribute('data-near-network',id,{timeout:20000});
    expect(Number(await page.locator('#stage').getAttribute('data-network-details'))).toBeLessThanOrEqual(3);await expect(page.locator('canvas')).toHaveCount(1);
    const start=await pose(page);await page.locator('canvas').focus();await page.keyboard.down('w');await expect.poll(async()=>{const p=await pose(page);return Math.hypot(p[0]-start[0],p[1]-start[1],p[2]-start[2]);},{timeout:20000}).toBeGreaterThan(.003);await page.keyboard.up('w');await page.keyboard.press('Escape');await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');
  }
  expect(errors).toEqual([]);
});

test('mapped access routes can be entered, inspected, shared and restored',async({page})=>{
  test.setTimeout(120000);await ready(page);await panel(page);await page.selectOption('#network-select','ahrental-access');await expect(page.locator('#stage')).toHaveAttribute('data-network','ahrental-access');await expect(page.locator('#inspection-evidence')).toContainText('OSM horizontal alignment');
  await page.click('#selection-peek');await page.click('#enter-network');await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');await expect(page.locator('#stage')).toHaveAttribute('data-near-network','ahrental-access');
  const before=await pose(page);await expect.poll(()=>page.url()).toContain('component=ahrental-access');const url=page.url();await page.goto(url);await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');await expect(page.locator('#network-select')).toHaveValue('ahrental-access');await expect(page.locator('#selection-peek')).toContainText('Ahrental access tunnel');expect(await pose(page)).toEqual(before);
  await expect(page.locator('#stage')).toHaveAttribute('data-inside','true');await page.click('#selection-peek');await page.click('#clear-inspection');await expect(page.locator('#stage')).toHaveAttribute('data-network','');await expect(page.locator('#enter-network')).toBeHidden();
});

test('ground visibility and a selected close-up survive sharing and reload, paused',async({page,context})=>{
  await context.grantPermissions(['clipboard-write','clipboard-read']);await ready(page);await system(page,'drainage');await page.click('#navigation-settings');await page.locator('#terrain-opacity').fill('42');await expect(page.locator('#terrain-output')).toContainText('42%');
  const before=await pose(page);await page.click('#share-button');await expect(page.locator('#toast')).toContainText('copied');const url=await page.evaluate(()=>navigator.clipboard.readText());await page.goto(url);await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');
  await expect(page.locator('#selection-peek')).toContainText('Drainage pipes');expect(await pose(page)).toEqual(before);await expect(page.locator('#terrain-opacity')).toHaveValue('42');await expect(page.locator('#stage')).toHaveAttribute('data-playing','false');
});

test('a missing streamed tile can be retried while the regional world stays navigable',async({page})=>{
  await page.route('**/data/world/4-9.bin',r=>r.fulfill({status:503,body:'Unavailable'}));await ready(page);await expect(page.locator('#flight-detail-status')).toContainText('unavailable',{timeout:30000});await page.click('#approach-tunnel');await expect(page.locator('#stage')).toHaveAttribute('data-sections','3',{timeout:20000});
  await page.unroute('**/data/world/4-9.bin');await panel(page);await page.locator('.nearby-features summary').click();await page.click('#retry-details');await expect(page.locator('#flight-detail-status')).not.toContainText('unavailable',{timeout:30000});
});

test('Fortezza scenery survives an image failure and all failed squares recover automatically',async({page})=>{
  test.setTimeout(120000);await page.emulateMedia({reducedMotion:'reduce'});let images=0,contexts=0,heights=0,allowImage=false;
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/data/world/6-15.jpg',r=>{images++;return allowImage?r.continue():r.fulfill({status:503,body:'Temporary image outage'});});
  await page.route('**/data/world/5-14.json',r=>++contexts===1?r.fulfill({status:503,body:'Temporary scenery outage'}):r.continue());
  await page.route('**/data/world/6-14.bin',r=>++heights===1?r.fulfill({status:503,body:'Temporary elevation outage'}):r.continue());
  await page.goto('./#place=fortezza&at=1&camera=9.160764,2.162413,26.586252,8.476216,1.156248,25.006908&speed=0.6');
  await expect(page.locator('#stage')).toHaveAttribute('data-ready','true');
  await expect(page.locator('#stage')).toHaveAttribute('data-areas',/6-15/,{timeout:45000});
  expect(images).toBeGreaterThan(0);expect(Number(await page.locator('#stage').getAttribute('data-trees'))).toBeGreaterThan(10000);
  await expect(page.locator('#flight-detail-status')).toContainText('retrying automatically');
  // No map interaction or manual Retry: a stationary camera must wake up and recover.
  allowImage=true;await expect(page.locator('#stage')).toHaveAttribute('data-streaming','false',{timeout:75000});
  const cells=(await page.locator('#stage').getAttribute('data-areas'))!.split(',');for(const id of ['6-15','5-14','6-14'])expect(cells).toContain(id);
  expect(images).toBeGreaterThan(1);expect(contexts).toBe(2);expect(heights).toBe(2);expect(cells.length).toBeLessThanOrEqual(16);expect(errors).toEqual([]);
  await expect(page.locator('#flight-detail-status')).not.toContainText('unavailable');
});

test('stale requests cannot replace scenery after crossing the map',async({page})=>{
  await page.route('**/data/world/4-9.bin',async r=>{await new Promise(resolve=>setTimeout(resolve,1500));await r.continue().catch(()=>{});});await ready(page);await place(page,'fortezza');await page.waitForTimeout(1800);await expect(page.locator('#stage')).not.toHaveAttribute('data-areas',/4-9/);expect(Number(await page.locator('#stage').getAttribute('data-tiles'))).toBeLessThanOrEqual(16);
});

test('phone flight, settings and inspection fit in one viewport without page scrolling',async({page})=>{
  await page.setViewportSize({width:390,height:844});await ready(page);expect(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth&&document.documentElement.scrollHeight===innerHeight)).toBe(true);
  await expect(page.locator('#flight-settings')).toBeHidden();await page.click('#navigation-settings');await expect(page.locator('#flight-settings')).toBeVisible();await page.locator('#terrain-opacity').fill('55');await page.click('#navigation-settings');
  const before=await pose(page),button=page.getByRole('button',{name:'Fly forward',exact:true}),rect=(await button.boundingBox())!;await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await expect.poll(()=>pose(page)).not.toEqual(before);await page.mouse.up();await page.keyboard.press('Escape');
  await system(page,'shaft');await expect(page.locator('#selection-peek')).toBeInViewport();await page.click('#selection-peek');await expect(page.locator('#inspection-name')).toBeInViewport();await page.click('#close-map');await expect(page.locator('#world-panel')).toBeHidden();
});

test('missing terrain and WebGL loss retain sources and a usable fallback',async({page})=>{
  await ready(page);await page.locator('canvas').evaluate(e=>e.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));await expect(page.locator('#fallback')).toBeVisible();await expect(page.locator('#free-flight')).toBeDisabled();await page.click('#sources-button');await expect(page.getByRole('dialog')).toBeVisible();
  await page.route('**/data/terrain.bin',r=>r.fulfill({status:503,body:'Unavailable'}));await page.goto('./');await expect(page.locator('#fallback')).toBeVisible();await page.click('#toggle-map');await expect(page.locator('#place-list')).toBeVisible();
});

test('desktop and phone world controls, inspector and sources pass automated accessibility checks',async({page})=>{
  test.setTimeout(120000);await ready(page);const audit=async()=>expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze()).violations).toEqual([]);
  await audit();await system(page,'shaft');await page.click('#selection-peek');await audit();await page.click('#close-map');await page.click('#sources-button');await audit();await page.keyboard.press('Escape');await page.setViewportSize({width:390,height:844});await page.click('#reset-view');await page.click('#navigation-settings');await audit();
});
