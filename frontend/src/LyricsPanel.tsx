import { useEffect, useRef, useState } from "react";
import { Button, Checkbox, Group, Loader, PasswordInput, Select, Slider, Stack, Switch, Text, TextInput } from "@mantine/core";
import { toRomaji } from "wanakana";
import { api } from "./api";
import type { Item } from "./types";
import { t } from "./i18n";
import { RomanizationPanel } from "./RomanizationPanel";

type Word={text:string;start:number};
type Line={text:string;start:number;words?:Word[]};
type Document={provider:string;lines:Line[];plain:string;translation?:string};
type Status={provider:string;state:string;error?:string};
type Result={document:Document;statuses:Status[]};
type Prefs={providers:string[];disabled:Record<string,boolean>;preferWords:boolean;offsetSeconds:number;blurInactive:boolean};
const providerNames:Record<string,string>={lrclib:"LRCLIB", "youtube-music":"YouTube Music"};
const defaultPrefs:Prefs={providers:["lrclib","youtube-music"],disabled:{},preferWords:true,offsetSeconds:0,blurInactive:true};
const approvedImage=(raw:string)=>{try{const u=new URL(raw);return u.protocol==="https:"&&["ytimg.com","googleusercontent.com","ggpht.com"].some(d=>u.hostname===d||u.hostname.endsWith(`.${d}`))?u.toString():""}catch{return ""}};

export function LyricsPanel({item,position,seek,reduceMotion=false,language="id"}:{item?:Item;position:number;seek:(seconds:number)=>void;reduceMotion?:boolean;language?:string}){
 const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[provider,setProvider]=useState<string|null>(null),[prefs,setPrefs]=useState<Prefs>(defaultPrefs),[prefsOpen,setPrefsOpen]=useState(false),[translated,setTranslated]=useState<Line[]|null>(null),[translating,setTranslating]=useState(false),[translationSettings,setTranslationSettings]=useState(false),[baseUrl,setBaseUrl]=useState("https://libretranslate.com"),[target,setTarget]=useState("id"),[apiKey,setApiKey]=useState(""),[translationConfigured,setTranslationConfigured]=useState(false),[roman,setRoman]=useState(false),[selected,setSelected]=useState(""),[quoteImage,setQuoteImage]=useState(""),[busy,setBusy]=useState(false);
 const [showTranslation,setShowTranslation]=useState(true);
 const lineNodes=useRef<Array<HTMLButtonElement|null>>([]);
 const translationRequest=useRef<AbortController|null>(null);
 const importRequest=useRef<AbortController|null>(null);
 useEffect(()=>{
  translationRequest.current?.abort();
  importRequest.current?.abort();
  setTranslating(false);setTranslated(null);
  setBusy(false);
  setSelected("");setQuoteImage("");
  return()=>{translationRequest.current?.abort();importRequest.current?.abort()};
 },[item?.id,provider,language]);
 useEffect(()=>{const c=new AbortController();api<Prefs>("lyrics/preferences",undefined,undefined,c.signal).then(v=>setPrefs({...defaultPrefs,...v,disabled:v.disabled||{}})).catch(()=>{});return()=>c.abort()},[]);
 useEffect(()=>{if(!item){setResult(null);return}const c=new AbortController();setResult(null);setError("");setTranslated(null);const q=new URLSearchParams({id:item.id,title:item.title,artist:item.artist,album:item.album||"",duration:String(item.duration||0)});if(provider)q.set("provider",provider);api<Result>(`lyrics?${q}`,undefined,undefined,c.signal).then(setResult).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:"Lirik tidak tersedia")});return()=>c.abort()},[item?.id,provider,language]);
 useEffect(()=>{if(!item)return;const c=new AbortController();api<{translation:{configured:boolean;baseUrl:string;target:string}}>("lyrics/preferences",undefined,undefined,c.signal).then(v=>{setTranslationConfigured(v.translation?.configured||false);if(v.translation?.baseUrl)setBaseUrl(v.translation.baseUrl);if(v.translation?.target)setTarget(v.translation.target)}).catch(()=>{});return()=>c.abort()},[item?.id]);
 const lines=result?.document.lines||[];const active=lines.reduce((found,line,index)=>line.start/1e9+prefs.offsetSeconds<=position?index:found,-1);
 useEffect(()=>{if(active<0||reduceMotion||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;lineNodes.current[active]?.scrollIntoView({block:"nearest",behavior:"smooth"})},[active,reduceMotion]);
 async function savePrefs(next:Prefs){setPrefs(next);try{await api("lyrics/preferences",next,"PUT")}catch(e){setError(e instanceof Error?e.message:"Preferensi lirik gagal disimpan")}}
 async function translate(){
  if(!item||!result)return;
  translationRequest.current?.abort();
  const controller=new AbortController();
  translationRequest.current=controller;
  setTranslating(true);setError("");
  try{
   const v=await api<{translationLines:Line[]}>("lyrics/translate",{id:item.id,title:item.title,artist:item.artist,album:item.album||"",duration:item.duration||0,provider:provider||"",source:{plain:result.document.plain||"",lines:(result.document.lines||[]).map(({start,text})=>({start,text}))}},undefined,controller.signal);
   if(!controller.signal.aborted){setTranslated(v.translationLines);setShowTranslation(true)}
  }catch(e){
   if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Terjemahan gagal");
  }finally{
   if(translationRequest.current===controller){translationRequest.current=null;setTranslating(false)}
  }
 }
 async function importLyrics(file?:File){
  if(!file)return;
  if(file.size>16*1024*1024){setError("File lirik melebihi batas 16 MB");return}
  importRequest.current?.abort();
  translationRequest.current?.abort();
  setTranslating(false);
  const controller=new AbortController();
  importRequest.current=controller;
  setBusy(true);setError("");
  try{
   const response=await fetch(`/api/lyrics/import?filename=${encodeURIComponent(file.name)}`,{method:"POST",headers:{"X-YTM-Client":"desktop"},body:file,signal:controller.signal});
   const value=await response.json();
   if(controller.signal.aborted)return;
   if(!response.ok)throw new Error(value.error||"Impor lirik gagal");
   setResult({document:value as Document,statuses:[{provider:"embedded",state:"ok"}]});
   setTranslated(null);setSelected("");setQuoteImage("");
  }catch(e){
   if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Impor lirik gagal");
  }finally{
   if(importRequest.current===controller){importRequest.current=null;setBusy(false)}
  }
 }
 async function configureTranslation(){try{await api("lyrics/translation",{baseUrl,target,...(apiKey?{apiKey}:{})},"PUT");setApiKey("");setTranslationConfigured(true);setTranslationSettings(false)}catch(e){setApiKey("");setError(e instanceof Error?e.message:"Konfigurasi terjemahan gagal")}}
 async function shareQuote(raw=selected){const quote=raw.trim();if(!quote)return;setSelected(quote);try{void navigator.clipboard?.writeText(`${quote}\n— ${item?.title||""} · ${item?.artist||""}`).catch(()=>{})}catch{}try{const canvas=document.createElement("canvas");canvas.width=1200;canvas.height=630;const c=canvas.getContext("2d");if(!c)return;c.fillStyle="#171717";c.fillRect(0,0,1200,630);const imageUrl=approvedImage(item?.thumbnail||"");if(imageUrl){try{const r=await fetch(`/api/image?url=${encodeURIComponent(imageUrl)}`,{headers:{"X-YTM-Client":"desktop"}});if(r.ok){const im=new Image();im.src=URL.createObjectURL(await r.blob());await im.decode();c.drawImage(im,56,75,250,250);URL.revokeObjectURL(im.src)}}catch{}}c.fillStyle="#fff";c.font="bold 28px sans-serif";c.fillText(item?.title||"Lyrics",350,115);c.font="36px sans-serif";const words=quote.split(/\s+/);let row="",y=210;for(const word of words){const test=row?`${row} ${word}`:word;if(c.measureText(test).width>770){c.fillText(row,350,y);row=word;y+=54}else row=test}if(row)c.fillText(row,350,y);c.font="21px sans-serif";c.fillStyle="#bbb";c.fillText(item?.artist||"",350,565);setQuoteImage(canvas.toDataURL("image/png"))}catch(e){setError(e instanceof Error?e.message:"Kartu kutipan gagal dibuat")}}
 const toggleProvider=(id:string,enabled:boolean)=>savePrefs({...prefs,disabled:{...prefs.disabled,[id]:!enabled}});
 return <Stack gap="sm" className="lyrics-panel" data-blur-inactive={prefs.blurInactive} data-reduce-motion={reduceMotion}><Group justify="space-between"><Text fw={700}>{t(language,"lyrics")}</Text><Group gap="xs"><Select aria-label={t(language,"chooseProvider")} placeholder={t(language,"automatic")} data={prefs.providers.map(id=>({value:id,label:`${providerNames[id]||id} · ${result?.statuses.find(s=>s.provider===id)?.state||t(language,"selectLanguage").toLowerCase()}`}))} value={provider} onChange={setProvider} clearable searchable size="xs" w={190}/><Button size="xs" variant="subtle" onClick={()=>setPrefsOpen(!prefsOpen)}>{t(language,"providerLyrics")}</Button></Group></Group>
  <Switch label={t(language,"blurInactiveLyrics")} checked={prefs.blurInactive} onChange={e=>void savePrefs({...prefs,blurInactive:e.currentTarget.checked})}/>
  {prefsOpen&&<Stack className="lyrics-provider-settings" gap="xs"><Text size="sm" fw={600}>{t(language,"orderAvailability")}</Text>{prefs.providers.map((id,i)=><Group key={id} justify="space-between"><Text size="sm">{providerNames[id]||id}</Text><Group gap="xs"><Button size="compact-xs" disabled={!i} onClick={()=>{const providers=[...prefs.providers];[providers[i-1],providers[i]]=[providers[i],providers[i-1]];void savePrefs({...prefs,providers})}}>{t(language,"increase")}</Button><Button size="compact-xs" disabled={i===prefs.providers.length-1} onClick={()=>{const providers=[...prefs.providers];[providers[i+1],providers[i]]=[providers[i],providers[i+1]];void savePrefs({...prefs,providers})}}>{t(language,"decrease")}</Button><Switch size="xs" aria-label={`${providerNames[id]||id} enabled`} checked={!prefs.disabled[id]} onChange={e=>void toggleProvider(id,e.currentTarget.checked)}/></Group></Group>)}<Checkbox label={t(language,"preferWordTiming")} checked={prefs.preferWords} onChange={e=>void savePrefs({...prefs,preferWords:e.currentTarget.checked})}/><Text size="xs">{t(language,"providerOrderHint")}</Text></Stack>}
  {!item?<Text c="dimmed">{t(language,"chooseSong")}</Text>:!result?(error?<Text c="red" role="status">{error}</Text>:<Loader size="sm"/>):<>
   <Group><Text size="xs" c="dimmed">{result.document.provider}</Text><Button size="xs" variant={roman?"light":"default"} onClick={()=>setRoman(!roman)}>{t(language,"romanize")}</Button><Button size="xs" variant="light" loading={translating} disabled={!translationConfigured||busy} onClick={()=>void translate()}>{t(language,"translation")}</Button><Button size="xs" variant="subtle" onClick={()=>setTranslationSettings(!translationSettings)}>{t(language,"translationSettings")}</Button><input type="file" aria-label={t(language,"importLyrics")} accept=".mp3,.lrc,.txt" disabled={busy} onChange={e=>{void importLyrics(e.currentTarget.files?.[0]);e.currentTarget.value=""}}/></Group>
   {translationSettings&&<Stack gap="xs" className="lyrics-translation-settings"><TextInput label="LibreTranslate base URL" value={baseUrl} onChange={e=>setBaseUrl(e.currentTarget.value)}/><Switch label={t(language,"translationFollowUI")} checked={target==="ui"} onChange={e=>setTarget(e.currentTarget.checked?"ui":language)}/><TextInput label={t(language,"targetLanguage")} value={target==="ui"?language:target} disabled={target==="ui"} onChange={e=>setTarget(e.currentTarget.value)}/><PasswordInput label="API key (disimpan terenkripsi backend)" value={apiKey} onChange={e=>setApiKey(e.currentTarget.value)} autoComplete="new-password"/><Group><Button onClick={()=>void configureTranslation()} disabled={!baseUrl||!target}>Simpan endpoint</Button><Text size="xs" c="dimmed">POST /translate · source auto · target dan key; key tidak disimpan di UI.</Text></Group></Stack>}
   {lines.length?<div className="lyrics-lines" onMouseUp={()=>setSelected(window.getSelection()?.toString()||"")}>{lines.map((line,i)=>{const text=roman?toRomaji(line.text):line.text;return <div className={`lyric-block ${active===i?"active":""}`} key={`${line.start}-${i}`}><button ref={node=>{lineNodes.current[i]=node}} className={`lyric-line ${active===i?"active":""}`} onClick={()=>seek(Math.max(0,line.start/1e9+prefs.offsetSeconds))}>{prefs.preferWords&&line.words?.length?line.words.map((w,j)=><span key={j} className={position>=w.start/1e9+prefs.offsetSeconds?"word-active":""}>{roman?toRomaji(w.text):w.text} </span>):text}</button><Button size="compact-xs" variant="subtle" onClick={()=>void shareQuote(text)}>{t(language,"quote")}</Button>{showTranslation&&translated?.[i]?.text&&<p className="lyric-translation">{translated[i].text}</p>}</div>})}</div>:<Stack gap="xs"><Text className="lyrics-plain">{result.document.plain||t(language,"lyricsPlain")}</Text>{showTranslation&&translated?.map((line,i)=><Text className="lyric-translation" key={i}>{line.text}</Text>)}</Stack>}
   {translated&&<Group><Switch label={t(language,"showTranslation")} checked={showTranslation} onChange={e=>setShowTranslation(e.currentTarget.checked)}/><Text size="xs" c="dimmed">{t(language,"translateSource")}</Text></Group>}
   <RomanizationPanel source={result.document} language={language} seek={seek} offset={prefs.offsetSeconds}/>
   <Text size="xs" c="dimmed">{t(language,"offset")} · {prefs.offsetSeconds}s</Text><Slider min={-30} max={30} step={1} value={prefs.offsetSeconds} onChange={v=>setPrefs({...prefs,offsetSeconds:v})} onChangeEnd={v=>void savePrefs({...prefs,offsetSeconds:v})} aria-label={t(language,"offset")}/>
   <Group><Button size="xs" disabled={!selected.trim()} onClick={()=>void shareQuote()}>{t(language,"copyQuote")}</Button>{quoteImage&&<Button component="a" href={quoteImage} download="lyrics-quote.png" size="xs">{t(language,"downloadCard")}</Button>}<Text size="xs" c="dimmed">{t(language,"kanaNote")}</Text></Group>
   {result.statuses.filter(s=>s.state!=="ok"&&s.state!=="cached").map(s=><Text key={s.provider} size="xs" c="dimmed">{providerNames[s.provider]||s.provider}: {s.error||s.state}</Text>)}
  </>}
 </Stack>
}
