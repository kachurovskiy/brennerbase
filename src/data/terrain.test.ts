import { describe,expect,it } from 'vitest';
import { decodeHeights,pointAlong,sampleHeight } from './terrain';
import type { TerrainMeta } from './types';
import { readState,stateHash } from '../state';
const meta:TerrainMeta={width:2,height:2,bounds:{minX:0,maxX:1000,minY:0,maxY:1000},origin:[0,0],minimum:100,maximum:400,horizontalCrs:'test',verticalCrs:'test',gridSpacingM:[1000,1000]};

describe('terrain coordinate contract',()=>{
  it('keeps north at negative z and bilinearly interpolates metres',()=>{
    const heights=new Uint16Array([100,200,300,400]);
    expect(sampleHeight(meta,heights,0,-1)).toBe(100);
    expect(sampleHeight(meta,heights,1,0)).toBe(400);
    expect(sampleHeight(meta,heights,.5,-.5)).toBe(250);
    expect(sampleHeight(meta,heights,-5,-5)).toBe(100);
  });
  it('decodes an explicit little-endian wire format and rejects truncation',()=>{
    const bytes=new Uint8Array([0x34,0x12,2,0,3,0,4,0]);
    expect(decodeHeights(bytes.buffer,meta)[0]).toBe(0x1234);
    expect(()=>decodeHeights(new ArrayBuffer(6),meta)).toThrow('incomplete');
  });
  it('interpolates along distance, including duplicate control points',()=>{
    const points=[{x:0,z:0},{x:0,z:0},{x:3,z:0},{x:3,z:4}];
    expect(pointAlong(points,0)).toEqual({x:0,z:0});
    expect(pointAlong(points,3/7)).toEqual({x:3,z:0});
    expect(pointAlong(points,5/7)).toEqual({x:3,z:2});
    expect(pointAlong(points,2)).toEqual({x:3,z:4});
  });
});
describe('shareable state',()=>{
  it('rejects invalid URL values and clamps numeric ranges',()=>{
    const state=readState('#view=unknown&cut=Infinity&at=3&place=missing&relief=999',['brenner']);
    expect(state.position).toBe(1);expect(state.selected).toBe('brenner');expect(state.terrainOpacity).toBe(100);
    expect(readState('#terrain=-50',['brenner']).terrainOpacity).toBe(0);
  });
  it('round-trips terrain visibility and selected place without view modes',()=>{
    const state=readState('#terrain=28&at=.123&place=fortezza&component=drainage',['brenner','fortezza']);
    expect(readState(stateHash(state),['brenner','fortezza'])).toEqual(state);
  });
});
