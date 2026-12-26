import { mkdir,readFile,writeFile } from 'node:fs/promises';
const sites=[
  {id:'innsbruck',name:'Sill Gorge / Innsbruck',lat:47.24752,lon:11.4042},
  {id:'ahrental',name:'Ahrental / Patsch',lat:47.1985,lon:11.4078},
  {id:'st-jodok',name:'St. Jodok am Brenner',lat:47.0628,lon:11.5060},
  {id:'brenner',name:'Brenner / Brennero',lat:47.0010,lon:11.5066},
  {id:'mules',name:'Mauls / Mules',lat:46.8575,lon:11.5190},
  {id:'fortezza',name:'Fortezza / Franzensfeste',lat:46.7915,lon:11.6064},
];
await mkdir('data/raw/context',{recursive:true});
for(const site of sites){
  const path=`data/raw/context/${site.id}.json`;
  try{const cached=JSON.parse(await readFile(path,'utf8'));if(cached.elements){console.log(`${site.id}: cached ${cached.elements.length} elements`);continue;}}catch{}
  const around=`(around:1300,${site.lat},${site.lon})`;
  const query=`[out:json][timeout:60];(way["building"]${around};way["landuse"="forest"]${around};way["natural"="wood"]${around};node["natural"="tree"]${around};way["highway"]${around};way["waterway"]${around};way["railway"]${around};);out geom;`;
  const response=await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`,{
    headers:{'User-Agent':'BrennerAtlas/0.2 (educational visualization; local dataset preparation)'},signal:AbortSignal.timeout(90000)});
  if(!response.ok)throw new Error(`OSM ${site.id}: HTTP ${response.status}; stopping without retrying.`);
  const data=await response.json();if(data.remark||!data.elements)throw new Error(data.remark||'No elements');
  await writeFile(path,JSON.stringify({...data,site}));console.log(`${site.id}: ${data.elements.length} elements`);
}
await writeFile('data/raw/context/sites.json',JSON.stringify(sites,null,2));
