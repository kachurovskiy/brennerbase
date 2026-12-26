import { mkdir, writeFile } from 'node:fs/promises';

await mkdir('data/raw', { recursive: true });
const query = '[out:json][timeout:60];way["railway"]["tunnel"](46.72,11.28,47.33,11.79);out geom;';
let lastError;
for (const endpoint of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
  try {
    const response = await fetch(`${endpoint}?data=${encodeURIComponent(query)}`, {
      headers: { 'User-Agent': 'BrennerAtlas/0.2 (educational visualization; local dataset preparation)' },
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) throw new Error(`Overpass HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.elements) || data.remark) throw new Error(data.remark || 'Invalid Overpass result');
    await writeFile('data/raw/osm-tunnels.json', JSON.stringify(data));
    console.log(JSON.stringify({ endpoint, timestamp: data.osm3s.timestamp_osm_base, ways: data.elements.length,
      names: Object.entries(data.elements.reduce((a, e) => {const key = e.tags.name || '(unnamed)'; a[key] = (a[key] || 0) + 1; return a;}, {})),
      candidates: data.elements.filter(e => e.tags.wikidata === 'Q697347').map(e => ({id:e.id,name:e.tags['tunnel:name'],points:e.geometry.length}))
    }, null, 2));
    process.exit(0);
  } catch (error) { lastError = error; console.error(`${endpoint}: ${error.message}`); }
}
throw lastError;
