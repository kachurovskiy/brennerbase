export interface TerrainMeta {
  width: number; height: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  origin: [number, number]; minimum: number; maximum: number;
  horizontalCrs: string; verticalCrs: string;
  gridSpacingM: [number, number];
}
export interface Point { x: number; z: number }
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
}
export interface AppState {
  terrainOpacity: number;
  selected: string; position: number;
  component: string;
}
