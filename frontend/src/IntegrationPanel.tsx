import { useEffect, useState } from "react";
import { Alert, Badge, Button, Checkbox, Group, PasswordInput, Select, Slider, Stack, Switch, Text, TextInput } from "@mantine/core";
import { api } from "./api";
import type { Features, Status } from "./types";

type Snapshot=Pick<Status,"lastfm"> & NonNullable<Status["integrations"]>;
type Props={features:Features;update:(patch:Partial<Features>)=>void};
export function IntegrationPanel({features,update}:Props){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[token,setToken]=useState(""),[clientId,setClientId]=useState(features.discordClientId),[enabled,setEnabled]=useState(features.discordEnabled),[activity,setActivity]=useState(features.discordActivity),[buttons,setButtons]=useState(features.discordShowButtons),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const refresh=()=>api<Snapshot>("integrations").then(setSnapshot).catch(e=>setError(e instanceof Error?e.message:"Status integrasi tidak tersedia"));
 useEffect(()=>{void refresh()},[]);
 async function run(task:()=>Promise<unknown>){setBusy(true);setError("");try{await task();await refresh()}catch(e){setError(e instanceof Error?e.message:"Perubahan integrasi gagal")}finally{setBusy(false)}}
 async function setListenBrainz(enabled:boolean){await api("integrations/listenbrainz",{enabled},"PUT");update({listenBrainzEnabled:enabled})}
 return <Stack gap="lg" className="integration-panel">
  <section><Group justify="space-between"><div><Text fw={700}>ListenBrainz</Text><Text size="sm" c="dimmed">Kirim playing-now dan lagu yang memenuhi ambang dengar.</Text></div><Badge color={snapshot?.listenbrainz.configured?"green":"gray"}>{snapshot?.listenbrainz.configured?"Token tersimpan":"Belum dikonfigurasi"}</Badge></Group>
   <PasswordInput label="ListenBrainz user token" value={token} onChange={e=>setToken(e.currentTarget.value)} autoComplete="new-password" description="Token hanya dikirim ke backend dan disimpan melalui DPAPI; tidak masuk ke preferensi browser."/>
   <Group><Button loading={busy} disabled={!token} onClick={()=>void run(async()=>{try{await api("integrations/listenbrainz",{token,enabled:true},"PUT");update({listenBrainzEnabled:true})}finally{setToken("")}})}>Simpan token & aktifkan</Button><Switch label="Aktif" checked={features.listenBrainzEnabled} disabled={!snapshot?.listenbrainz.configured||busy} onChange={e=>void run(()=>setListenBrainz(e.currentTarget.checked))}/></Group>
   {snapshot?.listenbrainz.configured&&<Group><Switch label="Jeda kiriman" checked={snapshot.listenbrainz.paused} disabled={busy} onChange={e=>void run(()=>api("integrations/listenbrainz/pause",{paused:e.currentTarget.checked}))}/><Text size="sm">{snapshot.listenbrainz.pending} kiriman menunggu</Text><Button color="red" variant="light" loading={busy} onClick={()=>void run(()=>api("integrations/listenbrainz",undefined,"DELETE"))}>Putuskan & hapus antrean</Button></Group>}
   {snapshot?.listenbrainz.error&&<Alert color="yellow">{snapshot.listenbrainz.error}</Alert>}
  </section>
  <section><Group justify="space-between"><div><Text fw={700}>Discord Rich Presence</Text><Text size="sm" c="dimmed">Tampilkan lagu pada aktivitas Discord Desktop.</Text></div><Badge color={snapshot?.discord.connected?"green":snapshot?.discord.configured?"yellow":"gray"}>{snapshot?.discord.connected?"Terhubung":snapshot?.discord.configured?"Menunggu Discord":"Belum dikonfigurasi"}</Badge></Group>
   <TextInput label="Application ID" inputMode="numeric" maxLength={20} value={clientId} onChange={e=>setClientId(e.currentTarget.value.replace(/\D/g,"").slice(0,20))} description="ID aplikasi Discord, bukan secret."/>
   <Group><Switch label="Aktif" checked={enabled} onChange={e=>setEnabled(e.currentTarget.checked)}/><Select label="Aktivitas" data={[{value:"track",label:"Lagu"},{value:"artist",label:"Artis"},{value:"app",label:"Aplikasi"}]} value={activity} onChange={v=>v&&setActivity(v as Features["discordActivity"])} /><Checkbox label="Tombol buka lagu" checked={buttons} onChange={e=>setButtons(e.currentTarget.checked)}/></Group>
   <Button loading={busy} disabled={enabled&&clientId.length<17} onClick={()=>void run(async()=>{await api("integrations/discord",{enabled,clientId,activity,showButtons:buttons});update({discordEnabled:enabled,discordClientId:clientId,discordActivity:activity,discordShowButtons:buttons})})}>Simpan Discord</Button>{snapshot?.discord.error&&<Alert color="yellow">{snapshot.discord.error}</Alert>}
  </section>
  <section><Text fw={700}>Ambang scrobble</Text><Text size="sm" c="dimmed">Ambang tambahan hanya menaikkan aturan dasar (&gt;30 detik dan setengah durasi, maksimum 4 menit).</Text>
   <Text size="sm">Durasi track minimum · {features.scrobbleMinTrackSeconds}s</Text><Slider min={0} max={600} step={5} value={features.scrobbleMinTrackSeconds} onChange={v=>update({scrobbleMinTrackSeconds:v})} aria-label="Durasi track minimum scrobble"/>
   <Text size="sm">Waktu dengar minimum · {features.scrobbleMinListenedSeconds}s</Text><Slider min={0} max={240} step={5} value={features.scrobbleMinListenedSeconds} onChange={v=>update({scrobbleMinListenedSeconds:v})} aria-label="Waktu dengar minimum scrobble"/>
   <Text size="sm">Persentase dengar minimum · {features.scrobbleMinPercent}%</Text><Slider min={0} max={100} step={5} value={features.scrobbleMinPercent} onChange={v=>update({scrobbleMinPercent:v})} aria-label="Persentase minimum scrobble"/>
   <Checkbox label="Gunakan artis utama hanya saat feat. tercantum" checked={features.scrobblePrimaryArtist} onChange={e=>update({scrobblePrimaryArtist:e.currentTarget.checked})}/>
  </section>
  {error&&<Alert color="red" role="alert">{error}</Alert>}
 </Stack>
}
