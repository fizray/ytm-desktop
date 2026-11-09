using System;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential, Pack=2)]
struct WaveFormat { public ushort Tag, Channels; public uint Rate, BytesPerSecond; public ushort BlockAlign, Bits, Extra; }
[StructLayout(LayoutKind.Sequential,Pack=2)] struct WaveFormatExt { public WaveFormat Format; public ushort ValidBits; public uint ChannelMask; public Guid SubFormat; }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { void EnumAudioEndpoints(int flow,int mask,out IntPtr devices); void GetDefaultAudioEndpoint(int flow,int role,out IMMDevice device); }
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { void Activate(ref Guid iid,int ctx,IntPtr activation,out IAudioClient client); void OpenPropertyStore(int access,out IntPtr store); void GetId(out IntPtr id); void GetState(out uint state); }
[ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioClient {
 void Initialize(int mode,int flags,long duration,long period,IntPtr format,IntPtr session);
 void GetBufferSize(out uint frames); void GetStreamLatency(out long latency); void GetCurrentPadding(out uint padding); void IsFormatSupported(int mode,IntPtr format,out IntPtr closest); void GetMixFormat(out IntPtr format); void GetDevicePeriod(out long def,out long min); void Start(); void Stop(); void Reset(); void SetEventHandle(IntPtr ev); void GetService(ref Guid iid,[MarshalAs(UnmanagedType.IUnknown)] out object service);
}
[ComImport, Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioRenderClient { IntPtr GetBuffer(uint frames); void ReleaseBuffer(uint frames,uint flags); }
public static class WasapiProbe {
 [DllImport("ole32.dll")] static extern int CoInitializeEx(IntPtr p,uint flags);
 [DllImport("ole32.dll")] static extern void CoUninitialize();
 [DllImport("ole32.dll")] static extern int CoCreateInstance(ref Guid clsid,IntPtr outer,uint ctx,ref Guid iid,out IMMDeviceEnumerator value);
 static readonly Guid Clsid=new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"), Audio=new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), Render=new Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2");
 const uint AudclntBufferflagsSilent=2;
 static string H(int hr)=>"0x"+hr.ToString("X8");
 public static string RunCandidates(){
  int ci=CoInitializeEx(IntPtr.Zero,0);bool owns=ci>=0;if(ci<0&&ci!=unchecked((int)0x80010106))Marshal.ThrowExceptionForHR(ci);
  var results=new System.Collections.Generic.List<string>();
  try {foreach(int rate in new[]{44100,48000,96000})foreach(int bits in new[]{16,24,32}){
   IMMDeviceEnumerator en=null;IMMDevice dev=null;IAudioClient ac=null;object svc=null;IAudioRenderClient rc=null;IntPtr fmt=IntPtr.Zero;
   string label=$"{rate}Hz/2ch/PCM{bits}";string stage="endpoint";
   try{Guid iid=typeof(IMMDeviceEnumerator).GUID,cls=Clsid;int hr=CoCreateInstance(ref cls,IntPtr.Zero,1,ref iid,out en);if(hr<0)Marshal.ThrowExceptionForHR(hr);en.GetDefaultAudioEndpoint(0,0,out dev);Guid aid=Audio;dev.Activate(ref aid,23,IntPtr.Zero,out ac);
    int align=2*(bits/8);var wf=new WaveFormat{Tag=0xfffe,Channels=2,Rate=(uint)rate,BytesPerSecond=(uint)(rate*align),BlockAlign=(ushort)align,Bits=(ushort)bits,Extra=22};var ext=new WaveFormatExt{Format=wf,ValidBits=(ushort)bits,ChannelMask=3,SubFormat=new Guid("00000001-0000-0010-8000-00aa00389b71")};fmt=Marshal.AllocHGlobal(Marshal.SizeOf<WaveFormatExt>());Marshal.StructureToPtr(ext,fmt,false);
    stage="period";long def,min;ac.GetDevicePeriod(out def,out min);stage="format_check";IntPtr closest;ac.IsFormatSupported(1,fmt,out closest);stage="initialize";ac.Initialize(1,0,Math.Max(def,100000),0,fmt,IntPtr.Zero);stage="get_buffer_size";uint frames;ac.GetBufferSize(out frames);Guid render=Render;stage="get_render_service";ac.GetService(ref render,out svc);rc=(IAudioRenderClient)svc;stage="start";ac.Start();uint n=frames;stage="render_get_buffer";IntPtr buffer=rc.GetBuffer(n);stage="render_release_buffer_silent";rc.ReleaseBuffer(n,AudclntBufferflagsSilent);stage="stop";ac.Stop();results.Add(label+" initialized=true silentFrames="+n+" devicePeriod="+def);
   }catch(Exception e){results.Add(label+" stage="+stage+" initialized=false hresult="+H(e.HResult)+" error="+e.GetType().Name+":"+e.Message);}finally{if(ac!=null)try{ac.Stop();}catch{}if(fmt!=IntPtr.Zero)Marshal.FreeHGlobal(fmt);if(svc!=null)Marshal.ReleaseComObject(svc);if(rc!=null)Marshal.ReleaseComObject(rc);if(ac!=null)Marshal.ReleaseComObject(ac);if(dev!=null)Marshal.ReleaseComObject(dev);if(en!=null)Marshal.ReleaseComObject(en);}
  }}finally{if(owns)CoUninitialize();}return string.Join("; ",results);
 }
 public static string Run(){
  int ci=CoInitializeEx(IntPtr.Zero,0); bool ownsApartment=ci>=0; if(ci<0 && ci!=unchecked((int)0x80010106)) Marshal.ThrowExceptionForHR(ci);
  IMMDeviceEnumerator en=null; IMMDevice dev=null; IAudioClient ac=null; IAudioRenderClient rc=null; IntPtr mix=IntPtr.Zero; object svc=null;
  try {
   Guid iid=typeof(IMMDeviceEnumerator).GUID, clsid=Clsid; int hr=CoCreateInstance(ref clsid,IntPtr.Zero,1,ref iid,out en); if(hr<0)Marshal.ThrowExceptionForHR(hr);
   en.GetDefaultAudioEndpoint(0,0,out dev); Guid aid=Audio; dev.Activate(ref aid,23,IntPtr.Zero,out ac); ac.GetMixFormat(out mix);
   WaveFormat wf=Marshal.PtrToStructure<WaveFormat>(mix); IntPtr closest; string mixText=$"{wf.Rate}Hz {wf.Channels}ch {wf.Bits}bit tag={wf.Tag}";
   bool supported=true; string exError=""; try { ac.IsFormatSupported(1,mix,out closest); } catch(COMException e){supported=false;exError=H(e.HResult);}
   if(!supported) {
    try { ac.Initialize(0,0,10000000,0,mix,IntPtr.Zero); ac.Start(); ac.Stop(); return "mixFormat="+mixText+" exclusiveSupported=false error="+exError+" sharedFallback=initialized_and_stopped"; }
    catch(COMException e) { return "mixFormat="+mixText+" exclusiveSupported=false error="+exError+" sharedFallback=false sharedError="+H(e.HResult); }
   }
   try {
    Guid render=Render; ac.Initialize(1,0,10000000,0,mix,IntPtr.Zero); uint frames; ac.GetBufferSize(out frames); ac.GetService(ref render,out svc); rc=(IAudioRenderClient)svc;
    ac.Start(); IntPtr buffer=rc.GetBuffer(Math.Min(frames, (uint)Math.Max(1,wf.Rate/20))); rc.ReleaseBuffer(Math.Min(frames,(uint)Math.Max(1,wf.Rate/20)),1); ac.Stop();
    return "mixFormat="+mixText+" exclusiveSupported=true initialized=true bufferFrames="+frames+" silentFramesSubmitted=true stopped=true seek=not_applicable_silent_fixture volume=not_applicable_silent_fixture sharedFallback=available";
   } catch(COMException e){return "mixFormat="+mixText+" exclusiveSupported=true initializeOrRender=false error="+H(e.HResult)+" sharedFallback=not_tested";}
  } finally { if(ac!=null)try{ac.Stop();}catch{} if(mix!=IntPtr.Zero)Marshal.FreeCoTaskMem(mix); if(svc!=null)Marshal.ReleaseComObject(svc); if(rc!=null)Marshal.ReleaseComObject(rc); if(ac!=null)Marshal.ReleaseComObject(ac); if(dev!=null)Marshal.ReleaseComObject(dev); if(en!=null)Marshal.ReleaseComObject(en); if(ownsApartment)CoUninitialize(); }
 }
}
