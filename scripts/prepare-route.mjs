import proj4 from 'proj4';
import { readFile, writeFile } from 'node:fs/promises';

const terrain = JSON.parse(await readFile('public/data/terrain.json', 'utf8'));
const projection = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const local = ([lon, lat]) => {
  const [x,y] = proj4('EPSG:4326', projection, [lon,lat]);
  return { x: +( (x-terrain.origin[0])/1000).toFixed(5), z: +(-(y-terrain.origin[1])/1000).toFixed(5) };
};
// Deliberately coarse illustrative control points. NOT a digitized or surveyed alignment.
// They organize the explanation geographically; no engineering measurements may be derived.
const controls = [[11.407,47.252],[11.424,47.225],[11.451,47.19],[11.469,47.149],
  [11.497,47.103],[11.520,47.060],[11.536,47.019],[11.548,46.979],
  [11.548,46.934],[11.554,46.891],[11.571,46.850],[11.603,46.798]];
const landmarks = [
  {id:'innsbruck', name:'Innsbruck', subtitle:'The northern gateway', category:'NORTHERN PORTAL', country:'Austria', coord:controls[0], position:0,
    description:'The base tunnel begins near the Sill Gorge, south of Innsbruck. Its connection to the existing Inn Valley bypass extends the underground rail link to 64 km.'},
  {id:'ahrental', name:'Ahrental', subtitle:'Access from the valley', category:'ACCESS TUNNEL', country:'Austria', coord:controls[2], position:0.14,
    description:'Lateral access tunnels connect the surface with the works underground. Ahrental is one of the project’s four principal access locations.'},
  {id:'st-jodok', name:'St. Jodok', subtitle:'A refuge inside the mountain', category:'EMERGENCY STOP', country:'Austria', coord:controls[5], position:0.43,
    description:'St. Jodok is one of three emergency-stop locations in the tunnel system. A crossover also allows trains to move between the main tubes.'},
  {id:'brenner', name:'Brenner / Brennero', subtitle:'Beneath the Alpine divide', category:'ACROSS THE ALPS', country:'Austria / Italy', coord:controls[7], position:0.60,
    description:'The railway passes beneath the Alpine divide. The official project overview gives the tunnel’s highest point as 790 m above sea level, well below the Brenner Pass.'},
  {id:'mules', name:'Mauls / Mules', subtitle:'The southern access', category:'ACCESS TUNNEL', country:'Italy', coord:controls[10], position:0.88,
    description:'The access at Mules connects the surface to the underground system on the Italian side. Access tunnels support construction, transport, and logistics.'},
  {id:'fortezza', name:'Fortezza / Franzensfeste', subtitle:'The southern gateway', category:'SOUTHERN PORTAL', country:'Italy', coord:controls[11], position:1,
    description:'At Fortezza, the new route meets the railway through the Isarco Valley. The base tunnel between Innsbruck and Fortezza is 55 km long.'},
];
const data = {
  quality:'Illustrative horizontal alignment and tunnel heights. This is not engineering geometry.',
  displayHeightM:790,
  heightExplanation:"Illustrative sloping rail profile: approximately 600 m near the Sill Gorge, 790 m at the Alpine divide, and 745 m near Fortezza, with tube axes 2.3 m above rail level. Only the 790 m summit is taken from the BBT overview; portal elevations, interpolation and axis offset are modeling assumptions. No verified vertical alignment or engineering-datum conversion is supplied.",
  source:'https://www.bbt-se.com/en/brenner-base-tunnel/project-overview/',
  sourcePlan:'https://www.bbt-se.com/fileadmin/userdaten/BBT_SE/MEDIEN/Broschueren/Depilant_Pdf/Web_BBT_Folder_Trassenplan.pdf',
  method:'Original coarse educational sketch organized around project locations. Not traced from a map and not derived from OSM. Coordinates and branch junctions are approximate.',
  main:controls.map(local),
  branches:[
    {id:'ahrental-access',name:'Ahrental access',points:[[11.406,47.199],controls[2]].map(local)},
    {id:'wolf-access',name:'Wolf access',points:[[11.501,47.079],[11.512,47.071],controls[5]].map(local)},
    {id:'mules-access',name:'Mules access',points:[[11.520,46.857],[11.549,46.853],controls[10]].map(local)},
    {id:'ampass-access',name:'Ampass / Tulfes connection (schematic)',points:[controls[1],[11.469,47.239],[11.517,47.250]].map(local)},
  ],
  landmarks:landmarks.map(({coord,...item})=>({...item,...local(coord)})),
};
const cumulative=[0];
for(let i=1;i<data.main.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(data.main[i].x-data.main[i-1].x,data.main[i].z-data.main[i-1].z));
for(const landmark of data.landmarks){
  const index=data.main.findIndex(p=>p.x===landmark.x&&p.z===landmark.z);
  landmark.position=cumulative[index]/cumulative.at(-1);
}
await writeFile('public/data/route.json', JSON.stringify(data,null,2));
console.log(`Prepared illustrative corridor: ${data.main.length} control points, ${landmarks.length} landmarks`);
