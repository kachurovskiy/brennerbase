import * as THREE from 'three';

export class Atmosphere {
  readonly root=new THREE.Group();readonly sun=new THREE.DirectionalLight(0xffefd7,2.7);
  readonly ambient=new THREE.HemisphereLight(0xd4e5ef,0x59644a,1.8);
  private sky:THREE.Mesh;private lamp=new THREE.PointLight(0xffebce,.00009,.055,2);
  constructor(){
    this.sky=new THREE.Mesh(new THREE.SphereGeometry(80,40,20),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{sun:{value:new THREE.Vector3(-.5,.7,-.5).normalize()}},vertexShader:'varying vec3 skyDirection;void main(){skyDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:`varying vec3 skyDirection;uniform vec3 sun;void main(){vec3 d=normalize(skyDirection);float h=max(d.y,0.0);vec3 color=mix(vec3(.69,.78,.81),vec3(.20,.43,.66),pow(h,.45));float glow=pow(max(dot(d,sun),0.0),24.0);color+=vec3(.27,.19,.09)*glow;float disc=smoothstep(.99965,.99985,dot(d,sun));color=mix(color,vec3(1.,.95,.77),disc);gl_FragColor=vec4(color,1.);}` }));
    this.sky.renderOrder=-10;this.sky.frustumCulled=false;
    this.sun.castShadow=true;this.sun.shadow.mapSize.set(1024,1024);Object.assign(this.sun.shadow.camera,{left:-.4,right:.4,top:.4,bottom:-.4,near:.1,far:5});this.sun.shadow.bias=-.00015;this.sun.shadow.normalBias=.00015;
    this.root.add(this.sky,this.ambient,this.sun,this.sun.target,this.lamp);
  }
  update(camera:THREE.PerspectiveCamera,ground:number,inside:boolean,below=false){
    this.sky.position.copy(camera.position);this.sky.visible=!inside&&!below;
    this.ambient.intensity=inside?.65:1.8;this.sun.intensity=inside?.35:2.7;
    const center=camera.position.clone();center.y=ground;this.sun.target.position.copy(center);this.sun.position.copy(center).add(new THREE.Vector3(-1.4,2,-1.2));
    // Keep the light count constant: changing visibility recompiles lit materials on entry.
    this.lamp.position.copy(camera.position);this.lamp.intensity=inside?.00009:0;
  }
}
