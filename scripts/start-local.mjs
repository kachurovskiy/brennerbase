import {access} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createPreviewServer} from './serve-site.mjs';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const url='http://127.0.0.1:4173/brennerbase/';
async function alreadyRunning(){
  try{
    const response=await fetch(url,{signal:AbortSignal.timeout(1000)});
    return response.ok&&response.headers.get('X-Atlas-Preview')==='docs-v1'&&(await response.text()).includes('Brenner Atlas');
  }catch{return false;}
}
function openBrowser(){
  if(process.argv.includes('--no-open'))return;
  const [command,args]=process.platform==='win32'?['rundll32.exe',['url.dll,FileProtocolHandler',url]]:process.platform==='darwin'?['open',[url]]:['xdg-open',[url]];
  execFile(command,args,{windowsHide:true},error=>{if(error)console.log(`Open this address in your browser: ${url}`);});
}
try{
  await access('docs/index.html');
  if(await alreadyRunning())console.log(`Brenner Atlas is already running: ${url}`);
  else{
    const server=createPreviewServer();
    await new Promise((resolve,reject)=>server.once('error',reject).listen(4173,'127.0.0.1',resolve));
    console.log(`Brenner Atlas: ${url}\nKeep this window open while exploring. Press Ctrl+C to stop the server.\nThe server is accessible only on this computer.`);
  }
  openBrowser();
}catch(error){
  if(error.code==='ENOENT')console.error('The built app is missing. Run npm ci and npm run build in the project folder, then try again.');
  else if(error.code==='EADDRINUSE')console.error('Port 4173 is in use by another application. You can run npm run dev and use the address it prints instead.');
  else console.error(`Could not start Brenner Atlas: ${error.message}`);
  process.exitCode=1;
}
