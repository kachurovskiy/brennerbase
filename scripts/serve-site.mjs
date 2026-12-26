import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
import {fileURLToPath} from 'node:url';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.bin':'application/octet-stream','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
export function createPreviewServer(root=resolve('docs')){
return http.createServer(async(req,res)=>{
  try{
    const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    if(!pathname.startsWith('/brennerbase/')){res.writeHead(404);res.end('Not found');return;}
    const file=resolve(root,pathname.slice('/brennerbase/'.length)||'index.html');
    if(!file.startsWith(root+sep)){res.writeHead(403);res.end();return;}
    const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','X-Atlas-Preview':'docs-v1'});res.end(data);
  }catch{res.writeHead(404);res.end('Not found');}
});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  createPreviewServer().listen(4173,'127.0.0.1',()=>console.log('Production preview: http://127.0.0.1:4173/brennerbase/'));
}
