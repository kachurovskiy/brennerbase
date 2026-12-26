import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { resolve } from 'node:path';

const url='http://127.0.0.1:4173/brennerbase/';
async function available(){
  try{const response=await fetch(url,{signal:AbortSignal.timeout(1000)});await response.arrayBuffer();return response.ok&&response.headers.get('X-Atlas-Preview')==='docs-v1';}catch{return false;}
}
let server;
try{
  if(!await available()){
    // Direct Node children can be terminated reliably on Windows, without shell process trees.
    server=spawn(process.execPath,['scripts/serve-site.mjs'],{stdio:'inherit',windowsHide:true});
    for(let i=0;i<30&&!await available();i++){
      if(server.exitCode!==null)throw new Error('Production preview failed to start.');
      await delay(200);
    }
    if(!await available())throw new Error('Production preview did not become ready.');
  }
  const env={...process.env,ATLAS_EXTERNAL_SERVER:'1'};
  if(!env.CI)env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('.cache/browsers');
  const runner=spawn(process.execPath,['node_modules/@playwright/test/cli.js','test',...process.argv.slice(2)],{stdio:'inherit',env,windowsHide:true});
  const [code]=await once(runner,'exit');process.exitCode=code??1;
}finally{
  if(server&&server.exitCode===null){const exited=once(server,'exit');server.kill();await exited;}
}
