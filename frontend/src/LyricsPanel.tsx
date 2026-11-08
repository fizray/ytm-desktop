import { useEffect, useState } from "react";
import { Button, Group, Loader, Select, Slider, Stack, Text } from "@mantine/core";
import { api } from "./api";
import type { Item } from "./types";

type Word = { text: string; start: number };
type Line = { text: string; start: number; words?: Word[] };
type Document = { provider: string; lines: Line[]; plain: string };
type Result = { document: Document; statuses: Array<{provider:string;state:string;error?:string}> };
export function LyricsPanel({item,position,seek}: {item?:Item;position:number;seek:(seconds:number)=>void}) {
 const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[provider,setProvider]=useState<string|null>(null),[offset,setOffset]=useState(0),[roman,setRoman]=useState(false);
 useEffect(()=>{if(!item){setResult(null);return}const c=new AbortController();setResult(null);setError("");const q=new URLSearchParams({id:item.id,title:item.title,artist:item.artist,album:item.album||"",duration:String(item.duration||0)});if(provider)q.set("provider",provider);api<Result>(`lyrics?${q}`,undefined,undefined,c.signal).then(setResult).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:"Lirik tidak tersedia")});return()=>c.abort()},[item?.id,provider]);
 const lines=result?.document.lines||[];const active=lines.reduce((found,line,index)=>line.start/1e9+offset<=position?index:found,-1);
 return <Stack gap="sm" className="lyrics-panel"><Group justify="space-between"><Text fw={700}>Lirik</Text><Select aria-label="Pilih provider lirik" placeholder="Otomatis" data={(result?.statuses||[]).map(s=>({value:s.provider,label:`${s.provider} · ${s.state}`}))} value={provider} onChange={setProvider} clearable searchable size="xs" w={190}/></Group>
  {!item?<Text c="dimmed">Pilih lagu untuk mencari lirik.</Text>:!result&&!error?<Loader size="sm"/>:error?<Text c="dimmed">{error}</Text>:<>
   <Group><Button size="xs" variant={roman?"light":"default"} onClick={()=>setRoman(!roman)}>Romanisasi</Button><Text size="xs" c="dimmed">{result?.document.provider}</Text></Group>
   {lines.length? <div className="lyrics-lines">{lines.map((line,i)=><button key={`${line.start}-${i}`} className={`lyric-line ${active===i?"active":""}`} onClick={()=>seek(Math.max(0,line.start/1e9+offset))}>{line.words?.length?line.words.map((w,j)=><span key={j} className={position>=w.start/1e9+offset?"word-active":""}>{w.text} </span>):line.text}</button>)}</div>:<Text className="lyrics-plain">{result?.document.plain||"Lirik plain tidak tersedia."}</Text>}
   <Text size="xs" c="dimmed">Offset waktu</Text><Slider min={-10} max={10} step={0.1} value={offset} onChange={setOffset} label={v=>`${v.toFixed(1)}s`} aria-label="Offset lirik"/>
   {roman&&<Text size="xs" c="dimmed">Romanisasi belum tersedia dari provider lirik ini.</Text>}
   {result?.statuses.filter(s=>s.state!=="ok"&&s.state!=="cached").map(s=><Text key={s.provider} size="xs" c="dimmed">{s.provider}: {s.error||s.state}</Text>)}
  </>}
 </Stack>
}
