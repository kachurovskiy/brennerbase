import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import proj4 from 'proj4';
import {fromUrl} from 'geotiff';
import {relationPolygons} from './osm-polygons.mjs';

const out='public/data/world',cache='data/raw/world';
await mkdir(out,{recursive:true});await mkdir(cache,{recursive:true});
const meta=JSON.parse(await readFile('public/data/terrain.json','utf8')),route=JSON.parse(await readFile('public/data/route.json','utf8'));
const projection='+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs',size=129,tileSize=4000;
const bounds={minX:-18000,maxX:18000,minZ:-34000,maxZ:38000};
const toGeo=(x,z)=>proj4(projection,'EPSG:4326',[meta.origin[0]+x,meta.origin[1]-z]);
const toWorld=p=>{const [e,n]=proj4('EPSG:4326',projection,[p.lon,p.lat]);return[e-meta.origin[0],meta.origin[1]-n];};
const exists=async p=>{try{await access(p);return true;}catch{return false;}};
async function download(url,file,kind){
  if(await exists(file))return;
  const response=await fetch(url,{signal:AbortSignal.timeout(90000),headers:{'User-Agent':'BrennerAtlas/0.5 (local educational terrain preparation)'}});
  if(!response.ok)throw new Error(`HTTP ${response.status}: ${url}`);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(kind==='image'&&(bytes[0]!==255||bytes[1]!==216))throw new Error(`Not JPEG: ${url}`);
  await writeFile(file,bytes);
}
function geoBox(b){
  const corners=[toGeo(b.minX,b.minZ),toGeo(b.maxX,b.minZ),toGeo(b.minX,b.maxZ),toGeo(b.maxX,b.maxZ)];
  const geo=[Math.min(...corners.map(p=>p[0])),Math.min(...corners.map(p=>p[1])),Math.max(...corners.map(p=>p[0])),Math.max(...corners.map(p=>p[1]))];
  return{geoBounds:geo,uvCorners:corners.map(([x,y])=>[(x-geo[0])/(geo[2]-geo[0]),(y-geo[1])/(geo[3]-geo[1])])};
}
function imageryUrl(geo,w,h){return'https://tiles.maps.eox.at/wms?'+new URLSearchParams({service:'WMS',request:'GetMap',version:'1.1.1',layers:'s2cloudless',styles:'',format:'image/jpeg',srs:'EPSG:4326',bbox:geo.join(','),width:String(w),height:String(h)});}

const rasters=[];
for(const lat of [46,47]){
  const path=`${cache}/dem-${lat}`,name=`Copernicus_DSM_COG_10_N${lat}_00_E011_00_DEM`;
  if(!(await exists(path+'.json'))){
    const url=`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`,tiff=await fromUrl(url,{allowFullFile:false}),im=await tiff.getImage();
    const origin=im.getOrigin(),resolution=im.getResolution(),left=Math.max(0,Math.floor((11.1-origin[0])/resolution[0])),right=Math.min(im.getWidth(),Math.ceil((11.85-origin[0])/resolution[0]));
    const data=await im.readRasters({window:[left,0,right,im.getHeight()],interleave:true});
    await writeFile(path+'.bin',Buffer.from(data.buffer,data.byteOffset,data.byteLength));
    await writeFile(path+'.json',JSON.stringify({lat,origin,resolution,left,width:right-left,height:im.getHeight(),url}));
  }
  const info=JSON.parse(await readFile(path+'.json','utf8')),bytes=await readFile(path+'.bin');
  rasters.push({...info,data:new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))});console.log(`DEM N${lat} ready`);
}
function elevation(x,z){
  const[lon,lat]=toGeo(x,z),r=rasters.find(t=>t.lat===Math.floor(lat));if(!r)throw new Error('DEM coverage');
  const px=(lon-r.origin[0])/r.resolution[0]-r.left-.5,py=(lat-r.origin[1])/r.resolution[1]-.5;
  const c=Math.max(0,Math.min(r.width-2,Math.floor(px))),row=Math.max(0,Math.min(r.height-2,Math.floor(py))),a=Math.max(0,Math.min(1,px-c)),b=Math.max(0,Math.min(1,py-row));
  const h=(r.data[row*r.width+c]*(1-a)+r.data[row*r.width+c+1]*a)*(1-b)+(r.data[(row+1)*r.width+c]*(1-a)+r.data[(row+1)*r.width+c+1]*a)*b;
  if(!Number.isFinite(h)||h<100||h>4500)throw new Error(`Invalid DEM ${h}`);return Math.round(h);
}
const tiles=[];
for(let row=0;row<18;row++)for(let col=0;col<9;col++){
  const minX=bounds.minX+col*tileSize,minZ=bounds.minZ+row*tileSize,b={minX,maxX:minX+tileSize,minZ,maxZ:minZ+tileSize};
  const id=`${col}-${row}`,center={x:(minX+2000)/1000,z:(minZ+2000)/1000},geo=geoBox(b),heights=Buffer.alloc(size*size*2);
  for(let r=0;r<size;r++)for(let c=0;c<size;c++)heights.writeUInt16LE(elevation(minX+c*tileSize/(size-1),minZ+r*tileSize/(size-1)),(r*size+c)*2);
  await writeFile(`${out}/${id}.bin`,heights);tiles.push({id,col,row,center,bounds:b,...geo,terrain:`${id}.bin`,image:`${id}.jpg`,context:`${id}.json`});
}
const overview=geoBox({minX:meta.bounds.minX,maxX:meta.bounds.maxX,minZ:-meta.bounds.maxY,maxZ:-meta.bounds.minY});
await download(imageryUrl(overview.geoBounds,2048,4096),`${out}/overview.jpg`,'image');console.log('Regional satellite imagery ready');
let next=0;await Promise.all(Array.from({length:3},async()=>{while(next<tiles.length){const tile=tiles[next++];await download(imageryUrl(tile.geoBounds,512,512),`${out}/${tile.image}`,'image');if(next%18===0)console.log(`Imagery ${next}/${tiles.length}`);}}));

// Fetch the corridor in seven bounded latitude strips; cache responses before preparation.
const elements=new Map();let timestamps=[];
for(let strip=0;strip<7;strip++){
  const south=46.75+strip*.08,north=south+.0802,path=`${cache}/osm-${strip}.json`;
  if(!(await exists(path))){
    const box=`(${south},11.30,${north},11.70)`,query=`[out:json][timeout:120];(way[building]${box};way[landuse=forest]${box};way[natural=wood]${box};node[natural=tree]${box};way[highway]${box};way[waterway]${box};way[railway]${box};);out geom;`;
    const url='https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query);
    await download(url,path,'json');
  }
  const data=JSON.parse(await readFile(path,'utf8'));if(data.remark||!data.elements)throw new Error(data.remark||'OSM response is incomplete');
  data.elements.forEach(e=>elements.set(e.type+e.id,e));timestamps.push(data.osm3s.timestamp_osm_base);console.log(`OSM strip ${strip+1}/7: ${data.elements.length} features`);
}
// Fetch once (cached on subsequent preparations); include woodlands and courtyard buildings stored as relations.
await import('./fetch-world-relations.mjs');
const relations=JSON.parse(await readFile(`${cache}/osm-relations.json`,'utf8'));
timestamps.push(relations.osm3s.timestamp_osm_base);
const assembled=relations.elements.flatMap(relation=>relationPolygons(relation).map(p=>({...p,relation}))),memberWays=new Set(assembled.flatMap(p=>p.wayIds));
for(const polygon of assembled)elements.set(`relation-${polygon.relation.id}-${elements.size}`,{...polygon.relation,geometry:polygon.points,holes:polygon.holes});
const records=[];
for(const item of elements.values()){
  const tags=item.tags||{};
  if(item.type==='way'&&memberWays.has(item.id)&&(tags.building||tags.landuse==='forest'||tags.natural==='wood'))continue;
  if(item.type==='node'&&tags.natural==='tree'){records.push({kind:'tree',id:item.id,point:toWorld(item),height:parseFloat(tags.height)||null});continue;}
  if(!item.geometry)continue;const points=item.geometry.filter(p=>p.lon!==undefined).map(toWorld);if(points.length<2)continue;
  const holes=item.holes?.map(ring=>ring.map(toWorld)),osmType=item.type==='relation'?'relation':'way';
  const box={minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),minZ:Math.min(...points.map(p=>p[1])),maxZ:Math.max(...points.map(p=>p[1]))};
  if(tags.building&&points.length>=4&&Math.hypot(points[0][0]-points.at(-1)[0],points[0][1]-points.at(-1)[1])<1){
    const explicit=parseFloat(tags.height),levels=parseFloat(tags['building:levels']);
    const height=Number.isFinite(explicit)?(tags.height.includes('ft')?explicit*.3048:explicit):Number.isFinite(levels)?levels*3:['garage','garages','shed'].includes(tags.building)?3:tags.building==='roof'?4:8;
    records.push({kind:'building',id:item.id,...(osmType==='relation'?{osmType,holes}:{}),name:tags.name||null,type:tags.building,height:Math.max(2,Math.min(100,height)),heightSource:Number.isFinite(explicit)?'OSM height tag':Number.isFinite(levels)?'estimated from mapped storeys':'illustrative default',roofShape:tags['roof:shape']||null,points,box});
  }else if(tags.landuse==='forest'||tags.natural==='wood')records.push({kind:'forest',id:item.id,points,holes,osmType,box});
  else if((tags.highway||tags.railway||tags.waterway)&&tags.tunnel!=='yes')records.push({kind:'road',id:item.id,type:tags.waterway?'water':tags.railway?'rail':tags.highway,points,box});
}
const counts={buildings:0,mappedTrees:0,forestPolygons:0,roads:0};
for(const tile of tiles){
  const b=tile.bounds,cx=tile.center.x*1000,cz=tile.center.z*1000,local=p=>[+(p[0]-cx).toFixed(2),+(p[1]-cz).toFixed(2)],inside=p=>p[0]>=b.minX&&p[0]<b.maxX&&p[1]>=b.minZ&&p[1]<b.maxZ;
  const buildings=[],trees=[],forests=[],roads=[];
  for(const item of records){
    if(item.kind==='tree'){if(inside(item.point))trees.push({id:item.id,point:local(item.point),height:item.height});continue;}
    if(item.box.maxX<b.minX||item.box.minX>b.maxX||item.box.maxZ<b.minZ||item.box.minZ>b.maxZ)continue;
    if(item.kind==='building'){
      const center=[(item.box.minX+item.box.maxX)/2,(item.box.minZ+item.box.maxZ)/2];if(!inside(center))continue;
      const{box,kind,...record}=item;buildings.push({...record,points:item.points.map(local),...(item.holes?{holes:item.holes.map(ring=>ring.map(local))}:{})});
    }else if(item.kind==='forest')forests.push({id:item.id,points:item.points.map(local),...(item.holes?{osmType:item.osmType,holes:item.holes.map(ring=>ring.map(local))}:{})});
    else {
      // Clip individual segments, preserving roads that cross a tile without a node inside it.
      for(let i=1;i<item.points.length;i++){
        const a=item.points[i-1],d=[item.points[i][0]-a[0],item.points[i][1]-a[1]];let low=0,high=1,valid=true;
        for(const[p,q]of [[-d[0],a[0]-b.minX],[d[0],b.maxX-a[0]],[-d[1],a[1]-b.minZ],[d[1],b.maxZ-a[1]]]){if(p===0){if(q<0)valid=false;}else if(p<0)low=Math.max(low,q/p);else high=Math.min(high,q/p);}
        if(valid&&low<high)roads.push({id:item.id,kind:item.type,points:[local([a[0]+d[0]*low,a[1]+d[1]*low]),local([a[0]+d[0]*high,a[1]+d[1]*high])]});
      }
    }
  }
  const place=route.landmarks.reduce((a,b)=>Math.hypot(a.x-tile.center.x,a.z-tile.center.z)<Math.hypot(b.x-tile.center.x,b.z-tile.center.z)?a:b);
  tile.name=place.name;tile.buildings=buildings.length;tile.mappedTrees=trees.length;tile.forestPolygons=forests.length;
  await writeFile(`${out}/${tile.context}`,JSON.stringify({id:tile.id,name:place.name,size,halfSize:2000,baseElevation:elevation(cx,cz),globalCenter:tile.center,buildings,trees,forests,roads,accuracy:'OSM footprints and tree positions; illustrative heights, architecture and woodland distribution.',license:'ODbL-1.0',osmTimestamps:timestamps}));
  counts.buildings+=buildings.length;counts.mappedTrees+=trees.length;counts.forestPolygons+=forests.length;counts.roads+=roads.length;
}
const places=JSON.parse(await readFile('public/data/context/manifest.json','utf8')).map(p=>({id:p.id,name:p.name,center:p.globalCenter}));
await writeFile(`${out}/manifest.json`,JSON.stringify({version:1,preparedAt:new Date().toISOString(),tileSizeM:tileSize,size,bounds,origin:meta.origin,verticalCrs:'EGM2008',spacingM:31.25,overview:{image:'overview.jpg',...overview},tiles,places,counts,osmBounds:[46.75,11.3,47.3102,11.7],osmTimestamps:timestamps,sources:{terrain:rasters.map(r=>r.url),imagery:{layer:'s2cloudless',service:'https://tiles.maps.eox.at/wms',license:'CC-BY-4.0',licenseUrl:'https://cloudless.eox.at/license-non-commercial',attribution:'EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)'},context:'https://www.openstreetmap.org/copyright'}},null,2));
console.log(`Prepared ${tiles.length} terrain/imagery cells. ${JSON.stringify(counts)}`);
