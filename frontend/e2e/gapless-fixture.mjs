import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

export async function gaplessFixture(page, options = {}) {
  const bytes = await Promise.all(['a','b'].map(x => readFile(new URL(`./fixtures/${options.long ? 'crossfade' : 'gapless'}-${x}.webm`, import.meta.url))));
  const tracks = ['A','B','C'].map((x,i)=>({id:`gapless___${x}`, title:`Gapless ${x}`, artist:'Synthetic tone fixture', kind:'song', duration:options.long?20:3, tone:i%2}));
  const resolves=[], starts=[], ticks=[], requests=[];
  let bRequests=0;
  let radioCalls=0;
  const server=createServer((req,res)=>{
    requests.push(req.url);
    if (options.streamFailure?.(requests.length)) {
      res.writeHead(503, {'Access-Control-Allow-Origin':'*'});
      res.end('stream unavailable');
      return;
    }
    const data=bytes[req.url?.includes('___B')?1:0];
    if(req.url?.includes('___B') && ++bRequests===1 && options.holdNext)return;
    if (options.long) {
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      const start = range ? Number(range[1]) : 0;
      const end = range?.[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      if (start > end || start >= data.length) {
        res.writeHead(416, {'Content-Range': `bytes */${data.length}`, 'Access-Control-Allow-Origin':'*'});
        res.end();
        return;
      }
      res.writeHead(range ? 206 : 200, {
        'Content-Type':'audio/webm; codecs="opus"', 'Access-Control-Allow-Origin':'*',
        'Accept-Ranges':'bytes', 'Content-Length':end-start+1,
        ...(range ? {'Content-Range':`bytes ${start}-${end}/${data.length}`} : {}),
      });
      res.end(data.subarray(start,end+1));
      return;
    }
    res.writeHead(200,{'Content-Type':'audio/webm; codecs="opus"','Access-Control-Allow-Origin':'*','Content-Length':data.length});
    res.end(data);
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}`;
  let state={version:1,queue:options.autoplay?[tracks[0]]:tracks,index:0,position:0,volume:options.capture?1:0,autoplay:!!options.autoplay,queueOpen:false,quality:'highest'};
  await page.context().route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/api/native-media'||path==='/api/quit'){await route.continue();return;}
    let data={ok:true};
    if(path==='/api/state'){
      if(route.request().method()==='PUT') state=route.request().postDataJSON();
      data=state;
    }
    if(path==='/api/status')data={google:{connected:false,name:''},lastfm:{connected:false,configured:false,paused:false,pending:0},history:{status:'unverified',message:'Synthetic fixture'},version:'test'};
    if(path==='/api/browse')data={title:'Gapless fixture',items:tracks,shelves:options.splitShelves?[{title:'First',items:[tracks[0]]},{title:'Second',items:[tracks[2]]}]:[{title:'Fixture',items:tracks}],personal:false};
    if(path==='/api/radio'){
      radioCalls++;
      if(options.radioWait) await options.radioWait(radioCalls);
      if(options.radioFailure && options.radioFailure(radioCalls)) { await route.fulfill({status:503,json:{error:'service unavailable'}}); return; }
      data={items:options.radioItems ? options.radioItems(radioCalls,tracks) : [tracks[1]],shelves:[]};
    }
    if(path==='/api/resolve'){
      const id=route.request().postDataJSON().id;resolves.push(id);
      data={url:`${base}/${id}.webm`,mime:options.unsupported?'audio/mpeg':'audio/webm; codecs="opus"',channels:2,sampleRate:'48000',bitrate:128000,duration:options.long?20:3};
    }
    if(path==='/api/playback/start'){starts.push(route.request().postDataJSON());data={id:`play-${starts.length}`};}
    if(path==='/api/playback/tick')ticks.push(route.request().postDataJSON());
    await route.fulfill({json:data});
  });
  return {tracks,resolves,starts,ticks,requests,get state(){return state},get radioCalls(){return radioCalls},close:async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));}};
}

// Test-only capture at the decoder output before a silent gain. No system
// loopback, real speakers, account data or application telemetry is involved.
export async function captureDecodedOutput(page) {
  await page.locator('audio[data-active="true"]').evaluate(async media=>{
    const ctx=new AudioContext({sampleRate:48000});
    const source=ctx.createMediaElementSource(media);
    const recorder=ctx.createScriptProcessor(256,1,1);
    const silence=ctx.createGain();silence.gain.value=0;
    window.__pcm=[];window.__pcmRate=ctx.sampleRate;
    recorder.onaudioprocess=e=>window.__pcm.push(Array.from(e.inputBuffer.getChannelData(0)));
    source.connect(recorder);recorder.connect(silence);silence.connect(ctx.destination);
    window.__captureContext=ctx;
    media.volume=1;
    await ctx.resume();
  });
}

export async function pcmResult(page) {
  return page.evaluate(()=>{
    const pcm=window.__pcm.flat();
    const first=pcm.findIndex(x=>Math.abs(x)>0.001);
    let last=pcm.length-1;while(last>first&&Math.abs(pcm[last])<0.001)last--;
    let run=0,max=0;
    for(let i=first+12000;i<last-12000;i++){
      run=Math.abs(pcm[i])<0.00001?run+1:0;max=Math.max(max,run);
    }
    return {sampleRate:window.__pcmRate,capturedSamples:pcm.length,first,last,maxSilentSamples:max,maxSilentMs:1000*max/window.__pcmRate,audioSeconds:(last-first)/window.__pcmRate};
  });
}
