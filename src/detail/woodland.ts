import * as THREE from 'three';
import {seededRandom} from './geometry';
import type {SurfaceData} from './types';

export interface TreeRecord {x:number;z:number;height:number;mapped:boolean;id:number}
/** Scan conversion distributes trees across the whole woodland, without favouring its first polygon. */
export function woodlandTrees(data:SurfaceData):TreeRecord[]{
  const random=seededRandom(data.id.split('').reduce((n,c)=>n*31+c.charCodeAt(0),7)>>>0);
  const half=data.halfSize,spacing=14,side=Math.ceil(half*2/spacing),mask=new Uint8Array(side*side),blocked=new Uint8Array(side*side);
  const raster=(points:number[][],target:Uint8Array,value=1)=>{
    if(points.length<3)return;
    const minZ=Math.max(0,Math.floor((Math.min(...points.map(p=>p[1]))+half)/spacing)),maxZ=Math.min(side-1,Math.ceil((Math.max(...points.map(p=>p[1]))+half)/spacing));
    for(let row=minZ;row<=maxZ;row++){
      const z=-half+(row+.5)*spacing,xs:number[]=[];
      for(let i=0,j=points.length-1;i<points.length;j=i++){const a=points[i],b=points[j];if((a[1]>z)!==(b[1]>z))xs.push(a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]));}
      xs.sort((a,b)=>a-b);
      for(let i=0;i+1<xs.length;i+=2){const start=Math.max(0,Math.ceil((xs[i]+half)/spacing-.5)),end=Math.min(side-1,Math.floor((xs[i+1]+half)/spacing-.5));for(let col=start;col<=end;col++)target[row*side+col]=value;}
    }
  };
  const polygonMask=new Uint8Array(mask.length);
  for(const forest of data.forests){
    if(!forest.holes?.length){raster(forest.points,mask);continue;}
    polygonMask.fill(0);raster(forest.points,polygonMask);for(const hole of forest.holes)raster(hole,polygonMask,0);
    for(let i=0;i<mask.length;i++)mask[i]|=polygonMask[i];
  }
  // Roads and footprints clear vegetation; a spatial mask avoids a building scan for every tree.
  for(const b of data.buildings)raster(b.points,blocked);
  const block=(x:number,z:number,radius=0)=>{const col=Math.floor((x+half)/spacing),row=Math.floor((z+half)/spacing);for(let r=row-radius;r<=row+radius;r++)for(let c=col-radius;c<=col+radius;c++)if(r>=0&&r<side&&c>=0&&c<side)blocked[r*side+c]=1;};
  for(const b of data.buildings)for(const p of b.points)block(p[0],p[1]);
  for(const road of data.roads)for(let i=1;i<road.points.length;i++){const a=road.points[i-1],b=road.points[i],steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/7));for(let s=0;s<=steps;s++)block(a[0]+(b[0]-a[0])*s/steps,a[1]+(b[1]-a[1])*s/steps);}
  const result:TreeRecord[]=data.trees.filter(t=>Math.abs(t.point[0])<half&&Math.abs(t.point[1])<half).map(t=>({x:t.point[0],z:t.point[1],height:THREE.MathUtils.clamp(t.height||9+random()*7,3,28),mapped:true,id:t.id}));
  for(const t of result)block(t.x,t.z);
  for(let row=0;row<side;row++)for(let col=0;col<side;col++)if(mask[row*side+col]&&!blocked[row*side+col]){
    // Keep samples at classified cell centres; varying crowns break up the grid without crossing woodland boundaries.
    const interior=row>0&&row<side-1&&col>0&&col<side-1&&[-1,0,1].every(r=>[-1,0,1].every(c=>mask[(row+r)*side+col+c]&&!blocked[(row+r)*side+col+c]));
    const x=-half+(col+.5)*spacing+(interior?(random()-.5)*8:0),z=-half+(row+.5)*spacing+(interior?(random()-.5)*8:0);if(x>=half||z>=half)continue;
    result.push({x,z,height:16+random()*10,mapped:false,id:row*side+col});
  }
  return result;
}

/** Two crossed silhouettes keep a dense distant canopy inexpensive; nearby trees use solid meshes. */
export function treeSilhouette(){
  const width=64,height=128,pixels=new Uint8Array(width*height*4),random=seededRandom(571);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const t=y/(height-1),dx=Math.abs((x+.5)/width-.5)*2;
    const tier=(Math.sin(t*56)+Math.sin(t*107)*.3)*.035;
    const crown=t>.18&&dx<Math.max(0,(1-t)*1.12+tier),trunk=t<.3&&dx<.023;
    const i=(y*width+x)*4,shade=.42+random()*.22+(1-dx)*.16+x/width*.15;
    pixels[i]=Math.round(174*shade);pixels[i+1]=Math.round(201*shade);pixels[i+2]=Math.round(151*shade);pixels[i+3]=crown||trunk?255:0;
  }
  const texture=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}
