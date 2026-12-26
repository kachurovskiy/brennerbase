import {readFile,writeFile,mkdir} from 'node:fs/promises';
const path='data/raw/world/osm-relations.json';
async function prepare(){
await mkdir('data/raw/world',{recursive:true});
try{const cached=JSON.parse(await readFile(path,'utf8'));if(cached.elements&&!cached.remark){console.log(`Cached relations: ${cached.elements.length}`);return;}}catch{}
const query='[out:json][timeout:180];(relation[type=multipolygon][landuse=forest](46.75,11.3,47.3102,11.7);relation[type=multipolygon][natural=wood](46.75,11.3,47.3102,11.7);relation[type=multipolygon][building](46.75,11.3,47.3102,11.7););out geom;';
const response=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:query}),signal:AbortSignal.timeout(210000),headers:{'User-Agent':'BrennerAtlas/0.5.1 (educational map preparation)'}});
if(!response.ok)throw new Error(`Overpass HTTP ${response.status}`);
const text=await response.text(),data=JSON.parse(text);if(!data.elements||data.remark)throw new Error(data.remark||'Incomplete relation response');
await writeFile(path,text);console.log(JSON.stringify({relations:data.elements.length,bytes:Buffer.byteLength(text),timestamp:data.osm3s.timestamp_osm_base}));
}
await prepare();
