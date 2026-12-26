import { readFile,mkdir,writeFile } from 'node:fs/promises';
const meta=JSON.parse(await readFile('public/data/terrain.json','utf8'));
const route=JSON.parse(await readFile('public/data/route.json','utf8'));
const bytes=await readFile('public/data/terrain.bin');
const project=(c,r,h)=>[500+(c/192-.5)*430+(r/384-.5)*300,310+(r/384-.5)*280-(c/192-.5)*130-h*.028];
let cells='';
for(let r=0;r<meta.height-4;r+=4)for(let c=meta.width-5;c>=0;c-=4){
  const coords=[[c,r],[c+4,r],[c+4,r+4],[c,r+4]];let sum=0;
  const points=coords.map(([x,y])=>{const h=bytes.readUInt16LE((y*meta.width+x)*2);sum+=h;return project(x,y,h).map(v=>v.toFixed(1)).join(',');});
  const light=24+(sum/4)/3500*31;cells+=`<polygon points="${points.join(' ')}" fill="hsl(160 13% ${light.toFixed(1)}%)"/>`;
}
const routePath=route.main.map(p=>{
  const c=(p.x*1000-meta.bounds.minX)/(meta.bounds.maxX-meta.bounds.minX)*192;
  const r=(p.z*1000+meta.bounds.maxY)/(meta.bounds.maxY-meta.bounds.minY)*384;
  return project(c,r,790).map(v=>v.toFixed(1)).join(',');
}).join(' ');
await mkdir('public/images',{recursive:true});
await writeFile('public/images/terrain-poster.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 620"><title>Brenner terrain, static preview</title><desc>Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. Route: © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright. Route heights are illustrative.</desc>${cells}<polyline points="${routePath}" fill="none" stroke="#65dce5" stroke-width="2.5" stroke-dasharray="5 5"/><text x="500" y="525" fill="#a3b7b7" text-anchor="middle" font-family="Arial" font-size="12" letter-spacing="3">THE BRENNER CORRIDOR</text><text x="500" y="550" fill="#a3b7b7" text-anchor="middle" font-family="Arial" font-size="10">Terrain: Copernicus · Route: © OpenStreetMap contributors (ODbL)</text></svg>`);
