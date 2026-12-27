import type {RouteData} from '../data/types';
import {NetworkLayout} from './network-layout';
import {NetworkModel} from './network-model';
import {Underground} from './underground';
import {packDetail,type DetailJob} from './detail-stream';
import {disposeObject} from '../detail/geometry';

let underground:Underground,network:NetworkModel;
self.onmessage=(event:MessageEvent<{route?:RouteData;key:string;job:DetailJob}>)=>{
  const {route,key,job}=event.data;
  if(route){const layout=new NetworkLayout(route);underground=new Underground(route,layout);network=new NetworkModel(layout,false);return;}
  try{
    const root=job.kind==='main'?underground.build(job.index).model.root:network.buildDetail(job.id,job.index);
    const {json,buffers}=packDetail(root);self.postMessage({key,json},{transfer:buffers});disposeObject(root);
  }catch(error){self.postMessage({key,error:String(error)});}
};
