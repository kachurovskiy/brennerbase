import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {FlightPath} from '../flight/path';
import type {Point,RouteData,TerrainMeta} from '../data/types';

export interface NavigationSnapshot {pose:number[];progress:number;playing:boolean;direction:number;speed:number;range:number}
/** One perspective camera, shared by orbiting, close inspection and continuous flight. Units: km. */
export class Navigation {
  readonly camera=new THREE.PerspectiveCamera(52,1,.00004,220);
  readonly controls:OrbitControls;
  readonly path:FlightPath;
  playing=false;direction=1;speed=.6;progress=.55;
  private keys=new Set<string>();private events=new AbortController();private lastTime=0;
  private drag?:{x:number;y:number;id:number};
  private transition?:{from:THREE.Vector3;to:THREE.Vector3;fromTarget:THREE.Vector3;target:THREE.Vector3;elapsed:number};
  private followHeight=1.2;private followDistance=1;
  constructor(private canvas:HTMLCanvasElement,route:RouteData,private meta:TerrainMeta,private ground:(p:Point)=>number,private wake:()=>void){
    this.path=new FlightPath(route.main);
    const options={signal:this.events.signal};
    // Capture right drag before OrbitControls; left drag orbits, middle drag pans.
    canvas.addEventListener('pointerdown',e=>{
      this.pause();this.transition=undefined;canvas.focus({preventScroll:true});
      if(e.button===2){e.stopImmediatePropagation();this.drag={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);}
    },options);
    canvas.addEventListener('pointermove',e=>{if(!this.drag||e.pointerId!==this.drag.id)return;e.stopImmediatePropagation();this.look((e.clientX-this.drag.x)*-.004,(e.clientY-this.drag.y)*.004);this.drag.x=e.clientX;this.drag.y=e.clientY;},options);
    const release=(e:PointerEvent)=>{if(this.drag?.id===e.pointerId){this.drag=undefined;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}};
    canvas.addEventListener('pointerup',release,options);canvas.addEventListener('pointercancel',release,options);
    canvas.addEventListener('contextmenu',e=>e.preventDefault(),options);
    this.controls=new OrbitControls(this.camera,canvas);
    this.controls.enableDamping=true;this.controls.dampingFactor=.16;
    this.controls.minDistance=.0008;this.controls.maxDistance=140;
    this.controls.minPolarAngle=.01;this.controls.maxPolarAngle=Math.PI-.01;
    this.controls.zoomSpeed=.8;this.controls.screenSpacePanning=true;
    this.controls.mouseButtons.MIDDLE=THREE.MOUSE.PAN;
    this.controls.addEventListener('change',()=>this.wake());
    canvas.addEventListener('wheel',()=>{this.pause();this.transition=undefined;this.wake();},options);
    canvas.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyJ','KeyL','KeyI','KeyK','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(e.code)){e.preventDefault();this.hold(e.code,true);}
      else if(e.code==='Space'){e.preventDefault();if(!e.repeat)this.toggleFollow();}
      else if(e.code==='Home'||e.code==='End'){e.preventDefault();this.seek(e.code==='Home'?0:1);}
    },options);
    window.addEventListener('keydown',e=>{if(e.code==='Escape'){this.pause();this.keys.clear();this.transition=undefined;}},options);
    window.addEventListener('keyup',e=>this.hold(e.code,false),options);
    const clear=()=>{this.keys.clear();this.drag=undefined;this.lastTime=0;};
    window.addEventListener('blur',()=>{clear();this.pause();},options);
    canvas.addEventListener('blur',clear,options);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();this.pause();}},options);
    this.reset(false);
  }
  private look(yaw:number,pitch:number){
    const offset=this.controls.target.clone().sub(this.camera.position),s=new THREE.Spherical().setFromVector3(offset);
    s.theta+=yaw;s.phi=THREE.MathUtils.clamp(s.phi+pitch,.02,Math.PI-.02);
    this.controls.target.copy(this.camera.position).add(new THREE.Vector3().setFromSpherical(s));this.controls.update();this.wake();
  }
  hold(code:string,down:boolean){if(down){this.pause();this.transition=undefined;this.keys.add(code);}else this.keys.delete(code);this.wake();}
  pause(){if(this.playing)this.lastTime=0;this.playing=false;this.wake();}
  frame(target:THREE.Vector3,range:number,animate=true){
    this.pause();this.keys.clear();
    const offset=this.camera.position.clone().sub(this.controls.target).normalize();
    if(offset.y<.15)offset.set(.65,.65,.7).normalize();
    const to=target.clone().addScaledVector(offset,range);
    if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)this.transition={from:this.camera.position.clone(),to,fromTarget:this.controls.target.clone(),target:target.clone(),elapsed:0};
    else {this.transition=undefined;this.camera.position.copy(to);this.controls.target.copy(target);this.controls.update();}
    this.wake();
  }
  reset(animate=true){
    const target=new THREE.Vector3(0,.79,1),portrait=this.camera.aspect<1;
    const range=Math.min(138,78*Math.max(1,.76/this.camera.aspect)),direction=(portrait?new THREE.Vector3(14,78,78):new THREE.Vector3(44,42.21,50)).normalize(),to=target.clone().addScaledVector(direction,range);
    this.frame(target,range,animate);if(this.transition)this.transition.to.copy(to);else {this.camera.position.copy(to);this.controls.update();}this.progress=.55;
  }
  seek(fraction:number){
    this.progress=THREE.MathUtils.clamp(fraction,0,1);const p=this.path.at(this.progress);
    const currentGround=this.ground(this.controls.target),underground=this.controls.target.y<currentGround-.06&&this.range<.8;
    this.frame(new THREE.Vector3(p.x,underground?.79:this.ground(p),p.z),THREE.MathUtils.clamp(this.range,.07,2.4));
  }
  toggleFollow(){
    if(this.playing){this.pause();return;}
    this.transition=undefined;this.progress=this.path.nearest(this.controls.target);
    if(this.progress>=.999)this.direction=-1;else if(this.progress<=.001)this.direction=1;
    this.followHeight=THREE.MathUtils.clamp(this.camera.position.y-this.ground(this.camera.position),.25,2.5);
    this.followDistance=THREE.MathUtils.clamp(this.range*.55,.35,1.8);
    const p=this.path.at(this.progress),heading=this.path.heading(this.progress,this.direction),target=new THREE.Vector3(p.x,this.ground(p),p.z);
    const to=target.clone().add(new THREE.Vector3(-Math.sin(heading)*this.followDistance,this.followHeight,-Math.cos(heading)*this.followDistance));to.y=Math.max(to.y,this.ground(to)+.12);
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)this.transition={from:this.camera.position.clone(),to,fromTarget:this.controls.target.clone(),target,elapsed:0};
    else {this.camera.position.copy(to);this.controls.target.copy(target);this.controls.update();}
    this.playing=true;this.lastTime=0;this.wake();
  }
  reverse(){this.direction*=-1;this.wake();}
  zoom(factor:number){this.pause();this.transition=undefined;const offset=this.camera.position.clone().sub(this.controls.target);offset.setLength(THREE.MathUtils.clamp(offset.length()/factor,.0008,140));this.camera.position.copy(this.controls.target).add(offset);this.controls.update();this.wake();}
  get range(){return this.camera.position.distanceTo(this.controls.target);}
  updateClipping(surfaceDistance:number,tunnelDistance:number){
    // A centimetre-scale near plane at regional distances wastes depth precision.
    const near=THREE.MathUtils.clamp(Math.min(this.range*.003,surfaceDistance*.04,tunnelDistance*.02),.00002,.2);
    if(Math.abs(this.camera.near-near)>near*.01){this.camera.near=near;this.camera.updateProjectionMatrix();}
  }
  update(time:number){
    if(document.querySelector('dialog[open]')){this.playing=false;this.keys.clear();this.lastTime=0;return false;}
    const elapsed=this.lastTime?Math.max(0,(time-this.lastTime)/1000):0,dt=Math.min(.05,elapsed);this.lastTime=time;
    let active=false;
    if(this.transition){
      const t=this.transition;t.elapsed+=Math.min(.5,elapsed);const fraction=Math.min(1,t.elapsed/.9),ease=1-(1-fraction)**3;
      this.camera.position.lerpVectors(t.from,t.to,ease);this.controls.target.lerpVectors(t.fromTarget,t.target,ease);
      if(fraction===1)this.transition=undefined;active=true;
    }else if(this.playing){
      this.progress=this.path.advance(this.progress,this.speed*this.direction*dt);
      const p=this.path.at(this.progress),heading=this.path.heading(this.progress,this.direction),h=this.ground(p),blend=1-Math.exp(-4*dt);
      const target=new THREE.Vector3(p.x,h,p.z);
      const position=target.clone().add(new THREE.Vector3(-Math.sin(heading)*this.followDistance,this.followHeight,-Math.cos(heading)*this.followDistance));
      position.y=Math.max(position.y,this.ground(position)+.12);
      const step=position.clone().sub(this.camera.position).multiplyScalar(blend);
      step.clampLength(0,this.speed*1.5*dt);this.camera.position.add(step);this.controls.target.lerp(target,blend);
      this.camera.position.y=Math.max(this.camera.position.y,this.ground(this.camera.position)+.12);
      if((this.direction===1?this.progress===1:this.progress===0)&&this.camera.position.distanceTo(position)<.0001){this.playing=false;this.camera.position.copy(position);this.controls.target.copy(target);}
      active=true;
    }else if(this.keys.size){
      const pressed=(...codes:string[])=>codes.some(c=>this.keys.has(c))?1:0;
      const forward=this.controls.target.clone().sub(this.camera.position);forward.y=0;forward.normalize();
      const right=new THREE.Vector3(-forward.z,0,forward.x);
      const move=forward.multiplyScalar(pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown')).addScaledVector(right,pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft'));
      move.y=pressed('KeyE')-pressed('KeyQ');if(move.lengthSq()>1)move.normalize();
      move.multiplyScalar(THREE.MathUtils.clamp(this.range*.65,.001,8)*dt*(pressed('ShiftLeft','ShiftRight')?3:1));
      this.camera.position.add(move);this.controls.target.add(move);
      this.look((pressed('KeyJ')-pressed('KeyL'))*dt,(pressed('KeyK')-pressed('KeyI'))*dt);
      active=true;
    }
    const {bounds}=this.meta;
    const clamped=this.camera.position.clone();clamped.x=THREE.MathUtils.clamp(clamped.x,bounds.minX/1000-60,bounds.maxX/1000+60);clamped.z=THREE.MathUtils.clamp(clamped.z,-bounds.maxY/1000-60,-bounds.minY/1000+60);clamped.y=THREE.MathUtils.clamp(clamped.y,-2,130);
    this.controls.target.add(clamped.clone().sub(this.camera.position));this.camera.position.copy(clamped);
    const changed=this.controls.update();if(!this.playing&&!this.transition)this.progress=this.path.nearest(this.controls.target);
    if(!active&&!changed)this.lastTime=0;
    return active||changed;
  }
  snapshot():NavigationSnapshot{return{pose:[...this.camera.position.toArray(),...this.controls.target.toArray()].map(n=>+n.toFixed(6)),progress:this.progress,playing:this.playing,direction:this.direction,speed:this.speed,range:this.range};}
  restore(values:number[]){
    if(values.length!==6||values.some(n=>!Number.isFinite(n)||Math.abs(n)>180))return false;
    const position=new THREE.Vector3().fromArray(values),target=new THREE.Vector3().fromArray(values,3),range=position.distanceTo(target);
    if(range<.0008||range>160||position.y< -2||position.y>130)return false;
    this.pause();this.transition=undefined;this.camera.position.copy(position);this.controls.target.copy(target);this.controls.update();this.progress=this.path.nearest(target);return true;
  }
  dispose(){this.events.abort();this.controls.dispose();this.keys.clear();}
}
