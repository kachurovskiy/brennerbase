import type { Point, TerrainMeta } from './types';

/** Local coordinates are kilometres: +x east, +z south. Elevations stay in metres. */
export function sampleHeight(meta: TerrainMeta, heights: Uint16Array, x: number, z: number): number {
  const { bounds, width, height } = meta;
  const col = Math.max(0, Math.min(width - 1, (x * 1000 - bounds.minX) / (bounds.maxX - bounds.minX) * (width - 1)));
  const row = Math.max(0, Math.min(height - 1, (z * 1000 + bounds.maxY) / (bounds.maxY - bounds.minY) * (height - 1)));
  const x0 = Math.min(width - 2, Math.floor(col)), y0 = Math.min(height - 2, Math.floor(row));
  const tx = col - x0, ty = row - y0;
  return (heights[y0 * width + x0] * (1 - tx) + heights[y0 * width + x0 + 1] * tx) * (1 - ty)
    + (heights[(y0 + 1) * width + x0] * (1 - tx) + heights[(y0 + 1) * width + x0 + 1] * tx) * ty;
}

export function routeLengths(points: Point[]): number[] {
  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  return distances;
}

/** Height on the rendered, full-width terrain triangles (SW-to-NE diagonal). */
export function sampleMeshHeight(meta:TerrainMeta,heights:Uint16Array,x:number,z:number):number{
  const {bounds,width,height}=meta;
  const col=Math.max(0,Math.min(width-1,(x*1000-bounds.minX)/(bounds.maxX-bounds.minX)*(width-1)));
  const row=Math.max(0,Math.min(height-1,(z*1000+bounds.maxY)/(bounds.maxY-bounds.minY)*(height-1)));
  const c=Math.min(width-2,Math.floor(col)),r=Math.min(height-2,Math.floor(row)),a=col-c,b=row-r;
  const nw=heights[r*width+c],ne=heights[r*width+c+1],sw=heights[(r+1)*width+c],se=heights[(r+1)*width+c+1];
  return a+b<=1?nw+a*(ne-nw)+b*(sw-nw):se+(1-a)*(sw-se)+(1-b)*(ne-se);
}

export function pointAlong(points: Point[], fraction: number): Point {
  const distances = routeLengths(points), distance = Math.max(0, Math.min(1, fraction)) * distances.at(-1)!;
  const end = distances.findIndex((value, i) => i > 0 && value >= distance);
  if (end < 0) return { ...points.at(-1)! };
  const length = distances[end] - distances[end - 1];
  const t = length === 0 ? 0 : (distance - distances[end - 1]) / length;
  return { x: points[end - 1].x + (points[end].x - points[end - 1].x) * t,
    z: points[end - 1].z + (points[end].z - points[end - 1].z) * t };
}

export function decodeHeights(buffer: ArrayBuffer, meta: TerrainMeta): Uint16Array {
  if (buffer.byteLength !== meta.width * meta.height * 2) throw new Error('The terrain file is incomplete.');
  const view = new DataView(buffer), heights = new Uint16Array(meta.width * meta.height);
  for (let i = 0; i < heights.length; i++) heights[i] = view.getUint16(i * 2, true);
  return heights;
}
