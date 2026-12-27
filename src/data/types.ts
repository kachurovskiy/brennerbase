export interface TerrainMeta {
  width: number; height: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  origin: [number, number]; minimum: number; maximum: number;
  horizontalCrs: string; verticalCrs: string;
  gridSpacingM: [number, number];
}
export interface Point { x: number; z: number }
export interface NetworkPoint extends Point {y:number}
export interface NetworkPath {
  id:string;name:string;kind:'access'|'rail'|'rescue'|'logistics'|'service';
  points:NetworkPoint[];radiusM:number;wayIds:number[];portals:number[];
  terminalLinksM:number[];description:string;evidence:string;source:string;
}
export interface NetworkStation {
  id:string;name:string;position:number;lengthM:number;description:string;evidence:string;source:string;
}
export interface NetworkData {
  paths:NetworkPath[];stations:NetworkStation[];
  joins:{point:NetworkPoint;radiusM:number}[];limitations:string;
}
export interface Landmark extends Point {
  id: string; name: string; subtitle: string; category: string;
  description: string; country: string; position: number;
}
export interface RouteData {
  quality: string; displayHeightM: number;
  main: Point[];
  branches: { id: string; name: string; points: Point[] }[];
  landmarks: Landmark[];
  tubes?: { id: string; name: string; wayIds: number[]; points: Point[] }[];
  portalElevationsM?:{north:number;south:number};
  network?:NetworkData;
}
export interface AppState {
  terrainOpacity: number;
  selected: string; position: number;
  component: string;
}
