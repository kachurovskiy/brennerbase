import {readFile,writeFile} from 'node:fs/promises';
import proj4 from 'proj4';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const route=await read('public/data/route.json'),meta=await read('public/data/terrain.json');
const raw=await read('data/raw/osm-access.json'),rail=await read('data/raw/osm-tunnels.json');
const ways=new Map([...rail.elements,...raw.elements].map(w=>[w.id,w]));
const world=await read('public/data/world/manifest.json'),heightCache=new Map();
const coarseBytes=await readFile('public/data/terrain.bin'),coarseData=new Uint16Array(coarseBytes.buffer.slice(coarseBytes.byteOffset,coarseBytes.byteOffset+coarseBytes.byteLength));
const project=p=>{const [x,y]=proj4('EPSG:4326','+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs',[p.lon,p.lat]);return{x:(x-meta.origin[0])/1000,z:(meta.origin[1]-y)/1000};};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function coarseGround(x,z){const {bounds,width,height}=meta,c=clamp((x*1000-bounds.minX)/(bounds.maxX-bounds.minX)*(width-1),0,width-1),r=clamp((z*1000+bounds.maxY)/(bounds.maxY-bounds.minY)*(height-1),0,height-1),i=Math.min(width-2,Math.floor(c)),j=Math.min(height-2,Math.floor(r)),a=c-i,b=r-j,nw=coarseData[j*width+i],ne=coarseData[j*width+i+1],sw=coarseData[(j+1)*width+i],se=coarseData[(j+1)*width+i+1];return a+b<=1?nw+a*(ne-nw)+b*(sw-nw):se+(1-a)*(sw-se)+(1-b)*(ne-se);}
function path(points){const distances=[0];for(let i=1;i<points.length;i++)distances.push(distances.at(-1)+Math.hypot(points[i].x-points[i-1].x,points[i].z-points[i-1].z));const length=distances.at(-1);
  return{points,length,distances,at(d){d=clamp(d,0,length);let i=1;while(i<points.length-1&&distances[i]<d)i++;const t=(d-distances[i-1])/(distances[i]-distances[i-1]||1),a=points[i-1],b=points[i];return{x:a.x+(b.x-a.x)*t,y:(a.y||0)+((b.y||0)-(a.y||0))*t,z:a.z+(b.z-a.z)*t};},nearest(p){let best=Infinity,d=0;for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,t=clamp(((p.x-a.x)*dx+(p.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1),v=Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);if(v<best){best=v;d=distances[i-1]+t*(distances[i]-distances[i-1]);}}return d;}};
}
const west=path(route.tubes[0].points),east=path(route.tubes[1].points),summit=route.landmarks.find(l=>l.id==='brenner').position*west.length;
route.portalElevationsM={north:((await ground(west.at(0)))+(await ground(east.at(0))))*500,south:((await ground(west.at(west.length)))+(await ground(east.at(east.length))))*500};
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const level=d=>((d<=summit?600+190*d/summit:790-45*(d-summit)/(west.length-summit))+(route.portalElevationsM.north-600)*(1-smooth(d/2))+(route.portalElevationsM.south-745)*(1-smooth((west.length-d)/2)))/1000+.0023;
function main(d,lane=-35,drop=0){const w=west.at(d),e=east.at(east.nearest(w)),t=(lane+35)/70;return{x:w.x+(e.x-w.x)*t,y:level(d)+drop,z:w.z+(e.z-w.z)*t};}
async function ground(p){const cell=world.tiles.find(t=>p.x*1000>=t.bounds.minX&&p.x*1000<=t.bounds.maxX&&p.z*1000>=t.bounds.minZ&&p.z*1000<=t.bounds.maxZ);if(!cell)throw Error('Portal outside terrain');
  if(!heightCache.has(cell.id)){const bytes=await readFile('public/data/world/'+cell.terrain);heightCache.set(cell.id,new Uint16Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)));}
  const data=heightCache.get(cell.id),size=world.size,c=clamp((p.x*1000-cell.bounds.minX)/world.tileSizeM*(size-1),0,size-1),r=clamp((p.z*1000-cell.bounds.minZ)/world.tileSizeM*(size-1),0,size-1),x=Math.min(size-2,Math.floor(c)),z=Math.min(size-2,Math.floor(r)),a=c-x,b=r-z;
  const vertex=(c,r)=>{const x=cell.bounds.minX/1000+c*world.tileSizeM/(size-1)/1000,z=cell.bounds.minZ/1000+r*world.tileSizeM/(size-1)/1000,edge=Math.min(c,r,size-1-c,size-1-r)*world.tileSizeM/(size-1)/1000,t=clamp(edge/.15,0,1),blend=t*t*(3-2*t),coarse=coarseGround(x,z);return coarse+(data[r*size+c]-coarse)*blend;};
  const nw=vertex(x,z),ne=vertex(x+1,z),sw=vertex(x,z+1),se=vertex(x+1,z+1);return(a+b<=1?nw+a*(ne-nw)+b*(sw-nw):se+(1-a)*(sw-se)+(1-b)*(ne-se))/1000;
}
const overview='https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/';
const h33='https://www.bbt-se.com/en/project-progress/project-progress/lot-h33-tulfes-pfons/';
const safety='https://www.bbt-se.com/fileadmin/userdaten/BBT_SE/MEDIEN/Broschueren/WebDE-ALLGEMEINEBROSCHURE.pdf#page=21';
const h61='https://www.bbt-se.com/en/project-progress/project-progress/lot-h61-mules/';
const paths=[],stations=[],joins=[];
function mapped(ids){const points=[];for(const id of ids){const way=ways.get(id);if(!way?.geometry)throw Error(`Missing OSM way ${id}`);let p=way.geometry.map(project);if(points.length){if(Math.hypot(points.at(-1).x-p.at(-1).x,points.at(-1).z-p.at(-1).z)<Math.hypot(points.at(-1).x-p[0].x,points.at(-1).z-p[0].z))p.reverse();if(Math.hypot(points.at(-1).x-p[0].x,points.at(-1).z-p[0].z)>.002)throw Error(`Disconnected source ways ${ids}`);p.shift();}points.push(...p);}return points;}
const nearest=(id,p)=>{const a=path(paths.find(t=>t.id===id).points);return a.at(a.nearest(p));};
async function add(id,name,kind,ids,radiusM,options={}){
  let points=options.points||mapped(ids);if(options.reverse)points.reverse();const original=points.map(p=>({...p}));
  const portals=options.portals||[];
  const start=options.start||{...points[0],y:await ground(points[0])+radiusM*.6/1000};
  const end=options.end||{...points.at(-1),y:await ground(points.at(-1))+radiusM*.6/1000};
  // Keep the mapped vertices. Explicit short terminal links close gaps to the modeled network.
  if(Math.hypot(start.x-points[0].x,start.z-points[0].z)>.002)points.unshift(start);else points[0]=start;
  if(Math.hypot(end.x-points.at(-1).x,end.z-points.at(-1).z)>.002)points.push(end);else points[points.length-1]=end;
  const line=path(points),out=[];
  const distances=new Set(line.distances);for(let d=.025;d<line.length;d+=.025)distances.add(d);
  for(const d of [...distances].sort((a,b)=>a-b)){const p=line.at(d);p.y=start.y+(end.y-start.y)*d/line.length;out.push(p);}
  const terminalLinksM=[Math.hypot(start.x-original[0].x,start.z-original[0].z)*1000,Math.hypot(end.x-original.at(-1).x,end.z-original.at(-1).z)*1000];
  const item={id,name,kind,radiusM,wayIds:ids,points:out,portals,terminalLinksM,source:options.source||overview,
    description:options.description||'A lateral route connecting the surface and the underground tunnel system.',
    evidence:options.evidence||'OSM horizontal alignment. Vertical profile, bore size, terminal connections and fittings are illustrative; portal floors follow the terrain model.'};
  paths.push(item);return item;
}
const trens=mapped([420549818]),trensCenter=path(trens).at(path(trens).length/2);
for(const [id,name,p,evidence]of [
  ['innsbruck-stop','Innsbruck emergency stop',project({lon:11.431,lat:47.212}),'Approximate location below Igls/Patsch from the BBT route plan.'],
  ['st-jodok-stop','St. Jodok emergency stop',route.landmarks.find(l=>l.id==='st-jodok'),'Approximate location from the BBT route plan.'],
  ['trens-stop','Trens emergency stop',trensCenter,'Location informed by OSM way 420549818; projected to the modeled main alignment.']]){
  stations.push({id,name,position:west.nearest(p)/west.length,lengthM:500,source:safety,description:'An underground emergency stopping and evacuation area, not a passenger station. A central protected gallery connects to both railway tubes; a separate upper duct illustrates smoke extraction.',evidence:evidence+' BBT describes approximately 500 m stops, escape links every 90 m and exhaust links offset by 45 m. Chamber sections, equipment and exact junctions are illustrative.'});
}
await add('inntal-bypass','Inn Valley railway bypass','rail',[24832797],5.5,{portals:[0,-1],source:h33,description:'The existing Innsbruck bypass links into the base tunnel through two connecting tunnels. Two tracks are illustrated inside its shared bore.'});
for(const [id,name,way,lane]of [['bypass-west','West bypass connection',421773495,-35],['bypass-east','East bypass connection',421773494,35]]){
  const p=mapped([way]),end=main(west.nearest(p.at(-1)),lane);await add(id,name,'rail',[way],4.05,{start:nearest('inntal-bypass',p[0]),end,source:h33,description:'A mapped railway connection between the Inn Valley bypass and the Brenner Base Tunnel. Its vertical separation is illustrative.'});joins.push({point:end,radiusM:4.5});
}
// The published northern connection includes a grade-separated crossing. Preserve
// both endpoints while illustrating the west connection above the east one.
// No surveyed vertical profile is available; disclose this smooth 14 m arch.
const westConnection=paths.find(p=>p.id==='bypass-west'),westProfile=path(westConnection.points);
westConnection.points.forEach((p,i)=>{p.y+=.014*Math.sin(Math.PI*westProfile.distances[i]/westProfile.length)**2;});
westConnection.evidence+=' A smooth illustrative 14 m west-over-east arch separates the northern rail crossing; it is not a surveyed grade.';
const rescue=mapped([416876856,1290004101]);
await add('tulfes-rescue','Tulfes rescue tunnel','rescue',[416876856,1290004101],3.2,{end:nearest('bypass-west',rescue.at(-1)),portals:[0],source:h33,description:'The rescue tunnel runs alongside the Inn Valley bypass. Its western terminal connection is illustrative.'});
const ampass=mapped([421773526]);await add('ampass-access','Ampass access tunnel','access',[421773526],3.4,{end:nearest('tulfes-rescue',ampass.at(-1)),portals:[0]});
for(const [id,name,way,radiusM]of [['ahrental-access','Ahrental access tunnel',421283746,5],['wolf-access','Wolf access tunnel',421266664,6],['mules-access','Mauls / Mules access tunnel',420549820,5]]){
  const p=mapped([way]),end=main(west.nearest(p.at(-1)));await add(id,name,'access',[way],radiusM,{end,portals:[0]});joins.push({point:end,radiusM:radiusM+.5});
}
const tp=mapped([1320093191,420549821]),td=stations.find(s=>s.id==='trens-stop').position*west.length;
await add('trens-access','Trens emergency access','rescue',[1320093191,420549821],5,{reverse:true,start:nearest('mules-access',tp.at(-1)),end:main(td+.25,0),source:h61,description:'An underground access route from the Mules works to the Trens emergency stop. The terminal links to the modeled caverns are illustrative.'});
for(const [id,name,way]of [['saxen-logistics','Saxener logistics tunnel',421266665],['padaster-logistics','Padaster logistics tunnel',421266663]])await add(id,name,'logistics',[way],4.5,{portals:[0,-1],description:'A mapped construction logistics tunnel near the Wolf works, with surface portals at both ends.',source:'https://www.bbt-se.com/en/brenner-base-tunnel/bbt-history/'});
const spoil=mapped([421266659]);await add('wolf-spoil','Wolf spoil-removal tunnel','logistics',[421266659],3.5,{end:nearest('wolf-access',spoil.at(-1)),portals:[0],source:'https://www.bbt-se.com/en/newsroom/detail/wolf-the-past-year-in-figures/'});
// These short links make the illustrative model traversable. They are deliberately
// separate from mapped ways: no surveyed connection between these works is claimed.
for(const [id,name,from,to,fromEnd]of [
  ['saxen-connection','Saxen works connection','saxen-logistics','wolf-access',true],
  ['padaster-connection','Padaster works connection','padaster-logistics','wolf-spoil',false]]){
  const source=path(paths.find(p=>p.id===from).points),parent=path(paths.find(p=>p.id===to).points);
  const a=source.at(fromEnd?source.length-.04:.04),at=clamp(parent.nearest(a),.04,parent.length-.04),b=parent.at(at);
  await add(id,name,'logistics',[],3.2,{points:[a,b],start:a,end:b,
    description:`An illustrative connecting gallery between the ${from.replaceAll('-',' ')} and ${to.replaceAll('-',' ')}. This connection is not mapped or surveyed.`,
    evidence:'Illustrative model connection only. No OSM way or as-built alignment is supplied; the mapped source tunnels remain separate records.'});
}
// Retain the mapped Aica approach only; the lower main service bore is already rendered.
const aica=mapped([207740528]);let cut=aica.findIndex((p,i)=>i>1&&Math.hypot(p.x-main(west.nearest(p),0).x,p.z-main(west.nearest(p),0).z)<.025);if(cut<0)throw Error('No Aica/main junction');
const ap=aica.slice(0,cut+1),ae=main(west.nearest(ap.at(-1)),0,-.012);
await add('aica-service','Aica service-tunnel approach','service',[207740528],3,{points:ap,end:ae,portals:[0],source:h61,description:'The mapped southern approach to the exploratory/service tunnel from Aica. The rest of the lower bore is represented by the main corridor model.'});joins.push({point:ae,radiusM:3.4});
const sd=stations.find(s=>s.id==='st-jodok-stop').position*west.length;
const cross=Array.from({length:41},(_,i)=>{const t=i/40,s=t*t*(3-2*t);return main(sd+.35+t*.5,-35+70*s);});
await add('st-jodok-crossover','St. Jodok rail crossover','rail',[],4.5,{points:cross,start:cross[0],end:cross.at(-1),description:'An illustrative railway crossover near St. Jodok allows trains to move between the main tubes.',evidence:'The crossover function is documented by BBT. This connecting curve, chainage, section and vertical profile are illustrative.'});joins.push({point:cross[0],radiusM:5},{point:cross.at(-1),radiusM:5});
const rounded=(key,value)=>typeof value==='number'?Math.round(value*1e7)/1e7:value;
route.network={version:2,osmTimestamp:raw.osm3s.timestamp_osm_base,license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',paths,stations,joins,limitations:'Principal mapped routes and three illustrative emergency stops. Saxen and Padaster connecting galleries are illustrative model links, not mapped or surveyed routes. Not an exhaustive construction/as-built model; unmapped temporary workings and exact junction layouts are unavailable.'};
route.quality='Main tubes and principal lateral routes follow OpenStreetMap horizontal alignments. Heights, terminal links, the St. Jodok crossover and emergency-stop interiors are illustrative.';
route.method='Connected OSM main tubes and curated named OSM access, rescue, bypass and logistics routes, transformed to local UTM32N. Illustrative vertical profiles join terrain-anchored portals to the modeled main bores. Unmapped terminal links are reported separately in metres.';
await writeFile('public/data/route.json',JSON.stringify(route,rounded,2));
const ids=[...new Set(paths.flatMap(p=>p.wayIds).concat(420549818))];
await writeFile('public/data/osm-network.geojson',JSON.stringify({type:'FeatureCollection',license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',sourceTimestamp:raw.osm3s.timestamp_osm_base,railSourceTimestamp:rail.osm3s.timestamp_osm_base,features:ids.map(id=>{const w=ways.get(id);return{type:'Feature',properties:{osmWayId:id,name:w.tags.name||w.tags['tunnel:name'],horizontalQuality:'community mapped',verticalQuality:'not supplied'},geometry:{type:'LineString',coordinates:w.geometry.map(p=>[p.lon,p.lat])}};})}));
console.log(JSON.stringify({paths:paths.map(p=>({id:p.id,km:+path(p.points).length.toFixed(3),terminalLinksM:p.terminalLinksM.map(Math.round)})),stations:stations.map(s=>({id:s.id,km:+(s.position*west.length).toFixed(3)}))},null,2));
