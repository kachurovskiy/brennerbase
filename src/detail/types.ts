export interface SurfaceData {
  id: string; name: string; size: number; halfSize: number; baseElevation: number;
  buildings: {id:number;name:string|null;type:string;height:number;heightSource:string;roofShape?:string|null;points:number[][]}[];
  roads: {id:number;kind:string;points:number[][]}[];
  forests: {id:number;points:number[][]}[];
  trees: {id:number;point:number[];height:number|null}[];
  osmTimestamp:string; accuracy:string;
}
export interface PickInfo {
  id:string; name:string; description:string; evidence:string; source?:string;
}
