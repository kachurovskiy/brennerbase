import * as THREE from 'three';
import type {RouteData} from '../data/types';
import {TunnelAlignment} from './alignment';
import {NetworkLayout} from './network-layout';

/** A feathered window follows the projected, physically positioned underground route.
 * This accounts for oblique sight lines: a vertical map cutout alone misses buried tubes. */
export class TunnelReveal {
  private canvas=document.createElement('canvas');private context:CanvasRenderingContext2D;
  readonly texture:THREE.CanvasTexture;private paths:THREE.Vector3[][];
  private previous=new THREE.Matrix4();private matrix=new THREE.Matrix4();private projected=new THREE.Vector3();private enabled=false;
  constructor(route:RouteData,network?:NetworkLayout){
    this.canvas.width=512;this.canvas.height=512;this.context=this.canvas.getContext('2d')!;
    this.texture=new THREE.CanvasTexture(this.canvas);this.texture.minFilter=THREE.LinearFilter;this.texture.generateMipmaps=false;
    const alignment=new TunnelAlignment(route);
    this.paths=[Array.from({length:600},(_,i)=>alignment.point(i/599*alignment.west.length)),...(network?.bores||[]).map(b=>b.path.points)];
  }
  update(camera:THREE.PerspectiveCamera,enabled:boolean){
    if(!enabled&&!this.enabled)return;
    camera.updateMatrixWorld();const matrix=this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(this.previous.equals(matrix)&&enabled===this.enabled)return;
    this.previous.copy(matrix);this.enabled=enabled;const ctx=this.context;ctx.clearRect(0,0,512,512);
    if(enabled){
      ctx.strokeStyle='#ffffff';ctx.lineWidth=7;ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowColor='#ffffff';ctx.shadowBlur=15;
      ctx.beginPath();
      for(const points of this.paths){let drawing=false;for(const point of points){const p=this.projected.copy(point).applyMatrix4(matrix);if(p.z< -1||p.z>1||Math.abs(p.x)>2||Math.abs(p.y)>2){drawing=false;continue;}const x=(p.x*.5+.5)*512,y=(-p.y*.5+.5)*512;if(drawing)ctx.lineTo(x,y);else ctx.moveTo(x,y);drawing=true;}}
      ctx.stroke();ctx.shadowBlur=0;
    }
    this.texture.needsUpdate=true;
  }
  dispose(){this.texture.dispose();}
}
