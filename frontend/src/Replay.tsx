import type { ListeningEvent } from "./types";
import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
export type Period="week"|"month"|"year"|"lifetime";
export type ReplayEntry={id:string;name:string;artist?:string;plays:number};
export type Replay={plays:number;seconds:number;unique:number;hours:Record<string,number>;songs:ReplayEntry[];artists:ReplayEntry[];albums:ReplayEntry[]};
export function aggregateGenrePlays(artists:ReplayEntry[],genres:Record<string,string[]>){
 const counts=new Map<string,number>();
 for(const artist of artists){
  const tags=new Set((genres[artist.name]||[]).map(tag=>tag.trim().toLowerCase()).filter(Boolean));
  for(const tag of tags)counts.set(tag,(counts.get(tag)||0)+artist.plays);
 }
 return [...counts].map(([name,plays])=>({name,plays})).sort((a,b)=>b.plays-a.plays||a.name.localeCompare(b.name));
}
export function aggregateReplay(events:ListeningEvent[],period:Period,now=new Date()):Replay{
 const days={week:7,month:30,year:365,lifetime:Infinity}[period];
 const until=now.getTime();
 const cutoff=Number.isFinite(days)?until-days*86400000:-Infinity;
 const filtered=events.filter(event=>{
  const started=Date.parse(event.startedAt);
  return started>=cutoff&&started<=until;
 });
 const group=(identity:(event:ListeningEvent)=>Omit<ReplayEntry,"plays">)=>{
  const entries=new Map<string,ReplayEntry>();
  for(const event of filtered){
   const item=identity(event);
   if(!item.name.trim())continue;
   const existing=entries.get(item.id);
   if(existing)existing.plays++;
   else entries.set(item.id,{...item,plays:1});
  }
  return [...entries.values()].sort((a,b)=>b.plays-a.plays||a.name.localeCompare(b.name)||a.id.localeCompare(b.id)).slice(0,10);
 };
 const hours:Record<string,number>={};
 for(const event of filtered){
  const hour=new Date(event.startedAt).getHours().toString().padStart(2,"0");
  hours[hour]=(hours[hour]||0)+event.durationSeconds;
 }
 return{
  plays:filtered.length,seconds:filtered.reduce((sum,event)=>sum+event.durationSeconds,0),unique:new Set(filtered.map(event=>event.trackId)).size,hours,
  songs:group(event=>({id:event.trackId,name:event.title.trim()||event.trackId,artist:event.artist.trim()})),
  artists:group(event=>({id:event.artist.trim(),name:event.artist.trim()})),
  albums:group(event=>({id:JSON.stringify([event.artist.trim(),(event.album||"").trim()]),name:(event.album||"").trim(),artist:event.artist.trim()})),
 };
}
export function ReplayView({events,period,onPeriod,exportCard,genreEnabled=false,language="id"}: {events:ListeningEvent[];period:Period;onPeriod:(v:Period)=>void;exportCard:()=>void;genreEnabled?:boolean;language?:string}){
 const r=aggregateReplay(events,period);const [genres,setGenres]=useState<Record<string,string[]>>({});
 const genreChart=aggregateGenrePlays(r.artists.slice(0,5),genres);
 useEffect(()=>{if(!genreEnabled){setGenres({});return}let cancelled=false;setGenres({});const artists=r.artists.slice(0,5);Promise.all(artists.map(async a=>{try{const v=await api<{genres:string[];status:string}>(`genre?artist=${encodeURIComponent(a.name)}`);return v.status==="ok"?[a.name,v.genres] as const:null}catch{return null}})).then(rows=>{if(!cancelled)setGenres(Object.fromEntries(rows.filter((v):v is readonly [string,string[]]=>v!==null&&v[1].length>0)))});return()=>{cancelled=true}},[genreEnabled,events,period]);
 const periodName:Record<Period,string>={week:t(language,"week"),month:t(language,"month"),year:t(language,"yearPeriod"),lifetime:t(language,"lifetime")};return <section className="replay-view"><h2>Replay</h2><div className="replay-filters">{(["week","month","year","lifetime"] as Period[]).map(v=><button key={v} aria-pressed={period===v} onClick={()=>onPeriod(v)}>{periodName[v]}</button>)}</div><div className="replay-stats"><article><strong>{r.plays}</strong><span>{t(language,"plays")}</span></article><article><strong>{(r.seconds/3600).toFixed(1)} {language==="en"?"hours":"jam"}</strong><span>{t(language,"listenTime")}</span></article><article><strong>{r.unique}</strong><span>{t(language,"uniqueTracks")}</span></article></div><div className="replay-columns">{([[t(language,"songs"),r.songs],[t(language,"artists"),r.artists],[t(language,"albums"),r.albums]] as const).map(([title,items])=><div key={title}><h3>{title}</h3>{items.length?items.map(x=><p key={x.id}><span><span>{x.name}</span>{x.artist&&<small> · {x.artist}</small>}{title===t(language,"artists")&&genres[x.name]?.length?` · ${genres[x.name].join(", ")}`:""}</span><span>{x.plays}</span></p>):<p>{t(language,"noData")}</p>}</div>)}</div>{genreEnabled&&<section className="replay-genres" aria-label={language==="en"?"Genre chart":"Grafik genre"}><h3>Genre</h3><p>{language==="en"?"Based on available tags for the top 5 artists. A play can belong to several genres.":"Berdasarkan tag tersedia untuk 5 artis teratas. Satu play bisa masuk beberapa genre."}</p>{genreChart.length?<ol>{genreChart.map(genre=><li key={genre.name}><span>{genre.name}</span> · <span>{genre.plays} {t(language,"plays")}</span><meter aria-label={genre.name} min={0} max={genreChart[0].plays} value={genre.plays} style={{display:"block",width:"100%"}}/></li>)}</ol>:<p>{t(language,"noGenres")}</p>}</section>}<div className="replay-hours">{Object.entries(r.hours).sort().map(([h,s])=><span key={h} title={`${h}:00 · ${Math.round(s/60)} min`} style={{opacity:Math.min(.25+s/3600,.95)}}>{h}</span>)}</div><button onClick={exportCard}>{t(language,"exportCard")}</button></section>
}
