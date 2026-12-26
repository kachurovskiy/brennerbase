import * as THREE from 'three';
import {FlightPath} from '../flight/path';
import {TunnelAlignment} from './alignment';
import type {Point,RouteData,TerrainMeta} from '../data/types';

export interface NavigationSnapshot {pose:number[];progress:number;playing:boolean;direction:number;speed:number;range:number;velocity:number;heading:number;locked:boolean}
/** Camera-relative free flight; no orbit pivot. World units: km. */
export class Navigation {
  readonly camera=new THREE.PerspectiveCamera(68,1,.00004,100);
  readonly controls={target:new THREE.Vector3(),update:()=>{this.camera.lookAt(this.controls.target);return false;},getAzimuthalAngle:()=>Math.atan2(this.camera.position.x-this.controls.target.x,this.camera.position.z-this.controls.target.z)};
  readonly path:FlightPath;
  playing=false;direction=1;speed=.6;progress=.55;
  private keys=new Set<string>();private events=new AbortController();private lastTime=0;
  private drag?:{x:number;y:number;id:number;pan:boolean};
  private velocity=new THREE.Vector3();private bank=0;
  private wheelRemaining=0;private alignment:TunnelAlignment;
  private routeStop=false;
  private transition?:{from:THREE.Vector3;to:THREE.Vector3;fromTarget:THREE.Vector3;target:THREE.Vector3;elapsed:number};
  private followHeight=1.2;private followDistance=1;
  constructor(private canvas:HTMLCanvasElement,route:RouteData,private meta:TerrainMeta,private ground:(p:Point)=>number,private wake:()=>void,private extraBoreDistance:(p:THREE.Vector3)=>number=()=>Infinity){
    this.path=new FlightPath(route.main);this.alignment=new TunnelAlignment(route);
    const options={signal:this.events.signal};
    // Both mouse buttons look from the bird's position; middle drag translates.
    canvas.addEventListener('pointerdown',e=>{
      this.pause();this.routeStop=false;this.transition=undefined;canvas.focus({preventScroll:true});
      if(!this.locked){this.drag={x:e.clientX,y:e.clientY,id:e.pointerId,pan:e.button===1};canvas.setPointerCapture(e.pointerId);}
    },options);
    canvas.addEventListener('pointermove',e=>{
      if(this.locked){this.look(-e.movementX*.0022,e.movementY*.0022);return;}
      if(!this.drag||e.pointerId!==this.drag.id)return;
      const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
      if(this.drag.pan){const forward=this.controls.target.clone().sub(this.camera.position).normalize(),right=new THREE.Vector3().crossVectors(forward,this.camera.up).normalize(),up=new THREE.Vector3().crossVectors(right,forward),step=right.multiplyScalar(-dx*this.range*.0012).addScaledVector(up,dy*this.range*.0012);this.camera.position.add(step);this.controls.target.add(step);this.wake();}
      else this.look(-dx*.003,dy*.003);this.drag.x=e.clientX;this.drag.y=e.clientY;
    },options);
    const release=(e:PointerEvent)=>{if(this.drag?.id===e.pointerId){this.drag=undefined;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}};
    canvas.addEventListener('pointerup',release,options);canvas.addEventListener('pointercancel',release,options);
    canvas.addEventListener('contextmenu',e=>e.preventDefault(),options);
    canvas.addEventListener('wheel',e=>{e.preventDefault();this.scroll(e.deltaY,e.deltaMode);},{...options,passive:false});
    canvas.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyJ','KeyL','KeyI','KeyK','KeyC','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'].includes(e.code)){e.preventDefault();this.hold(e.code,true,performance.now());}
      else if(e.code==='Space'){e.preventDefault();if(!e.repeat)this.toggleFollow();}
      else if(e.code==='Home'||e.code==='End'){e.preventDefault();this.seek(e.code==='Home'?0:1);}
      else if(e.code==='KeyF'&&!e.repeat)void this.capturePointer();
    },options);
    window.addEventListener('keydown',e=>{if(e.code==='Escape'){if(this.lastTime)this.update(performance.now());this.releasePointer();this.pause();this.keys.clear();this.transition=undefined;this.velocity.set(0,0,0);this.wheelRemaining=0;}},options);
    window.addEventListener('keyup',e=>this.hold(e.code,false,performance.now()),options);
    const clear=()=>{this.keys.clear();this.drag=undefined;this.velocity.set(0,0,0);this.wheelRemaining=0;this.lastTime=0;};
    window.addEventListener('blur',()=>{clear();this.pause();},options);
    canvas.addEventListener('blur',()=>{if(!this.locked)clear();},options);
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();this.pause();}},options);
    document.addEventListener('pointerlockchange',()=>{if(!this.locked){clear();this.pause();}this.wake();},options);
    this.reset(false);
  }
  get locked(){return document.pointerLockElement===this.canvas;}
  async capturePointer(){this.pause();try{await this.canvas.requestPointerLock();}catch{}this.canvas.focus({preventScroll:true});this.wake();}
  releasePointer(){if(this.locked)document.exitPointerLock();}
  travel(position:THREE.Vector3,target:THREE.Vector3,animate=true){
    this.pause();this.routeStop=false;this.keys.clear();this.velocity.set(0,0,0);this.wheelRemaining=0;
    if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)this.transition={from:this.camera.position.clone(),to:position.clone(),fromTarget:this.controls.target.clone(),target:target.clone(),elapsed:0};
    else {this.transition=undefined;this.camera.position.copy(position);this.controls.target.copy(target);this.controls.update();}this.wake();
  }
  private look(yaw:number,pitch:number){
    if(yaw||pitch){this.pause();this.routeStop=false;}
    const offset=this.controls.target.clone().sub(this.camera.position),s=new THREE.Spherical().setFromVector3(offset);
    s.theta+=yaw;s.phi=THREE.MathUtils.clamp(s.phi+pitch,.02,Math.PI-.02);
    this.controls.target.copy(this.camera.position).add(new THREE.Vector3().setFromSpherical(s));this.controls.update();this.wake();
  }
  hold(code:string,down:boolean,time?:number){
    if(!down&&!this.keys.has(code))return;
    // Integrate the previous input up to the event, even if a GPU frame is late.
    // Otherwise a key released between frames loses the entire held interval.
    if(time!==undefined&&this.lastTime&&time>this.lastTime)this.update(time);
    if(down){this.pause();this.routeStop=false;this.transition=undefined;this.wheelRemaining=0;this.keys.add(code);}else this.keys.delete(code);
    if(time!==undefined)this.lastTime=time;this.wake();
  }
  pause(){if(this.playing)this.lastTime=0;this.playing=false;this.wake();}
  frame(target:THREE.Vector3,range:number,animate=true){
    this.pause();this.routeStop=false;this.keys.clear();this.velocity.set(0,0,0);this.wheelRemaining=0;
    const offset=this.camera.position.clone().sub(this.controls.target).normalize();
    if(offset.y<.15)offset.set(.65,.65,.7).normalize();
    const to=target.clone().addScaledVector(offset,range);
    if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)this.transition={from:this.camera.position.clone(),to,fromTarget:this.controls.target.clone(),target:target.clone(),elapsed:0};
    else {this.transition=undefined;this.camera.position.copy(to);this.controls.target.copy(target);this.controls.update();}
    this.wake();
  }
  reset(animate=true){
    this.routeStop=false;
    const p={x:.569154,z:2.095224},h=this.ground(p);
    this.travel(new THREE.Vector3(p.x+.38,h+.52,p.z+1.1),new THREE.Vector3(p.x,h+.05,p.z-.8),animate);this.progress=this.path.nearest(p);
  }
  seek(fraction:number){
    this.progress=THREE.MathUtils.clamp(fraction,0,1);const p=this.path.at(this.progress);
    const currentGround=this.ground(this.controls.target),underground=this.controls.target.y<currentGround-.06&&this.range<.8;
    this.frame(new THREE.Vector3(p.x,underground?this.alignment.axisElevation(this.progress*this.alignment.west.length):this.ground(p),p.z),THREE.MathUtils.clamp(this.range,.07,2.4));this.routeStop=true;
  }
  toggleFollow(){
    if(this.playing){this.pause();return;}
    this.transition=undefined;this.velocity.set(0,0,0);this.wheelRemaining=0;this.progress=this.path.nearest(this.camera.position);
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
  /** Smooth camera-relative dolly. Neither an old inspection pivot nor wheel acceleration can teleport the bird. */
  scroll(delta:number,mode=0){
    if(!Number.isFinite(delta))return;
    this.pause();this.routeStop=false;this.transition=undefined;
    const pixels=delta*(mode===1?16:mode===2?800:1),units=THREE.MathUtils.clamp(-pixels/100,-2,2);
    const clearance=Math.abs(this.camera.position.y-this.ground(this.camera.position)),bore=Math.min(this.alignment.boreDistance(this.camera.position),this.extraBoreDistance(this.camera.position));
    const step=bore<.015?THREE.MathUtils.clamp(bore*.15,.0005,.002):THREE.MathUtils.clamp(clearance*.08,.006,.06);
    if(Math.sign(units)!==Math.sign(this.wheelRemaining))this.wheelRemaining=0;
    this.wheelRemaining=THREE.MathUtils.clamp(this.wheelRemaining+units*step,-step*3,step*3);this.wake();
  }
  zoom(factor:number){if(factor>0&&Number.isFinite(factor))this.scroll(-Math.log(factor)*350);}
  get range(){return this.camera.position.distanceTo(this.controls.target);}
  updateClipping(surfaceDistance:number,tunnelDistance:number){
    // A centimetre-scale near plane at regional distances wastes depth precision.
    const near=THREE.MathUtils.clamp(Math.min(surfaceDistance*.04,tunnelDistance*.02),.00002,.2);
    if(Math.abs(this.camera.near-near)>near*.01){this.camera.near=near;this.camera.updateProjectionMatrix();}
  }
  update(time:number){
    if(document.querySelector('dialog[open]')){this.playing=false;this.keys.clear();this.velocity.set(0,0,0);this.wheelRemaining=0;this.lastTime=0;return false;}
    // Account for dropped frames: a heavy landscape frame must not slow the bird's clock.
    // Blur/hidden/dialog handlers reset the clock; only a foreground stall >2s is capped.
    // rAF's timestamp can precede an input event handled earlier in the same frame.
    const now=Math.max(time,this.lastTime),elapsed=this.lastTime?(now-this.lastTime)/1000:0,dt=Math.min(2,elapsed);this.lastTime=now;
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
      if((this.direction===1?this.progress===1:this.progress===0)&&this.camera.position.distanceTo(position)<.0001){this.playing=false;this.routeStop=true;this.camera.position.copy(position);this.controls.target.copy(target);}
      active=true;
    }else if(this.keys.size||this.velocity.lengthSq()>0){
      const pressed=(...codes:string[])=>codes.some(c=>this.keys.has(c))?1:0;
      const forward=this.controls.target.clone().sub(this.camera.position).normalize();
      const right=new THREE.Vector3().crossVectors(forward,new THREE.Vector3(0,1,0)).normalize();
      const move=forward.multiplyScalar(pressed('KeyW','ArrowUp')-pressed('KeyS','ArrowDown')).addScaledVector(right,pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft'));
      move.y+=pressed('KeyE')-pressed('KeyQ');if(move.lengthSq()>1)move.normalize();
      const bore=Math.min(this.alignment.boreDistance(this.camera.position),this.extraBoreDistance(this.camera.position)),clearance=Math.abs(this.camera.position.y-this.ground(this.camera.position));
      const base=bore<.015?THREE.MathUtils.lerp(.04,.6,THREE.MathUtils.smoothstep(bore,.004,.015)):THREE.MathUtils.clamp(.6+clearance*.3,.6,1.2);
      // Cruise is fast even skimming the ground. Precision is an explicit hold control,
      // independent of cruise/boost, so inspecting a pipe still works at walking speed.
      const cruise=(pressed('KeyC')?(bore<.015?.0012:.008):base*(pressed('ShiftLeft','ShiftRight')?4:1))*(this.speed/.6);
      move.multiplyScalar(cruise);const rate=move.lengthSq()?9:16,decay=Math.exp(-rate*dt);
      // Analytic integration keeps acceleration and distance consistent at different frame rates.
      const step=move.clone().multiplyScalar(dt).addScaledVector(this.velocity.clone().sub(move),(1-decay)/rate);
      this.velocity.lerp(move,1-decay);
      if(this.velocity.length()<.000001&&move.lengthSq()===0)this.velocity.set(0,0,0);
      this.camera.position.add(step);this.controls.target.add(step);
      this.look((pressed('KeyJ')-pressed('KeyL'))*dt,(pressed('KeyK')-pressed('KeyI'))*dt);
      active=true;
    }
    if(this.wheelRemaining){
      const distance=this.wheelRemaining*(1-Math.exp(-14*dt)),step=this.controls.target.clone().sub(this.camera.position).normalize().multiplyScalar(distance);
      this.camera.position.add(step);this.controls.target.add(step);this.wheelRemaining-=distance;
      if(Math.abs(this.wheelRemaining)<.000001)this.wheelRemaining=0;active=true;
    }
    const {bounds}=this.meta;
    const clamped=this.camera.position.clone();clamped.x=THREE.MathUtils.clamp(clamped.x,bounds.minX/1000+.1,bounds.maxX/1000-.1);clamped.z=THREE.MathUtils.clamp(clamped.z,-bounds.maxY/1000+.1,-bounds.minY/1000-.1);clamped.y=THREE.MathUtils.clamp(clamped.y,-1,12);
    this.controls.target.add(clamped.clone().sub(this.camera.position));this.camera.position.copy(clamped);
    const changed=this.controls.update();if(!this.playing&&!this.transition&&!this.routeStop)this.progress=this.path.nearest(this.camera.position);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches,bankTarget=reduced?0:((this.keys.has('KeyA')?1:0)-(this.keys.has('KeyD')?1:0))*.06;
    this.bank=THREE.MathUtils.lerp(this.bank,bankTarget,1-Math.exp(-6*dt));this.camera.rotateZ(this.bank);
    const boosting=!this.keys.has('KeyC')&&(this.keys.has('ShiftLeft')||this.keys.has('ShiftRight'))&&this.velocity.lengthSq()>.0001;
    const fov=reduced?68:boosting?80:68;
    if(Math.abs(this.camera.fov-fov)>.02){this.camera.fov=THREE.MathUtils.lerp(this.camera.fov,fov,1-Math.exp(-5*dt));this.camera.updateProjectionMatrix();active=true;}
    if(!active&&!changed)this.lastTime=0;
    return active||changed;
  }
  snapshot():NavigationSnapshot{const direction=this.controls.target.clone().sub(this.camera.position);return{pose:[...this.camera.position.toArray(),...this.controls.target.toArray()].map(n=>+n.toFixed(6)),progress:this.progress,playing:this.playing,direction:this.direction,speed:this.speed,range:this.range,velocity:(this.playing?this.speed:this.velocity.length())*1000,heading:(THREE.MathUtils.radToDeg(Math.atan2(direction.x,-direction.z))+360)%360,locked:this.locked};}
  restore(values:number[]){
    if(values.length!==6||values.some(n=>!Number.isFinite(n)||Math.abs(n)>180))return false;
    const position=new THREE.Vector3().fromArray(values),target=new THREE.Vector3().fromArray(values,3),range=position.distanceTo(target);
    if(range<.0008||range>160||position.y< -2||position.y>130)return false;
    this.travel(position,target,false);this.progress=this.path.nearest(position);return true;
  }
  dispose(){this.releasePointer();this.events.abort();this.keys.clear();}
}
