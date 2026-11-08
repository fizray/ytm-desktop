export type Fade={from:HTMLAudioElement;to:HTMLAudioElement;started:number;duration:number;fromVolume:number;toVolume:number;cancel:()=>void};
export function volumes(progress:number,volume:number){const p=Math.min(1,Math.max(0,progress))*Math.PI/2;return{from:Math.cos(p)*volume,to:Math.sin(p)*volume}}
export function ramp(fade:Fade,now:number){const p=(now-fade.started)/fade.duration;const v=volumes(p,fade.fromVolume);fade.from.volume=v.from;fade.to.volume=v.to;return p>=1}
