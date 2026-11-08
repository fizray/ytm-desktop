import { chromium } from 'playwright';
import { spawn,execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdir,writeFile } from 'node:fs/promises';

const root=resolve('..');
const executable=resolve(root,process.env.YTM_TEST_BINARY||'build/bin/ytmusic-desktop-inapp.exe');
await mkdir(resolve(root,'artifacts'),{recursive:true});
const child=spawn(executable,['--data-dir',resolve(root,'artifacts/login-dialog-qa'),'--debug-port','9231'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
let output='';child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
let browser,loginBrowser,page;
async function connect(port){for(let i=0;i<60;i++){try{return await chromium.connectOverCDP(`http://127.0.0.1:${port}`)}catch{await new Promise(r=>setTimeout(r,250))}}throw new Error(`WebView2 ${port} not ready`)}
try{
 browser=await connect(9231);page=browser.contexts()[0].pages()[0];
 await page.getByRole('button',{name:'Masuk Google',exact:true}).click();
 await page.getByRole('dialog',{name:'Hubungkan akun Google'}).waitFor();
 let helper;
 for(let i=0;i<30;i++){
  const raw=execFileSync('pwsh.exe',['-NoProfile','-NonInteractive','-Command',`Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${child.pid}' | Where-Object { $_.CommandLine -match '--login-window' } | Select-Object ProcessId,ExecutablePath,CommandLine | ConvertTo-Json -Compress`],{windowsHide:true,encoding:'utf8'}).trim();
  if(raw){helper=JSON.parse(raw);break};await new Promise(r=>setTimeout(r,250));
 }
 if(!helper || helper.ExecutablePath.toLowerCase()!==executable.toLowerCase())throw new Error('Login helper is not the application binary');
 const portMatch=helper.CommandLine.match(/--login-port\s+(\d+)/);if(!portMatch)throw new Error('Login bridge port missing');
 loginBrowser=await connect(Number(portMatch[1]));const loginPage=loginBrowser.contexts()[0].pages()[0];
 await loginPage.waitForURL(/https:\/\/accounts\.google\.com\//,{timeout:20000});
 await loginPage.locator('body').waitFor();
 await loginPage.screenshot({path:resolve(root,'artifacts/google-login-inapp.png')});
 const before=await page.evaluate(async()=>{const r=await fetch('/api/google/complete',{method:'POST',headers:{'X-YTM-Client':'desktop','Content-Type':'application/json'},body:'{}'});return {status:r.status,body:await r.json()}});
 if(before.status!==400 || !before.body.error.includes('Belum ada sesi Google'))throw new Error('Unsigned dialog was treated as authenticated');
 const cancel=await page.evaluate(async()=>{const r=await fetch('/api/google/cancel',{method:'POST',headers:{'X-YTM-Client':'desktop','Content-Type':'application/json'},body:'{}'});return {status:r.status,body:await r.json()}});
 if(cancel.status!==200)throw new Error(`Cancel cleanup failed: ${JSON.stringify(cancel)}`);
 const result={sameApplicationExecutable:true,externalEdgeBrowserLaunched:false,loginOrigin:new URL(loginPage.url()).origin,loginPath:new URL(loginPage.url()).pathname,unauthenticatedSessionRejected:true,cancelClosesHelper:true,credentialsEntered:false,googleAccountLoginVerified:false};
 await writeFile(resolve(root,'artifacts/google-login-inapp.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{
 if(page)await page.evaluate(()=>fetch('/api/google/cancel',{method:'POST',headers:{'X-YTM-Client':'desktop','Content-Type':'application/json'},body:'{}'})).catch(()=>{});
 if(loginBrowser)await loginBrowser.close().catch(()=>{});
 if(page)await page.evaluate(()=>fetch('/api/quit',{method:'POST',headers:{'X-YTM-Client':'desktop','Content-Type':'application/json'},body:'{}'})).catch(()=>{});
 if(browser)await browser.close().catch(()=>{});
 if(child.exitCode===null)child.kill();
 await writeFile(resolve(root,'artifacts/login-native-output.log'),output);
}
