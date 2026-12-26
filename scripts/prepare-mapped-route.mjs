import { readFile,writeFile } from 'node:fs/promises';
import proj4 from 'proj4';
const meta=JSON.parse(await readFile('public/data/terrain.json','utf8'));
const raw=JSON.parse(await readFile('data/raw/osm-tunnels.json','utf8'));
const route=JSON.parse(await readFile('public/data/route.json','utf8'));
const project=p=>{const [x,y]=proj4('EPSG:4326','+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs',[p.lon,p.lat]);return{x:+((x-meta.origin[0])/1000).toFixed(6),z:+(-(y-meta.origin[1])/1000).toFixed(6)};};
function chain(name){
  const ways=raw.elements.filter(e=>e.tags.wikidata==='Q697347'&&e.tags['tunnel:name']===name);
  const sorted=ways.sort((a,b)=>Math.max(...b.geometry.map(p=>p.lat))-Math.max(...a.geometry.map(p=>p.lat)));
  let nodes=[],coordinates=[];
  for(const way of sorted){
    let g=[...way.geometry],n=[...way.nodes];if(g[0].lat<g.at(-1).lat){g.reverse();n.reverse();}
    if(nodes.length&&nodes.at(-1)!==n[0])throw new Error(`Disconnected ${name} way ${way.id}`);
    if(nodes.length){g.shift();n.shift();}coordinates.push(...g);nodes.push(...n);
  }
  if(coordinates.length<100)throw new Error(`Incomplete ${name}`);
  return {id:name.includes('West')?'west':'east',name,wayIds:sorted.map(w=>w.id),points:coordinates.map(project),coordinates};
}
const tubes=[chain('Haupttunnel West'),chain('Haupttunnel Ost')];
route.main=tubes[0].points;route.tubes=tubes.map(({coordinates,...tube})=>tube);
route.quality='Main-tube horizontal alignments mapped by OpenStreetMap contributors. Heights and secondary connections are illustrative.';
route.method='Connected OSM main-tube ways, transformed to local UTM32N. The runtime uses an illustrative rising/falling vertical profile; branches remain illustrative. No engineering vertical alignment is available.';
route.license='ODbL-1.0';route.osmTimestamp=raw.osm3s.timestamp_osm_base;
route.licenseUrl='https://opendatacommons.org/licenses/odbl/1-0/';route.attribution='© OpenStreetMap contributors';
const lengths=[0];for(let i=1;i<route.main.length;i++)lengths.push(lengths.at(-1)+Math.hypot(route.main[i].x-route.main[i-1].x,route.main[i].z-route.main[i-1].z));
for(const landmark of route.landmarks){
  const nearest=route.main.reduce((best,p,i)=>Math.hypot(p.x-landmark.x,p.z-landmark.z)<Math.hypot(route.main[best].x-landmark.x,route.main[best].z-landmark.z)?i:best,0);
  Object.assign(landmark,route.main[nearest],{position:lengths[nearest]/lengths.at(-1)});
}
// Secondary branches are schematic; connect their final vertex to the mapped main tube.
for(const branch of route.branches){
  if(branch.id==='ampass-access')continue;
  const p=branch.points.at(-1);const nearest=route.main.reduce((best,q,i)=>Math.hypot(q.x-p.x,q.z-p.z)<Math.hypot(route.main[best].x-p.x,route.main[best].z-p.z)?i:best,0);
  branch.points[branch.points.length-1]=route.main[nearest];
}
await writeFile('public/data/route.json',JSON.stringify(route,null,2));
await writeFile('public/data/osm-main-tubes.geojson',JSON.stringify({type:'FeatureCollection',license:'ODbL-1.0',licenseUrl:'https://opendatacommons.org/licenses/odbl/1-0/',attribution:'© OpenStreetMap contributors',sourceTimestamp:raw.osm3s.timestamp_osm_base,features:tubes.map(t=>({type:'Feature',properties:{id:t.id,name:t.name,osmWayIds:t.wayIds,horizontalQuality:'community mapped',verticalQuality:'not supplied'},geometry:{type:'LineString',coordinates:t.coordinates.map(p=>[p.lon,p.lat])}}))}));
console.log(JSON.stringify({ways:tubes.map(t=>t.wayIds),mappedWestLengthKm:lengths.at(-1),points:tubes.map(t=>t.points.length)}));
