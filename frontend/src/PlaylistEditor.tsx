import {useEffect,useRef,useState} from 'react';
import {Alert,Button,Group,Modal,Select,Stack,Text,Textarea,TextInput} from '@mantine/core';
import {api} from './api';
import {t} from './i18n';

export type PlaylistAction={kind:'create'}|{kind:'edit'|'delete';id:string;title:string};
type Privacy='PRIVATE'|'UNLISTED'|'PUBLIC';
export function PlaylistEditor({action,language,onClose,onSaved}:{action:PlaylistAction;language:string;onClose:()=>void;onSaved:()=>void}){
 const [title,setTitle]=useState(action.kind==='create'?'':action.title);
 const [description,setDescription]=useState('');
 const [privacy,setPrivacy]=useState<Privacy|''>(action.kind==='create'?'PRIVATE':'');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 const label=action.kind==='create'?'createPlaylist':action.kind==='edit'?'editPlaylist':'deletePlaylist';
 async function submit(){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{
   if(action.kind==='create'){
    const result=await api<{playlistId:string}>('playlist/create',{title:title.trim(),description,privacy});
    if(!result.playlistId)throw new Error(t(language,'playlistMissingId'));
   }else if(action.kind==='edit'){
    await api('playlist',{playlistId:action.id,title:title.trim(),...(privacy?{privacy}:{})},'PATCH');
   }else await api(`playlist?id=${encodeURIComponent(action.id)}`,undefined,'DELETE');
   if(mounted.current)onSaved();
  }catch(value){if(mounted.current)setError(value instanceof Error?value.message:t(language,'playlistSaveFailed'))}
  finally{pending.current=false;if(mounted.current)setBusy(false)}
 }
 return <Modal opened onClose={()=>{if(!busy)onClose()}} closeOnClickOutside={!busy} closeOnEscape={!busy} withCloseButton={!busy} title={t(language,label)} centered>
  <form onSubmit={event=>{event.preventDefault();void submit()}}><Stack>
   {action.kind==='delete'?<Text>{t(language,'deletePlaylistPrompt')} <strong>{action.title}</strong></Text>:<>
    <TextInput label={t(language,'playlistName')} value={title} onChange={event=>setTitle(event.currentTarget.value)} maxLength={150} required disabled={busy} autoFocus/>
    {action.kind==='create'&&<Textarea label={t(language,'playlistDescription')} value={description} onChange={event=>setDescription(event.currentTarget.value)} maxLength={5000} disabled={busy}/>}
    <Select label={t(language,'playlistPrivacy')} value={privacy} allowDeselect={false} disabled={busy} data={[
     ...(action.kind==='edit'?[{value:'',label:t(language,'keepPrivacy')}]:[]),
     {value:'PRIVATE',label:t(language,'privatePlaylist')},{value:'UNLISTED',label:t(language,'unlistedPlaylist')},{value:'PUBLIC',label:t(language,'publicPlaylist')},
    ]} onChange={value=>{if(value===''||value==='PRIVATE'||value==='UNLISTED'||value==='PUBLIC')setPrivacy(value)}}/>
   </>}
   {error&&<Alert color="red" role="alert">{error}</Alert>}
   <Group justify="flex-end"><Button variant="default" onClick={onClose} disabled={busy}>{t(language,'cancel')}</Button><Button type="submit" color={action.kind==='delete'?'red':undefined} loading={busy} disabled={action.kind!=='delete'&&(!title.trim()||/[<>]/.test(title))}>{t(language,action.kind==='create'?'create':action.kind==='delete'?'deletePlaylist':'save')}</Button></Group>
  </Stack></form>
 </Modal>;
}
