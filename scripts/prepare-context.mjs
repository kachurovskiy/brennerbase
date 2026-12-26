import {readFile,writeFile,mkdir} from 'node:fs/promises';
import proj4 from 'proj4';
import {fromUrl} from 'geotiff';
const sites=JSON.parse(await readFile('data/raw/context/sites.json','utf8'));
const terrain=JSON.parse(await readFile('public/data/terrain.json','utf8'));
const projection='+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const tiles=[];
for(const lat of [46,47]){
  const name=`Copernicus_DSM_COG_10_N${lat}_00_E011_00_DEM`,url=`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`;
  const tiff=await fromUrl(url,{allowFullFile:false}),im=await tiff.getImage();
  const origin=im.getOrigin(),resolution=im.getResolution();
  const left=Math.max(0,Math.floor((11.25-origin[0])/resolution[0])),right=Math.min(im.getWidth(),Math.ceil((11.8-origin[0])/resolution[0]));
  const data=await im.readRasters({window:[left,0,right,im.getHeight()],interleave:true});
  tiles.push({lat,data,origin,resolution,left,width:right-left,height:im.getHeight()});console.log(`Read context raster N${lat}`);
}
function elevation(e,n){
  const [lon,lat]=proj4(projection,'EPSG:4326',[e,n]);const t=tiles.find(t=>t.lat===Math.floor(lat));
  if(!t)throw new Error('Missing context tile');
  const px=(lon-t.origin[0])/t.resolution[0]-t.left,py=(lat-t.origin[1])/t.resolution[1];
  const x=Math.max(0,Math.min(t.width-2,Math.floor(px))),y=Math.max(0,Math.min(t.height-2,Math.floor(py)));
  const a=Math.max(0,Math.min(1,px-x)),b=Math.max(0,Math.min(1,py-y));
  return Math.round((t.data[y*t.width+x]*(1-a)+t.data[y*t.width+x+1]*a)*(1-b)+(t.data[(y+1)*t.width+x]*(1-a)+t.data[(y+1)*t.width+x+1]*a)*b);
}
await mkdir('public/data/context',{recursive:true});
const manifest=[];
for(const site of sites){
  const raw=JSON.parse(await readFile(`data/raw/context/${site.id}.json`,'utf8'));
  const center=proj4('EPSG:4326',projection,[site.lon,site.lat]);
  const toLocal=p=>{const [e,n]=proj4('EPSG:4326',projection,[p.lon,p.lat]);return[+((e-center[0])).toFixed(2),+(-(n-center[1])).toFixed(2)];};
  const buildings=[],roads=[],forests=[],trees=[];
  for(const item of raw.elements){
    const tags=item.tags||{};
    if(item.type==='node'&&tags.natural==='tree'){trees.push({id:item.id,point:toLocal(item),height:parseFloat(tags.height)||null});continue;}
    if(!item.geometry)continue;
    const points=item.geometry.filter(p=>p.lon!==undefined).map(toLocal);if(points.length<2)continue;
    if(tags.building&&points.length>=4&&points.every(p=>Math.abs(p[0])<1450&&Math.abs(p[1])<1450)){
      const last=points.at(-1),first=points[0];if(Math.hypot(last[0]-first[0],last[1]-first[1])>1)continue;
      const explicit=parseFloat(tags.height),levels=parseFloat(tags['building:levels']);
      const h=Number.isFinite(explicit)?(tags.height.includes('ft')?explicit*.3048:explicit):Number.isFinite(levels)?levels*3:tags.building==='garage'?3:8;
      buildings.push({id:item.id,name:tags.name||null,type:tags.building,height:Math.max(2,Math.min(100,h)),heightSource:Number.isFinite(explicit)?'OSM height tag':Number.isFinite(levels)?'estimated from mapped storeys':'illustrative default',points});
    }else if(tags.landuse==='forest'||tags.natural==='wood')forests.push({id:item.id,points});
    else if((tags.highway||tags.railway||tags.waterway)&&tags.tunnel!=='yes'){
      const kind=tags.waterway?'water':tags.railway?'rail':tags.highway;
      let segment=[];const flush=()=>{if(segment.length>1)roads.push({id:item.id,kind,points:segment});segment=[];};
      for(const p of points){if(Math.abs(p[0])<1400&&Math.abs(p[1])<1400)segment.push(p);else flush();}flush();
    }
  }
  const size=129,halfSize=1400,bytes=Buffer.alloc(size*size*2);let min=Infinity,max=-Infinity;
  for(let r=0;r<size;r++)for(let c=0;c<size;c++){
    const h=elevation(center[0]-halfSize+c/(size-1)*halfSize*2,center[1]+halfSize-r/(size-1)*halfSize*2);
    bytes.writeUInt16LE(h,(r*size+c)*2);min=Math.min(min,h);max=Math.max(max,h);
  }
  const data={...site,center,globalCenter:{x:(center[0]-terrain.origin[0])/1000,z:-(center[1]-terrain.origin[1])/1000},
    size,halfSize,baseElevation:elevation(...center),min,max,buildings,roads,forests,trees,
    osmTimestamp:raw.osm3s.timestamp_osm_base,license:'ODbL-1.0',licenseUrl:'https://opendatacommons.org/licenses/odbl/1-0/',attribution:'© OpenStreetMap contributors',
    horizontalCrs:'EPSG:32632',coordinates:'Metres relative to center; +x east, +z south. Center is UTM easting,northing.',
    terrain:{file:`${site.id}.bin`,format:'uint16-le',rowOrder:'north-to-south',units:'metres',verticalCrs:'EGM2008 (EPSG:3855)',source:'Copernicus GLO-30, AWS 2021 release',notice:'../NOTICE.md'},
    accuracy:'Footprints and mapped tree locations from OSM. Building volumes, roofs, default tree heights, and woodland tree distribution are illustrative. Terrain: Copernicus GLO-30 EGM2008, approximately 30 m source spacing, sampled to a 21.875 m display grid.'};
  await writeFile(`public/data/context/${site.id}.json`,JSON.stringify(data));await writeFile(`public/data/context/${site.id}.bin`,bytes);
  manifest.push({id:site.id,name:site.name,globalCenter:data.globalCenter,data:`${site.id}.json`,terrain:`${site.id}.bin`,osmTimestamp:data.osmTimestamp,license:data.license,licenseUrl:data.licenseUrl,buildings:buildings.length,mappedTrees:trees.length,forestPolygons:forests.length,roads:roads.length,terrainBytes:bytes.length});
  console.log(manifest.at(-1));
}
await writeFile('public/data/context/manifest.json',JSON.stringify(manifest,null,2));
