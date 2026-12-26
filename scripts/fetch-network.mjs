import {mkdir,readFile,writeFile} from 'node:fs/promises';
const path='data/raw/osm-access.json';
try { const data=JSON.parse(await readFile(path,'utf8')); console.log(`Using cached network: ${data.elements.length} ways`); }
catch {
  await mkdir('data/raw',{recursive:true});
  const query='[out:json][timeout:90];(way["tunnel"]["name"~"Ahrental|Ampass|Wolf|Mauls|Mules|Trens|Tulfes|Aicha|Aica|Padaster|Saxen|Rettung|Zufahrt|Erkund",i](46.72,11.28,47.33,11.79);way["tunnel"]["tunnel:name"~"Ahrental|Ampass|Wolf|Mauls|Mules|Trens|Tulfes|Aicha|Aica|Padaster|Saxen|Rettung|Zufahrt|Erkund",i](46.72,11.28,47.33,11.79););out geom;';
  let failure;
  for(const endpoint of ['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'])try{
    const response=await fetch(`${endpoint}?data=${encodeURIComponent(query)}`,{headers:{'User-Agent':'BrennerAtlas/0.6 (educational atlas; data preparation)'},signal:AbortSignal.timeout(110000)});
    if(!response.ok)throw Error(`HTTP ${response.status}`);
    const data=await response.json();if(data.remark||!data.elements?.length)throw Error(data.remark||'No mapped access routes');
    await writeFile(path,JSON.stringify(data));console.log(`Saved ${data.elements.length} ways`);failure=undefined;break;
  }catch(error){failure=error;console.error(String(error));}
  if(failure)throw failure;
}
