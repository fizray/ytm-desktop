const labels={
 id:{home:"Home",explore:"Jelajahi",library:"Koleksi",search:"Cari musik",lyrics:"Lirik",fullscreen:"Layar penuh",details:"Detail cover",queue:"Antrean",nowPlaying:"Sedang diputar",appearance:"Tampilan",language:"Bahasa"},
 en:{home:"Home",explore:"Explore",library:"Library",search:"Search music",lyrics:"Lyrics",fullscreen:"Fullscreen",details:"Cover details",queue:"Up next",nowPlaying:"Now Playing",appearance:"Appearance",language:"Language"},
} as const;
export function playerText(language:string,key:keyof typeof labels.id):string {return labels[language==="en"?"en":"id"][key]}
