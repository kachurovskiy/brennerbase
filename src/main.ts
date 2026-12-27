import './style.css';
import './world/world.css';
import './world/open-world.css';
import type {AtlasScene,SceneSnapshot} from './scene';
import {decodeHeights,pointAlong,sampleHeight} from './data/terrain';
import type {AppState,RouteData,TerrainMeta} from './data/types';
import type {PickInfo} from './detail/types';
import {components,componentById} from './detail/catalog';
import {readState,stateHash} from './state';

const $=<T extends HTMLElement>(selector:string)=>document.querySelector<T>(selector)!;
let scene:AtlasScene|undefined,route:RouteData,meta:TerrainMeta,heights:Uint16Array|undefined,state:AppState;
let toastTimer:ReturnType<typeof setTimeout>,featureArea='',pendingFeature:{area:string;id:string}|undefined;

function showToast(message:string){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),3500);}
function urlHash(){const params=new URLSearchParams(stateHash(state));if(scene)params.set('camera',scene.captureCamera().join(','));if(featureArea)params.set('featureArea',featureArea);if(scene){params.set('speed',String(scene.navigation.speed));params.set('direction',String(scene.navigation.direction));}return`#${params}`;}
function save(){if(state)history.replaceState(null,'',urlHash());}
function change(patch:Partial<AppState>){state={...state,...patch};renderUI();scene?.update(state);save();}
function select(id:string){const place=route.landmarks.find(p=>p.id===id);if(!place)return;change({selected:id,position:place.position});scene?.focus(place);}
function seek(position:number){
  if(!scene)return;scene.navigation.seek(position);state.position=scene.navigation.progress;
  state.selected=route.landmarks.reduce((a,b)=>Math.abs(a.position-state.position)<Math.abs(b.position-state.position)?a:b).id;
  // Acknowledge the endpoint immediately, before the next expensive landscape frame.
  renderUI();
}
function setPanel(open:boolean){document.body.classList.toggle('panel-open',open);$('#toggle-map').setAttribute('aria-expanded',String(open));if(open){scene?.navigation.pause();scene?.navigation.releasePointer();$('#close-map').focus({preventScroll:true});}else scene?.focusCanvas();}
function renderUI(){
  document.querySelectorAll<HTMLButtonElement>('[data-place]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.place===state.selected)));
  const place=route.landmarks.find(p=>p.id===state.selected)!;
  $('#place-category').textContent=place.category;$('#place-name').textContent=place.name;$('#place-description').textContent=place.description;$('#place-country').textContent=place.country;
  $('#hud-place').textContent=place.name;
  $<HTMLInputElement>('#terrain-opacity').value=String(state.terrainOpacity);
  $<HTMLInputElement>('#profile-position').value=String(Math.round(state.position*1000));
  $<HTMLInputElement>('#flight-progress').value=String(Math.round(state.position*1000));$('#flight-percent').textContent=`${Math.round(state.position*100)}%`;
  updateProfileCursor();
}
function buildPlaces(){
  const list=$('#place-list');list.replaceChildren();
  route.landmarks.forEach((place,i)=>{
    const item=document.createElement('li'),button=document.createElement('button');button.type='button';button.dataset.place=place.id;
    const number=document.createElement('span');number.className='place-number';number.textContent=String(i+1).padStart(2,'0');
    const text=document.createElement('span'),name=document.createElement('strong'),subtitle=document.createElement('small');name.textContent=place.name;subtitle.textContent=place.subtitle;
    text.append(name,subtitle);button.append(number,text);button.addEventListener('click',()=>{select(place.id);setPanel(false);});item.append(button);list.append(item);
  });
  for(const component of components){const option=document.createElement('option');option.value=component.id;option.textContent=component.name;$<HTMLSelectElement>('#component-select').append(option);}
  for(const [name,features]of [['Emergency stops',route.network?.stations||[]],['Access & rescue tunnels',route.network?.paths.filter(p=>p.kind==='access'||p.kind==='rescue')||[]],['Railway connections',route.network?.paths.filter(p=>p.kind==='rail')||[]],['Construction & service routes',route.network?.paths.filter(p=>p.kind==='service'||p.kind==='logistics')||[]]] as const){
    const group=document.createElement('optgroup');group.label=name;for(const feature of features){const option=document.createElement('option');option.value=feature.id;option.textContent=feature.name;group.append(option);}$<HTMLSelectElement>('#network-select').append(group);
  }
  const project=(p:{x:number;z:number})=>`${12+(p.x+17.5)/35*136},${12+(p.z+33)/70*216}`;
  $('#mini-map-svg').innerHTML=`<path d="M${route.main.map(project).join(' L')}"/>${route.landmarks.map(p=>{const[x,y]=project(p).split(',');return`<circle cx="${x}" cy="${y}" r="2.5"/>`;}).join('')}<path id="mini-camera" d="M0 -7L4 5L0 3L-4 5Z"/>`;
  const svg=$('#mini-map-svg');for(const p of route.network?.paths||[]){const line=document.createElementNS('http://www.w3.org/2000/svg','path');line.setAttribute('d',`M${p.points.map(project).join(' L')}`);line.setAttribute('class',`network-mini ${p.kind}`);svg.insertBefore(line,svg.firstChild);}
}
function buildProfile(){
  if(!heights)return;
  const points=Array.from({length:301},(_,i)=>{const p=pointAlong(route.main,i/300);return`${i/300*1000},${96-sampleHeight(meta,heights!,p.x,p.z)/4000*90}`;}).join(' ');
  $('#profile-svg').innerHTML=`<defs><linearGradient id="profile-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#89a992" stop-opacity=".25"/><stop offset="100%" stop-color="#89a992" stop-opacity=".015"/></linearGradient></defs><path d="M0 28H1000M0 62H1000M0 96H1000" stroke="#adc0bd" stroke-opacity=".1" stroke-dasharray="3 6" stroke-width="1" vector-effect="non-scaling-stroke"/><polygon points="0,100 ${points} 1000,100" fill="url(#profile-fill)"/><polyline points="${points}" fill="none" stroke="#94b6a1" stroke-width="1.3" vector-effect="non-scaling-stroke"/><line id="profile-cursor" x1="0" x2="0" y1="2" y2="100" stroke="#d7e5b7" stroke-width="1" vector-effect="non-scaling-stroke"/><circle id="profile-dot" cx="0" cy="0" r="3" fill="#d7e5b7"/>`;
  updateProfileCursor();
}
function updateProfileCursor(){
  if(!heights)return;const p=pointAlong(route.main,state.position),height=sampleHeight(meta,heights,p.x,p.z),x=String(state.position*1000);
  $('#height-output').innerHTML=`≈ ${Math.round(height/10)*10} m<small>SURFACE · EGM2008</small>`;
  $('#profile-cursor')?.setAttribute('x1',x);$('#profile-cursor')?.setAttribute('x2',x);$('#profile-dot')?.setAttribute('cx',x);$('#profile-dot')?.setAttribute('cy',String(96-height/4000*90));
  $<HTMLInputElement>('#profile-position').setAttribute('aria-valuetext',`${Math.round(state.position*100)} percent along the mapped western tube. Surface elevation approximately ${Math.round(height/10)*10} metres EGM2008.`);
}
function renderNavigation(snapshot:SceneSnapshot){
  state.position=snapshot.progress;
  state.selected=route.landmarks.reduce((a,b)=>Math.abs(a.position-state.position)<Math.abs(b.position-state.position)?a:b).id;
  renderUI();
  $('#flight-play').textContent=snapshot.playing?'Pause flight':'Follow route →';$('#flight-play').setAttribute('aria-pressed',String(snapshot.playing));
  $('#flight-status').textContent=snapshot.playing?'Following the corridor':'Free navigation';
  $('#hud-speed').textContent=String(Math.round(snapshot.velocity));$('#hud-altitude').textContent=Math.round(snapshot.pose[1]*1000).toLocaleString();$('#hud-heading').textContent=`${Math.round(snapshot.heading)}°`;
  $('#free-flight').innerHTML=snapshot.locked?'Flying <kbd>Esc</kbd>':'Take flight <kbd>F</kbd>';
  $('#mini-camera').setAttribute('transform',`translate(${12+(snapshot.pose[0]+17.5)/35*136},${12+(snapshot.pose[2]+33)/70*216}) rotate(${snapshot.heading})`);
  $('#flight-reverse').textContent=snapshot.direction===1?'Southbound ↓':'Northbound ↑';
  $('#flight-speed-value').textContent=`${(snapshot.speed/.6).toFixed(1)}×`;$<HTMLInputElement>('#flight-speed').value=String(snapshot.speed);
  $('#terrain-output').textContent=state.terrainOpacity===100?'Auto':`${state.terrainOpacity}% · auto`;
  $('#lod-level').textContent=snapshot.detail;$('#view-range').textContent=snapshot.range<1?`${Math.round(snapshot.range*1000)} m view distance`:`${snapshot.range.toFixed(1)} km view distance`;
  $('#stage').classList.toggle('is-close',snapshot.range<.4);
  if(snapshot.settled&&!snapshot.playing)save();
}
function inspect(info:PickInfo,area=''){
  state.component=info.id;featureArea=area;$('#inspection-info').hidden=false;
  $('#inspection-name').textContent=info.name;$('#inspection-description').textContent=info.description;$('#inspection-evidence').textContent=info.evidence;
  $('#inspection-kind').textContent=area?'MAPPED CONTEXT · ILLUSTRATIVE MODEL':'ILLUSTRATIVE ENGINEERING';
  const network=scene?.network.feature(info.id);if(network)$('#inspection-kind').textContent='UNDERGROUND NETWORK · ILLUSTRATIVE INTERIOR';
  $<HTMLSelectElement>('#network-select').value=network?info.id:'';$('#enter-network').hidden=!network;
  const link=$<HTMLAnchorElement>('#inspection-source');link.hidden=!info.source;if(info.source)link.href=info.source;
  $<HTMLSelectElement>('#component-select').value=componentById(info.id)?info.id:'';save();
  $('#selection-peek').hidden=false;$('#peek-name').textContent=info.name;$('#selection-peek').setAttribute('aria-label',`Read about ${info.name}`);
}
function renderFeatures(){
  if(!scene)return;const query=$<HTMLInputElement>('#feature-search').value,features=scene.surroundings.features(query),list=$('#feature-list');list.replaceChildren();
  $('#feature-count').textContent=features.length?`${features.length===100?'100+':features.length} matching features · showing ${Math.min(features.length,10)}`:scene.surroundings.count?'No matches in the loaded surroundings.':'Approach a place to load its surroundings.';
  for(const feature of features.slice(0,10)){const button=document.createElement('button');button.textContent=feature.name;button.dataset.feature=feature.id;button.type='button';button.addEventListener('click',()=>{scene?.inspectFeature(feature.area,feature.id);setPanel(false);});list.append(button);}
  if(pendingFeature&&scene.surroundings.ids.includes(pendingFeature.area)){const pending=pendingFeature;pendingFeature=undefined;scene.inspectFeature(pending.area,pending.id,false);}
}
function clearInspection(write=true){state.component='';featureArea='';pendingFeature=undefined;$('#inspection-info').hidden=true;$('#selection-peek').hidden=true;$('#enter-network').hidden=true;$<HTMLSelectElement>('#network-select').value='';$<HTMLSelectElement>('#component-select').value='';scene?.clearInspection();if(write)save();}
function fallback(message:string){
  scene?.dispose();scene=undefined;$('#stage').dataset.ready='false';$('#load-status').hidden=true;$('#fallback').hidden=false;$('#fallback p').textContent=message;
  for(const id of ['free-flight','enter-tunnel','flight-play','approach-tunnel','zoom-in','zoom-out','reset-view','focus-place','flight-reverse','flight-speed','terrain-opacity','component-select','network-select','enter-network'])$<HTMLButtonElement>(`#${id}`).disabled=true;
}
async function shareView(){save();try{await navigator.clipboard.writeText(location.href);showToast('View link copied to clipboard.');}catch{showToast('Your view is saved in the address bar. Copy its URL to share.');}}
function restore(){
  const params=new URLSearchParams(location.hash.slice(1));state=readState(location.hash,route.landmarks.map(p=>p.id),[...(route.network?.paths||[]),...(route.network?.stations||[])].map(f=>f.id));renderUI();scene?.update(state);
  const camera=params.get('camera')?.split(',').map(Number),restored=camera?.length===6&&scene?.restoreCamera(camera);
  if(scene){scene.navigation.speed=THREEClamp(Number(params.get('speed'))||.6,.15,1.8);scene.navigation.direction=params.get('direction')==='-1'?-1:1;}
  if(state.component&&scene?.network.feature(state.component))scene.inspectNetwork(state.component,!restored);
  else if(state.component&&componentById(state.component))scene?.inspectComponent(state.component,!restored);
  else if(params.get('featureArea')&&state.component){pendingFeature={area:params.get('featureArea')!,id:state.component};renderFeatures();}
  else if(!restored&&params.get('detail')==='tunnel')scene?.approachTunnel();
  else if(!restored&&(params.has('place')||params.get('fly')==='1'))scene?.focus(route.landmarks.find(p=>p.id===state.selected)!);
}
const THREEClamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
function setupEvents(){
  $('#zoom-in').addEventListener('click',()=>scene?.zoom(1.7));$('#zoom-out').addEventListener('click',()=>scene?.zoom(1/1.7));
  $('#reset-view').addEventListener('click',()=>{clearInspection();scene?.reset();});
  $('.brand').addEventListener('click',e=>{e.preventDefault();clearInspection();scene?.reset();});
  $('#focus-place').addEventListener('click',()=>select(state.selected));
  $('#approach-tunnel').addEventListener('click',()=>{clearInspection();scene?.approachTunnel();});
  $('#flight-play').addEventListener('click',()=>{scene?.navigation.toggleFollow();scene?.focusCanvas();});
  $('#flight-reverse').addEventListener('click',()=>scene?.navigation.reverse());
  $('#flight-start').addEventListener('click',()=>seek(0));$('#flight-end').addEventListener('click',()=>seek(1));
  for(const id of ['flight-progress','profile-position'])$<HTMLInputElement>(`#${id}`).addEventListener('input',e=>{
    const progress=Number((e.target as HTMLInputElement).value)/1000;state.position=progress;
    state.selected=route.landmarks.reduce((a,b)=>Math.abs(a.position-progress)<Math.abs(b.position-progress)?a:b).id;
    scene?.navigation.seek(progress);renderUI();if(scene)scene.update(state);
  });
  $<HTMLInputElement>('#flight-speed').addEventListener('input',e=>{if(scene){scene.navigation.speed=Number((e.target as HTMLInputElement).value);scene.requestRender();}});
  $<HTMLInputElement>('#terrain-opacity').addEventListener('input',e=>change({terrainOpacity:Number((e.target as HTMLInputElement).value)}));
  $('#component-select').addEventListener('change',e=>{const id=(e.target as HTMLSelectElement).value;if(id){scene?.inspectComponent(id);setPanel(false);}else clearInspection();});
  $('#network-select').addEventListener('change',e=>{const id=(e.target as HTMLSelectElement).value;if(id){scene?.inspectNetwork(id);setPanel(false);}else clearInspection();});
  $('#enter-network').addEventListener('click',()=>{scene?.enterNetwork(state.component);setPanel(false);});
  $('#enter-tunnel').addEventListener('click',()=>{clearInspection();scene?.enterTunnel();setPanel(false);});
  $('#free-flight').addEventListener('click',()=>{setPanel(false);void scene?.navigation.capturePointer();});
  $('#toggle-map').addEventListener('click',()=>setPanel(!document.body.classList.contains('panel-open')));$('#close-map').addEventListener('click',()=>setPanel(false));
  window.addEventListener('keydown',e=>{if(e.code==='Escape'&&document.body.classList.contains('panel-open'))setPanel(false);});
  $('#clear-inspection').addEventListener('click',()=>clearInspection());$('#feature-search').addEventListener('input',renderFeatures);$('#retry-details').addEventListener('click',()=>scene?.surroundings.retry());
  $('#share-button').addEventListener('click',shareView);
  $('#navigation-settings').addEventListener('click',()=>{const expanded=$('#navigation-settings').getAttribute('aria-expanded')!=='true';$('#navigation-settings').setAttribute('aria-expanded',String(expanded));$('#navigation-settings').textContent=expanded?'Done':'Settings';$('#flight-panel').classList.toggle('expanded',expanded);});
  $('#selection-peek').addEventListener('click',()=>{setPanel(true);$('.world-inspector').scrollIntoView({block:'start',behavior:'instant'});$<HTMLSelectElement>('#component-select').focus({preventScroll:true});});
  document.querySelectorAll<HTMLButtonElement>('[data-flight-key]').forEach(button=>{
    button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);scene?.navigation.hold(button.dataset.flightKey!,true,performance.now());});
    for(const name of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(name,()=>scene?.navigation.hold(button.dataset.flightKey!,false,performance.now()));
  });
  window.addEventListener('hashchange',()=>{scene?.navigation.pause();clearInspection(false);restore();});
}
async function loadJSON<T>(path:string):Promise<T>{const response=await fetch(`${import.meta.env.BASE_URL}data/${path}`,{cache:'no-cache',signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error(`Missing ${path}`);return response.json();}
async function boot(){
  try{
    [meta,route]=await Promise.all([loadJSON<TerrainMeta>('terrain.json'),loadJSON<RouteData>('route.json')]);
    state=readState(location.hash,route.landmarks.map(p=>p.id),[...(route.network?.paths||[]),...(route.network?.stations||[])].map(f=>f.id));buildPlaces();renderUI();setupEvents();
    const response=await fetch(`${import.meta.env.BASE_URL}data/terrain.bin`,{signal:AbortSignal.timeout(20000)});if(!response.ok)throw new Error('Missing terrain');
    heights=decodeHeights(await response.arrayBuffer(),meta);buildProfile();
    const{AtlasScene}=await import('./scene');
    try{
      scene=new AtlasScene($('#stage'),meta,heights,route,state,{select,inspect,status:message=>$('#flight-detail-status').textContent=message,features:renderFeatures,navigation:renderNavigation,lost:()=>fallback('The graphics context was lost. Reload to restore 3D; the place guide remains available.')});
      restore();$('#stage').dataset.ready='true';$('#load-status').hidden=true;$<HTMLButtonElement>('#flight-play').disabled=false;
    }catch(error){console.warn('3D unavailable',error);fallback('Your browser could not start WebGL2. You can still explore the places and surface profile below.');}
  }catch(error){console.warn('Data unavailable',error);fallback('Some landscape data could not be loaded. Check your connection and try again.');}
}

for(const[id,dialog]of [['sources-button','sources-dialog'],['credits-button','sources-dialog'],['project-button','project-dialog'],['controls-button','controls-dialog']])$(`#${id}`).addEventListener('click',()=>{scene?.navigation.pause();scene?.navigation.releasePointer();$<HTMLDialogElement>(`#${dialog}`).showModal();});
document.querySelectorAll<HTMLDialogElement>('dialog').forEach(dialog=>{
  dialog.querySelector('.close-dialog')!.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
});
$('#retry-button').addEventListener('click',()=>location.reload());
$('#toggle-place').addEventListener('click',()=>{const expanded=$('#toggle-place').getAttribute('aria-expanded')!=='true';$('#toggle-place').setAttribute('aria-expanded',String(expanded));$('.selection-card').classList.toggle('expanded',expanded);});
const card=$('.selection-card'),anchor=document.createComment('place card');card.before(anchor);const mobile=matchMedia('(max-width: 650px)');
function moveCard(){if(mobile.matches)$('.navigation-help').after(card);else anchor.after(card);}mobile.addEventListener('change',moveCard);moveCard();
void boot();
