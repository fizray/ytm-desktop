import { useEffect, useState } from "react";
import { Alert, Badge, Button, Checkbox, Group, PasswordInput, Select, Slider, Stack, Switch, Text, TextInput } from "@mantine/core";
import { api } from "./api";
import type { Features, Status } from "./types";
import { t } from "./i18n";

type Snapshot=Pick<Status,"lastfm"> & NonNullable<Status["integrations"]>;
type Props={features:Features;update:(patch:Partial<Features>)=>void;language:string};
export function IntegrationPanel({features,update,language}:Props){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[token,setToken]=useState(""),[clientId,setClientId]=useState(features.discordClientId),[enabled,setEnabled]=useState(features.discordEnabled),[activity,setActivity]=useState(features.discordActivity),[buttons,setButtons]=useState(features.discordShowButtons),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const refresh=()=>api<Snapshot>("integrations").then(setSnapshot).catch(e=>setError(e instanceof Error?e.message:"Status integrasi tidak tersedia"));
 useEffect(()=>{void refresh()},[]);
 async function run(task:()=>Promise<unknown>){setBusy(true);setError("");try{await task();await refresh()}catch(e){setError(e instanceof Error?e.message:"Perubahan integrasi gagal");await refresh()}finally{setBusy(false)}}
 async function setListenBrainz(enabled:boolean){await api("integrations/listenbrainz",{enabled},"PUT");update({listenBrainzEnabled:enabled})}
 const tr=(key:Parameters<typeof t>[1])=>t(language,key);
 return <Stack gap="lg" className="integration-panel">
  <section><Group justify="space-between"><div><Text fw={700}>ListenBrainz</Text><Text size="sm" c="dimmed">{tr("listenBrainzDescription")}</Text></div><Badge color={snapshot?.listenbrainz.configured?"green":"gray"}>{snapshot?.listenbrainz.configured?tr("tokenSaved"):tr("notConfigured")}</Badge></Group>
   <PasswordInput label={tr("listenBrainzToken")} value={token} onChange={e=>setToken(e.currentTarget.value)} autoComplete="new-password" description={tr("tokenStorageNote")}/>
   <Group><Button loading={busy} disabled={!token} onClick={()=>void run(async()=>{try{await api("integrations/listenbrainz",{token,enabled:true},"PUT");update({listenBrainzEnabled:true})}finally{setToken("")}})}>{tr("saveTokenEnable")}</Button><Switch label={tr("enabled")} checked={features.listenBrainzEnabled} disabled={!snapshot?.listenbrainz.configured||busy} onChange={e=>void run(()=>setListenBrainz(e.currentTarget.checked))}/></Group>
   {snapshot&&(snapshot.listenbrainz.configured||snapshot.listenbrainz.pending>0)&&<Group><Switch label={tr("pauseSubmissions")} checked={snapshot.listenbrainz.paused} disabled={busy||!snapshot.listenbrainz.configured} onChange={e=>void run(()=>api("integrations/listenbrainz/pause",{paused:e.currentTarget.checked}))}/><Text size="sm">{snapshot.listenbrainz.pending} {tr("pendingSubmissions")}</Text><Button color="red" variant="light" loading={busy} onClick={()=>void run(async()=>{await api("integrations/listenbrainz",undefined,"DELETE");update({listenBrainzEnabled:false})})}>{tr("disconnectClearQueue")}</Button></Group>}
   {!!snapshot?.listenbrainz.held&&<Alert color="yellow"><Text size="sm" fw={600}>{snapshot.listenbrainz.held} {tr("heldSubmissions")}</Text>{tr("heldSubmissionNote")}</Alert>}
   {snapshot?.listenbrainz.error&&<Alert color="yellow">{snapshot.listenbrainz.error}</Alert>}
  </section>
  <section><Group justify="space-between"><div><Text fw={700}>Discord Rich Presence</Text><Text size="sm" c="dimmed">{tr("discordDescription")}</Text></div><Badge color={snapshot?.discord.connected?"green":snapshot?.discord.configured?"yellow":"gray"}>{snapshot?.discord.connected?tr("connected"):snapshot?.discord.configured?tr("waitingDiscord"):tr("notConfigured")}</Badge></Group>
   <TextInput label={tr("applicationId")} inputMode="numeric" maxLength={20} value={clientId} onChange={e=>setClientId(e.currentTarget.value.replace(/\D/g,"").slice(0,20))} description={tr("discordIdNote")}/>
   <Group><Switch label={tr("enabled")} checked={enabled} onChange={e=>setEnabled(e.currentTarget.checked)}/><Select label={tr("activity")} data={[{value:"track",label:tr("songs")},{value:"artist",label:tr("artists")},{value:"app",label:tr("appActivity")}]} value={activity} onChange={v=>v&&setActivity(v as Features["discordActivity"])} /><Checkbox label={tr("openTrackButton")} checked={buttons} onChange={e=>setButtons(e.currentTarget.checked)}/></Group>
   <Button loading={busy} disabled={enabled&&clientId.length<17} onClick={()=>void run(async()=>{await api("integrations/discord",{enabled,clientId,activity,showButtons:buttons});update({discordEnabled:enabled,discordClientId:clientId,discordActivity:activity,discordShowButtons:buttons})})}>{tr("saveDiscord")}</Button>{snapshot?.discord.error&&<Alert color="yellow">{snapshot.discord.error}</Alert>}
  </section>
  <section><Text fw={700}>{tr("scrobbleThresholds")}</Text><Text size="sm" c="dimmed">{tr("scrobbleThresholdNote")}</Text>
   <Text size="sm">{tr("minimumTrackLength")} · {features.scrobbleMinTrackSeconds}s</Text><Slider min={0} max={600} step={5} value={features.scrobbleMinTrackSeconds} onChange={v=>update({scrobbleMinTrackSeconds:v})} aria-label={tr("minimumTrackLength")}/>
   <Text size="sm">{tr("minimumListeningTime")} · {features.scrobbleMinListenedSeconds}s</Text><Slider min={0} max={240} step={5} value={features.scrobbleMinListenedSeconds} onChange={v=>update({scrobbleMinListenedSeconds:v})} aria-label={tr("minimumListeningTime")}/>
   <Text size="sm">{tr("minimumListenPercent")} · {features.scrobbleMinPercent}%</Text><Slider min={0} max={100} step={5} value={features.scrobbleMinPercent} onChange={v=>update({scrobbleMinPercent:v})} aria-label={tr("minimumListenPercent")}/>
   <Checkbox label={tr("primaryArtistOnFeat")} checked={features.scrobblePrimaryArtist} onChange={e=>update({scrobblePrimaryArtist:e.currentTarget.checked})}/>
  </section>
  {error&&<Alert color="red" role="alert">{error}</Alert>}
 </Stack>
}
