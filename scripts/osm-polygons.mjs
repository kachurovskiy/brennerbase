/** Join arbitrary, possibly reversed OSM member ways into closed rings. Never close incomplete data by inventing an edge. */
export function relationPolygons(relation){
  const key=p=>`${p.lon},${p.lat}`,rings=role=>{
    const remaining=(relation.members||[]).filter(m=>m.type==='way'&&(m.role||'outer')===role&&m.geometry?.every(p=>Number.isFinite(p.lon)&&Number.isFinite(p.lat))).map(m=>({points:[...m.geometry],ids:[m.ref]}));
    const result=[];
    while(remaining.length){
      const ring=remaining.pop();
      while(key(ring.points[0])!==key(ring.points.at(-1))){
        const tail=key(ring.points.at(-1)),index=remaining.findIndex(m=>key(m.points[0])===tail||key(m.points.at(-1))===tail);if(index<0)break;
        const next=remaining.splice(index,1)[0];if(key(next.points[0])!==tail)next.points.reverse();ring.points.push(...next.points.slice(1));ring.ids.push(...next.ids);
      }
      if(ring.points.length>=4&&key(ring.points[0])===key(ring.points.at(-1)))result.push(ring);
    }return result;
  };
  const outer=rings('outer'),inner=rings('inner');
  const contains=(p,ring)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a.lat>p.lat)!==(b.lat>p.lat)&&p.lon<(b.lon-a.lon)*(p.lat-a.lat)/(b.lat-a.lat)+a.lon)inside=!inside;}return inside;};
  return outer.map(o=>({points:o.points,holes:inner.filter(h=>contains(h.points[0],o.points)).map(h=>h.points),wayIds:o.ids}));
}
