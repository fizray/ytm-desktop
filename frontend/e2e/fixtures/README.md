# Streaming regression fixture

`silence.mp3` is original generated silence, not recorded or downloaded music.
60 seconds, mono, 8000 Hz, MP3 8 kbps. Used only by the test HTTP server; not bundled in the product.

Reproduce with:

```powershell
ffmpeg -f lavfi -i anullsrc=r=8000:cl=mono -t 60 -c:a libmp3lame -b:a 8k -write_xing 1 silence.mp3
```
