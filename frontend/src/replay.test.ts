import {expect,it} from "vitest";
import {aggregateReplay} from "./Replay";
import type {ListeningEvent} from "./types";
it("aggregates plays, unique tracks, time, top artist and local hour by period",()=>{
 const events:ListeningEvent[]=[{sessionId:"1",trackId:"a",title:"A",artist:"X",album:"Z",startedAt:"2026-11-08T10:00:00Z",durationSeconds:120},{sessionId:"2",trackId:"a",title:"A",artist:"X",album:"Z",startedAt:"2026-11-07T10:00:00Z",durationSeconds:60},{sessionId:"3",trackId:"b",title:"B",artist:"Y",startedAt:"2026-10-01T10:00:00Z",durationSeconds:30}];const r=aggregateReplay(events,"week",new Date("2026-11-08T12:00:00Z"));expect([r.plays,r.unique,r.seconds,r.artists[0].name]).toEqual([2,1,180,"X"]);expect(Object.values(r.hours).reduce((a,b)=>a+b,0)).toBe(180);
});
