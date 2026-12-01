import {expect,it} from "vitest";
import {aggregateReplay,aggregateGenrePlays} from "./Replay";
import type {ListeningEvent} from "./types";
it("aggregates plays, unique tracks, time, top artist and local hour by period",()=>{
 const events:ListeningEvent[]=[{sessionId:"1",trackId:"a",title:"A",artist:"X",album:"Z",startedAt:"2026-11-08T10:00:00Z",durationSeconds:120},{sessionId:"2",trackId:"a",title:"A",artist:"X",album:"Z",startedAt:"2026-11-07T10:00:00Z",durationSeconds:60},{sessionId:"3",trackId:"b",title:"B",artist:"Y",startedAt:"2026-10-01T10:00:00Z",durationSeconds:30}];const r=aggregateReplay(events,"week",new Date("2026-11-08T12:00:00Z"));expect([r.plays,r.unique,r.seconds,r.artists[0].name]).toEqual([2,1,180,"X"]);expect(Object.values(r.hours).reduce((a,b)=>a+b,0)).toBe(180);
});
it('weights genre tags by plays without counting duplicate tags or missing lookup data',()=>{
 const artists=[{id:'a',name:'Artist A',plays:3},{id:'b',name:'Artist B',plays:2},{id:'c',name:'Unknown',plays:9}];
 expect(aggregateGenrePlays(artists,{'Artist A':['Rock',' rock ','pop'],'Artist B':['rock','jazz','']})).toEqual([{name:'rock',plays:5},{name:'pop',plays:3},{name:'jazz',plays:2}]);
});
it('excludes future events and keeps the exact rolling-period boundary',()=>{
 const now=new Date('2026-11-08T12:00:00Z');
 const event=(sessionId:string,startedAt:string):ListeningEvent=>({sessionId,trackId:sessionId,title:sessionId,artist:'Artist',startedAt,durationSeconds:10});
 const events=[event('boundary','2026-11-01T12:00:00Z'),event('old','2026-11-01T11:59:59Z'),event('now',now.toISOString()),event('future','2026-11-08T12:00:01Z')];
 expect(aggregateReplay(events,'week',now).plays).toBe(2);
 expect(aggregateReplay(events,'lifetime',now).plays).toBe(3);
});
it('keeps different recordings and artists albums separate despite matching titles',()=>{
 const now=new Date('2026-11-08T12:00:00Z');
 const events:ListeningEvent[]=['a','b','a'].map((id,index)=>({sessionId:String(index),trackId:id,title:'Same title',artist:id==='a'?'Artist A':'Artist B',album:'Same album',startedAt:now.toISOString(),durationSeconds:10}));
 const replay=aggregateReplay(events,'lifetime',now);
 expect(replay.songs.map(song=>song.plays)).toEqual([2,1]);
 expect(replay.albums.map(album=>album.plays)).toEqual([2,1]);
 expect(replay.unique).toBe(2);
});
