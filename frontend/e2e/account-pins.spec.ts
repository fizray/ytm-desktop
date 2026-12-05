import {test,expect} from '@playwright/test';
test.use({baseURL:'http://127.0.0.1:5173'});

const song=(id:string,title:string)=>({id,title,artist:'Pin fixture artist',kind:'song',duration:60});
const state=()=>({version:1,queue:[],index:-1,position:0,volume:0,autoplay:false,queueOpen:true,quality:'highest'});
const status=(connected=true)=>({google:{connected,name:connected?'Fixture Google':''},lastfm:{configured:false,connected:false,paused:false,pending:0},history:{status:'fixture',message:'Fixture'},version:'test'});
async function fixture(page:import('@playwright/test').Page, pins:(continuation?:string|null)=>unknown|Promise<unknown>, onLogout=()=>{}, isConnected=()=>true){
 await page.route('**/api/**',async route=>{const url=new URL(route.request().url());const path=url.pathname;let data:unknown={ok:true};if(path==='/api/state')data=route.request().method()==='PUT'?route.request().postDataJSON():state();else if(path==='/api/status')data=status(isConnected());else if(path==='/api/browse')data={title:'Library',items:[],shelves:[],personal:true};else if(path==='/api/listen-again/pins')data=await pins(url.searchParams.get('continuation'));else if(path==='/api/google/logout'){onLogout();data={ok:true}}else if(path==='/api/resolve'){const id=route.request().postDataJSON().id;data={url:`data:audio/mpeg;base64,${Buffer.from('AAABAAEAAQEAAAEAIABGAAA=').toString('base64')}`,mime:'audio/mpeg',duration:60,bitrate:128000,sampleRate:'48000',channels:2};void id}else if(path==='/api/playback/start')data={id:'pin-play'};await route.fulfill({json:data})});
}

test('known pin pages keep source order, dedupe continuation, and start single-track Mix/Radio',async({page})=>{
 const one=song('pin-a','Pin A'),two=song('pin-b','Pin B'),three=song('pin-c','Pin C');
 const radioIds:string[]=[];
 await fixture(page,(cont)=>!cont?{known:true,items:[one,two,{...one}],continuation:'next'}:{known:true,items:[two,three]});
 await page.route('**/api/radio**',route=>{radioIds.push(new URL(route.request().url()).searchParams.get('id')||'');return route.fulfill({json:{title:'Mix',items:[],shelves:[],personal:false}})});
 await page.goto('/');
 await expect(page.getByRole('button',{name:'Fixture Google'})).toBeVisible();
 await expect(page.locator('.sidebar .listen-again-pin')).toHaveCount(0);
 await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
 await expect(page.locator('.listen-again-pin')).toHaveCount(2);await expect(page.locator('.listen-again-pin').nth(0)).toContainText('Pin A');await expect(page.locator('.listen-again-pin').nth(1)).toContainText('Pin B');
 await page.getByRole('button',{name:'Muat lainnya'}).click();await expect(page.locator('.listen-again-pin')).toHaveCount(3);await expect(page.locator('.listen-again-pin').nth(2)).toContainText('Pin C');
 await page.getByRole('button',{name:'Putar pin: Pin B'}).click();await expect(page.locator('.player-track strong')).toHaveText('Pin B');await expect(page.locator('.queue-item')).toHaveCount(1);await expect.poll(()=>radioIds).toContain('pin-b');
});

test('unknown pin metadata stays distinct from known empty pins',async({page})=>{
 let known=false;await fixture(page,()=>known?{known:true,items:[]}:{known:false,items:[]});await page.goto('/');
 await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
 await expect(page.getByText('Metadata pin belum tersedia.')).toBeVisible();known=true;await page.getByRole('button',{name:'Muat ulang Listen again'}).click();await expect(page.getByText('Belum ada lagu yang disematkan.')).toBeVisible();
});

test('logout aborts and rejects a late pins response from the old account',async({page})=>{
 let release:(()=>void)|undefined,started:(()=>void)|undefined,finishPins:(()=>void)|undefined,connected=true;const wait=new Promise<void>(resolve=>{release=resolve}),seen=new Promise<void>(resolve=>{started=resolve}),pinsReturned=new Promise<void>(resolve=>{finishPins=resolve}),requestAborted=new Promise<void>(resolve=>page.on('requestfailed',request=>{if(request.url().includes('/api/listen-again/pins'))resolve()}));
 await fixture(page,async()=>{started?.();await wait;finishPins?.();return{known:true,items:[song('stale-pin','Stale old account pin')]};},()=>{connected=false},()=>connected);
 await page.goto('/');
 await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();
 await seen;await page.getByRole('button',{name:'Pengaturan',exact:true}).click();await expect(page.getByRole('dialog',{name:'Pengaturan'})).toBeVisible();await page.getByRole('tab',{name:'Akun'}).click();await page.getByRole('button',{name:'Keluar dan bersihkan antrean'}).click();await requestAborted;release?.();await pinsReturned;await page.keyboard.press('Escape');await page.getByRole('navigation').getByRole('button',{name:'Koleksi',exact:true}).click();await expect(page.getByText('Hubungkan akun Google untuk melihat pin.')).toBeVisible();await expect(page.getByRole('button',{name:'Putar pin: Stale old account pin'})).toHaveCount(0);
});
