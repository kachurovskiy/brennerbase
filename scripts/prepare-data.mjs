import { fromUrl } from 'geotiff';
import proj4 from 'proj4';
import { mkdir, writeFile } from 'node:fs/promises';

await mkdir('public/data', { recursive: true });
const width = 193, height = 385;
const origin = proj4('EPSG:4326', '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs', [11.50, 47.02]);
const bounds = { minX: -17500, maxX: 17500, minY: -37000, maxY: 33000 };
const projection = '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs';
const sources = [];
const rasters = [];
for (const latitude of [46, 47]) {
  const name = `Copernicus_DSM_COG_10_N${latitude}_00_E011_00_DEM`;
  const url = `https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`;
  const tiff = await fromUrl(url, { allowFullFile: false });
  const image = await tiff.getImage();
  // Read only the corridor window at native resolution. Browser assets are resampled below.
  const pixelOrigin = image.getOrigin(), resolution = image.getResolution();
  const left = Math.max(0, Math.floor((11.20 - pixelOrigin[0]) / resolution[0]));
  const right = Math.min(image.getWidth(), Math.ceil((11.82 - pixelOrigin[0]) / resolution[0]));
  const data = await image.readRasters({ window: [left, 0, right, image.getHeight()], interleave: true });
  rasters.push({ latitude, data, width: right - left, height: image.getHeight(), pixelOrigin, resolution, left });
  sources.push({ url, dataset: 'Copernicus GLO-30, AWS 2021 release', tile: name });
  console.log(`Read ${name}: ${right-left} × ${image.getHeight()} samples`);
}
const heights = new Uint16Array(width * height);
let minimum = Infinity, maximum = -Infinity;
for (let row = 0; row < height; row++) {
  for (let col = 0; col < width; col++) {
    const x = bounds.minX + col / (width - 1) * (bounds.maxX - bounds.minX);
    const y = bounds.maxY - row / (height - 1) * (bounds.maxY - bounds.minY);
    const [lon, lat] = proj4(projection, 'EPSG:4326', [x + origin[0], y + origin[1]]);
    const raster = rasters.find(r => Math.floor(lat) === r.latitude);
    if (!raster) throw new Error(`Missing raster at ${lon}, ${lat}`);
    const px = (lon - raster.pixelOrigin[0]) / raster.resolution[0] - raster.left;
    const py = (lat - raster.pixelOrigin[1]) / raster.resolution[1];
    const x0 = Math.max(0, Math.min(raster.width - 2, Math.floor(px)));
    const y0 = Math.max(0, Math.min(raster.height - 2, Math.floor(py)));
    const tx = Math.max(0, Math.min(1, px - x0)), ty = Math.max(0, Math.min(1, py - y0));
    const a = raster.data[y0 * raster.width + x0], b = raster.data[y0 * raster.width + x0 + 1];
    const c = raster.data[(y0 + 1) * raster.width + x0], d = raster.data[(y0 + 1) * raster.width + x0 + 1];
    const value = Math.round((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
    if (value < 300 || value > 4500 || !Number.isFinite(value)) throw new Error(`Invalid elevation ${value}`);
    heights[row * width + col] = value;
    minimum = Math.min(minimum, value); maximum = Math.max(maximum, value);
  }
}
// Explicit little-endian wire format.
const bytes = Buffer.alloc(heights.length * 2);
heights.forEach((value, i) => bytes.writeUInt16LE(value, i * 2));
await writeFile('public/data/terrain.bin', bytes);
await writeFile('public/data/terrain.json', JSON.stringify({
  width, height, bounds, origin, horizontalCrs: 'EPSG:32632', verticalCrs: 'EGM2008 (EPSG:3855)',
  format: 'uint16-le', units: 'metres', rowOrder: 'north-to-south', minimum, maximum,
  gridSpacingM: [(bounds.maxX-bounds.minX)/(width-1),(bounds.maxY-bounds.minY)/(height-1)],
  preparedAt: new Date().toISOString(), sources,
  method: 'Native-resolution COG window, bilinear resampling on a UTM 32N grid, rounded to whole metres.',
  notice: 'Surface model, including vegetation and buildings. Display grid is approximately 182 m; source spacing is approximately 30 m.',
}, null, 2));
console.log(`Prepared terrain: ${bytes.length} bytes, elevation ${minimum}–${maximum} m`);
