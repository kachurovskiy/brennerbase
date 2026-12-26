import {readFile,writeFile} from 'node:fs/promises';
const route=JSON.parse(await readFile('public/data/route.json','utf8')),width=512,height=1024,bytes=Buffer.alloc(width*height);
const points=route.main,segments=[];
for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;segments.push({a,dx,dz,length:dx*dx+dz*dz});}
for(let r=0;r<height;r++)for(let c=0;c<width;c++){
  const x=-18+(c+.5)/width*36,z=-34+(r+.5)/height*72;let distance=1;
  for(const s of segments){const t=Math.max(0,Math.min(1,((x-s.a.x)*s.dx+(z-s.a.z)*s.dz)/s.length));distance=Math.min(distance,Math.hypot(x-s.a.x-t*s.dx,z-s.a.z-t*s.dz));}
  bytes[r*width+c]=Math.round(distance*255);
}
await writeFile('public/data/world/tunnel-mask.bin',bytes);console.log(`Prepared ${width} x ${height} route distance mask`);
