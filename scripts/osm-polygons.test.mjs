import {describe,it,expect} from 'vitest';
import {relationPolygons} from './osm-polygons.mjs';
const member=(ref,role,points)=>({type:'way',ref,role,geometry:points.map(([lon,lat])=>({lon,lat}))});
describe('OpenStreetMap multipolygon preparation',()=>{
  it('joins unordered and reversed ways and attaches inner clearings to their outer ring',()=>{
    const polygons=relationPolygons({members:[member(1,'outer',[[0,0],[4,0],[4,4]]),member(2,'inner',[[1,1],[1,2],[2,2],[2,1],[1,1]]),member(3,'outer',[[0,0],[0,4],[4,4]]),member(4,'outer',[[10,10],[12,10],[12,12],[10,10]])]});
    expect(polygons).toHaveLength(2);const courtyard=polygons.find(p=>p.wayIds.includes(1));expect(courtyard.wayIds.toSorted()).toEqual([1,3]);expect(courtyard.holes).toHaveLength(1);expect(courtyard.points[0]).toEqual(courtyard.points.at(-1));expect(polygons.find(p=>p.wayIds.includes(4)).holes).toHaveLength(0);
  });
  it('does not invent closing edges when member geometry is incomplete',()=>{
    expect(relationPolygons({members:[member(1,'outer',[[0,0],[2,0],[2,2]])]})).toEqual([]);
  });
});
