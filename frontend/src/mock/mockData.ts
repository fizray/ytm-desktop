export interface MockLyricLine {
  time: number; // in seconds
  text: string;
  translation?: string;
  romaji?: string;
}

export interface MockArtistInfo {
  name: string;
  avatarUrl: string;
  headerUrl: string;
  monthlyListeners: string;
  bio: string;
  genres: string[];
  verified: boolean;
}

export interface MockTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: number;
  duration: number; // in seconds
  coverUrl: string;
  canvasVideoUrl?: string; // Looping motion video URL
  accentColor: string; // Base HEX for ambient theming
  secondaryColor: string;
  audioQuality: string;
  bitrate: string;
  format: string;
  codec: string;
  sampleRate: string;
  bitDepth: string;
  replayGain: string;
  lyrics: MockLyricLine[];
  artistInfo: MockArtistInfo;
  credits: {
    producers: string[];
    writers: string[];
    mixing: string;
  };
}

export interface MockShelf {
  id: string;
  title: string;
  subtitle: string;
  tracks: MockTrack[];
}

export interface MockPin {
  id: string;
  name: string;
  type: "artist" | "playlist" | "radio";
  imageUrl: string;
}

function createSvgCover(svg: string): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg.trim());
}

export const SVG_ARTWORK_1 = createSvgCover(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500">
  <defs>
    <linearGradient id="bg1" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0c0d12"/>
      <stop offset="100%" stop-color="#161822"/>
    </linearGradient>
    <linearGradient id="warmLine" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#f07169"/>
      <stop offset="100%" stop-color="#ff9f1c"/>
    </linearGradient>
  </defs>
  <rect width="500" height="500" fill="url(#bg1)"/>
  <g opacity="0.12" stroke="#ffffff" stroke-width="1">
    <line x1="50" y1="50" x2="450" y2="50"/>
    <line x1="50" y1="150" x2="450" y2="150"/>
    <line x1="50" y1="250" x2="450" y2="250"/>
    <line x1="50" y1="350" x2="450" y2="350"/>
    <line x1="50" y1="450" x2="450" y2="450"/>
    <line x1="50" y1="50" x2="50" y2="450"/>
    <line x1="250" y1="50" x2="250" y2="450"/>
    <line x1="450" y1="50" x2="450" y2="450"/>
  </g>
  <circle cx="340" cy="220" r="110" fill="none" stroke="#252836" stroke-width="2"/>
  <circle cx="340" cy="220" r="70" fill="none" stroke="url(#warmLine)" stroke-width="2.5" stroke-dasharray="6 4"/>
  <circle cx="340" cy="220" r="8" fill="#f07169"/>
  <g transform="translate(60, 310)">
    <rect x="0" y="30" width="6" height="40" fill="#f07169"/>
    <rect x="12" y="10" width="6" height="60" fill="#f07169"/>
    <rect x="24" y="24" width="6" height="46" fill="#ff9f1c"/>
    <rect x="36" y="5" width="6" height="65" fill="#f07169"/>
    <rect x="48" y="20" width="6" height="50" fill="#ff9f1c"/>
    <rect x="60" y="38" width="6" height="32" fill="#f07169"/>
  </g>
  <text x="60" y="110" fill="#f8fafc" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="900" font-size="34" letter-spacing="-0.5">CHRONICLES</text>
  <text x="60" y="145" fill="#ff9f1c" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="700" font-size="20" letter-spacing="4">OF VELOCITY</text>
  <text x="60" y="415" fill="#f8fafc" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="700" font-size="14" letter-spacing="1.5">AETHERIA · FEAT. NEON BLOOM</text>
  <text x="60" y="435" fill="#94a3b8" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="500" font-size="12" letter-spacing="1">STUDIO MASTER · 24-BIT 48KHZ · ISSUE 2026</text>
  <rect x="375" y="55" width="70" height="24" rx="4" fill="#252836"/>
  <text x="410" y="71" fill="#f07169" font-family="monospace" font-size="11" font-weight="700" text-anchor="middle">WASAPI</text>
</svg>
`);

export const SVG_ARTWORK_2 = createSvgCover(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500">
  <defs>
    <linearGradient id="bg2" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#1c1917"/>
      <stop offset="100%" stop-color="#292524"/>
    </linearGradient>
    <linearGradient id="sun" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#fbbf24"/>
      <stop offset="100%" stop-color="#d97706"/>
    </linearGradient>
  </defs>
  <rect width="500" height="500" fill="url(#bg2)"/>
  <circle cx="250" cy="230" r="150" fill="none" stroke="#44403c" stroke-width="1.5"/>
  <circle cx="250" cy="230" r="120" fill="none" stroke="#57534e" stroke-width="1"/>
  <circle cx="250" cy="230" r="90" fill="none" stroke="#44403c" stroke-width="1.5"/>
  <path d="M 130 230 A 120 120 0 0 1 370 230 Z" fill="url(#sun)" opacity="0.85"/>
  <circle cx="250" cy="230" r="28" fill="#1c1917"/>
  <circle cx="250" cy="230" r="6" fill="#fbbf24"/>
  <text x="60" y="90" fill="#a8a29e" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="600" font-size="12" letter-spacing="4">FOLK TAPESTRY VOL. II</text>
  <text x="60" y="410" fill="#f5f5f4" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="800" font-size="30" letter-spacing="-0.5">SUNKEN GARDENS</text>
  <text x="60" y="438" fill="#d97706" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="600" font-size="15" letter-spacing="1">JULIAN SOLSTICE</text>
  <rect x="370" y="410" width="70" height="24" rx="4" fill="#44403c"/>
  <text x="405" y="426" fill="#f5f5f4" font-family="monospace" font-size="10" font-weight="700" text-anchor="middle">ACOUSTIC</text>
</svg>
`);

export const SVG_ARTWORK_3 = createSvgCover(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500">
  <defs>
    <linearGradient id="bg3" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090d16"/>
      <stop offset="100%" stop-color="#131c2e"/>
    </linearGradient>
  </defs>
  <rect width="500" height="500" fill="url(#bg3)"/>
  <g opacity="0.18" stroke="#38bdf8" stroke-width="1.2">
    <line x1="80" y1="40" x2="40" y2="240"/>
    <line x1="160" y1="20" x2="120" y2="220"/>
    <line x1="240" y1="50" x2="200" y2="250"/>
    <line x1="320" y1="30" x2="280" y2="230"/>
    <line x1="400" y1="60" x2="360" y2="260"/>
    <line x1="480" y1="20" x2="440" y2="220"/>
  </g>
  <rect x="360" y="60" width="70" height="150" fill="#1e293b" rx="4"/>
  <text x="395" y="105" fill="#38bdf8" font-family="'Segoe UI Variable', system-ui, sans-serif" font-size="28" font-weight="900" text-anchor="middle">雨</text>
  <text x="395" y="145" fill="#f8fafc" font-family="'Segoe UI Variable', system-ui, sans-serif" font-size="28" font-weight="900" text-anchor="middle">の</text>
  <text x="395" y="185" fill="#38bdf8" font-family="'Segoe UI Variable', system-ui, sans-serif" font-size="28" font-weight="900" text-anchor="middle">東京</text>
  <rect x="60" y="330" width="80" height="4" fill="#fb923c"/>
  <text x="60" y="315" fill="#38bdf8" font-family="'Segoe UI Variable', system-ui, sans-serif" font-weight="700" font-size="14" letter-spacing="3">SHINJUKU AFTER HOURS</text>
  <text x="60" y="380" fill="#f8fafc" font-family="'Segoe UI Variable', system-ui, sans-serif" font-weight="800" font-size="34" letter-spacing="-0.5">TOKYO RAIN</text>
  <text x="60" y="415" fill="#94a3b8" font-family="'Segoe UI Variable', system-ui, sans-serif" font-weight="600" font-size="16" letter-spacing="1">MIRAI SOUNDSCAPES (未来)</text>
  <text x="60" y="445" fill="#848d97" font-family="monospace" font-size="12">LPCM 24-BIT / 96 KHZ · BIT-PERFECT</text>
</svg>
`);

export const SVG_ARTWORK_4 = createSvgCover(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500" width="500" height="500">
  <defs>
    <linearGradient id="bg4" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#141416"/>
      <stop offset="100%" stop-color="#1e1e24"/>
    </linearGradient>
  </defs>
  <rect width="500" height="500" fill="url(#bg4)"/>
  <rect x="180" y="100" width="40" height="240" fill="#2d2d38"/>
  <rect x="235" y="70" width="50" height="270" fill="#424252"/>
  <rect x="300" y="130" width="35" height="210" fill="#2d2d38"/>
  <path d="M 80 280 Q 200 240, 260 280 T 420 280" fill="none" stroke="#94a3b8" stroke-width="2" opacity="0.6"/>
  <text x="60" y="80" fill="#8b949e" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="700" font-size="12" letter-spacing="5">OPUS NO. 04</text>
  <text x="60" y="410" fill="#f4f4f5" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="800" font-size="28" letter-spacing="-0.5">FJORDS IN MONOLITH</text>
  <text x="60" y="440" fill="#a1a1aa" font-family="'Segoe UI Variable', -apple-system, sans-serif" font-weight="600" font-size="14" letter-spacing="2">KLARHED ENSEMBLE · OSLO</text>
  <rect x="370" y="415" width="70" height="22" rx="3" fill="#27272a"/>
  <text x="405" y="430" fill="#e4e4e7" font-family="monospace" font-size="10" font-weight="700" text-anchor="middle">MQA MASTER</text>
</svg>
`);

export const MOCK_TRACKS: MockTrack[] = [
  {
    id: "track-1",
    title: "Midnight City Lights",
    artist: "Aetheria feat. Neon Bloom",
    album: "Chronicles of Velocity",
    year: 2026,
    duration: 214,
    coverUrl: SVG_ARTWORK_1,
    accentColor: "#f07169",
    secondaryColor: "#e05349",
    audioQuality: "Hi-Res Lossless 24-bit / 48 kHz",
    bitrate: "920 kbps (FLAC)",
    format: "WASAPI Exclusive",
    codec: "FLAC / PCM 32-bit Float",
    sampleRate: "48,000 Hz",
    bitDepth: "24-bit integer padded to 32-bit float",
    replayGain: "-4.2 dB (Integrated LUFS -14.1)",
    lyrics: [
      { time: 0, text: "[Instrumental Synth Intro]" },
      { time: 8, text: "Neon reflections on the wet asphalt" },
      { time: 14, text: "We chase the shadows that we left behind" },
      { time: 21, text: "Electric currents running through our veins" },
      { time: 27, text: "A frequency no radar could ever find" },
      { time: 34, text: "Hold tight, we are breaking the sound barrier" },
      { time: 42, text: "Midnight city lights burning like a flare" },
      { time: 49, text: "We do not need a map where the skyline bends" },
      { time: 56, text: "Just you and me until the midnight ends" },
      { time: 64, text: "[Analog Modular Bridge]" },
      { time: 78, text: "Glow in the dark, dancing in stereo" },
      { time: 85, text: "Signals colliding as we let it go" },
      { time: 92, text: "Lost in the static of a midnight dream" },
      { time: 100, text: "Nothing is ever quite what it seems" },
      { time: 108, text: "Midnight city lights burning in the sky" },
      { time: 116, text: "Watch the stars fade as the cars pass by" },
    ],
    artistInfo: {
      name: "Aetheria",
      avatarUrl: SVG_ARTWORK_1,
      headerUrl: SVG_ARTWORK_1,
      monthlyListeners: "3,482,910",
      bio: "Electronic producer and sound designer fusing analog modular synths with emotive modern vocal chops. Based in Tokyo and Berlin.",
      genres: ["Synthwave", "Cyberpunk", "Melodic Bass"],
      verified: true,
    },
    credits: {
      producers: ["Aetheria", "Kavinsky Sound Labs"],
      writers: ["Elena Rostova", "Kai Vance"],
      mixing: "Sterling Sound NYC (Dolby Atmos Mastered)",
    },
  },
  {
    id: "track-2",
    title: "Golden Hour Reverie",
    artist: "Julian Solstice",
    album: "Sunken Gardens",
    year: 2025,
    duration: 186,
    coverUrl: SVG_ARTWORK_2,
    accentColor: "#d97706",
    secondaryColor: "#b45309",
    audioQuality: "CD Quality 16-bit / 44.1 kHz",
    bitrate: "320 kbps (Opus Relay)",
    format: "Shared WebView Mixer",
    codec: "Opus Audio Codec (RFC 6716)",
    sampleRate: "44,100 Hz",
    bitDepth: "16-bit signed integer",
    replayGain: "-1.8 dB (Integrated LUFS -13.8)",
    lyrics: [
      { time: 0, text: "[Warm Acoustic Guitar Prelude]" },
      { time: 6, text: "Sunlight spilling on the hardwood floor" },
      { time: 13, text: "Coffee is turning cold by the garden door" },
      { time: 20, text: "Time moves slower when you are by my side" },
      { time: 27, text: "Nowhere to run and nowhere to hide" },
      { time: 35, text: "Golden hour washing all the dust away" },
      { time: 42, text: "Whisper the words you never dared to say" },
      { time: 50, text: "If this is autumn, let the leaves all fall" },
      { time: 58, text: "We built a kingdom inside four quiet walls" },
    ],
    artistInfo: {
      name: "Julian Solstice",
      avatarUrl: SVG_ARTWORK_2,
      headerUrl: SVG_ARTWORK_2,
      monthlyListeners: "1,290,440",
      bio: "Folk-pop songwriter crafting acoustic tapestries with fingerstyle guitar and intimate storytelling.",
      genres: ["Indie Folk", "Acoustic Pop", "Chamber Folk"],
      verified: true,
    },
    credits: {
      producers: ["Julian Solstice", "Sarah Jenkins"],
      writers: ["Julian Solstice"],
      mixing: "Abbey Road Studios, London",
    },
  },
  {
    id: "track-3",
    title: "Tokyo Rain (雨の東京)",
    artist: "Mirai Soundscapes (未来)",
    album: "Shinjuku After Hours",
    year: 2026,
    duration: 245,
    coverUrl: SVG_ARTWORK_3,
    accentColor: "#0284c7",
    secondaryColor: "#0369a1",
    audioQuality: "Studio Master 24-bit / 96 kHz",
    bitrate: "1,411 kbps (Uncompressed PCM)",
    format: "WASAPI Exclusive Bit-Perfect",
    codec: "LPCM 24-bit / 96 kHz",
    sampleRate: "96,000 Hz",
    bitDepth: "24-bit uncompressed",
    replayGain: "-3.5 dB (Integrated LUFS -14.0)",
    lyrics: [
      { time: 0, text: "[Rainfall and Lo-Fi Vinyl Crackle]" },
      { time: 10, text: "雨が降る夜の街で", romaji: "Ame ga furu yoru no machi de", translation: "In the rainy night streets" },
      { time: 18, text: "傘を閉じて君を待つ", romaji: "Kasa o tojite kimi o matsu", translation: "Closing my umbrella, waiting for you" },
      { time: 26, text: "街灯の光が水たまりに揺れる", romaji: "Gaitou no hikari ga mizutamari ni yureru", translation: "Streetlights trembling in the puddles" },
      { time: 35, text: "言えなかった言葉を探している", romaji: "Ienakatta kotoba o sagashite iru", translation: "Searching for the words I could not say" },
      { time: 45, text: "Tokyo rain, wash the memories clean", translation: "Tokyo rain, wash the memories clean" },
      { time: 54, text: "In every quiet alley where we have been", translation: "In every quiet alley where we have been" },
    ],
    artistInfo: {
      name: "Mirai Soundscapes",
      avatarUrl: SVG_ARTWORK_3,
      headerUrl: SVG_ARTWORK_3,
      monthlyListeners: "2,105,700",
      bio: "City Pop revivalist blending lush Yamaha DX7 keys, nostalgic jazz chords, and modern basslines.",
      genres: ["City Pop", "Lo-Fi Beats", "Future Funk"],
      verified: true,
    },
    credits: {
      producers: ["Kenji Takahashi", "Mirai"],
      writers: ["Kenji Takahashi"],
      mixing: "Victor Studio, Tokyo",
    },
  },
  {
    id: "track-4",
    title: "Nordic Minimalist Flow",
    artist: "Klarhed Ensemble",
    album: "Fjords in Monolith",
    year: 2026,
    duration: 310,
    coverUrl: SVG_ARTWORK_4,
    accentColor: "#475569",
    secondaryColor: "#334155",
    audioQuality: "Master Quality Authenticated 24-bit / 88.2 kHz",
    bitrate: "1,120 kbps (FLAC)",
    format: "WASAPI Exclusive",
    codec: "FLAC / MQA Master",
    sampleRate: "88,200 Hz",
    bitDepth: "24-bit Studio",
    replayGain: "-0.5 dB (Integrated LUFS -16.2)",
    lyrics: [
      { time: 0, text: "[Deep Cello Drone and Felt Piano Tone]" },
      { time: 24, text: "Silence settles on the frozen fjord" },
      { time: 48, text: "A breath of mist against the granite ridge" },
      { time: 75, text: "Echoes of winter in every stone" },
      { time: 110, text: "Here we find stillness untouched by time" },
    ],
    artistInfo: {
      name: "Klarhed Ensemble",
      avatarUrl: SVG_ARTWORK_4,
      headerUrl: SVG_ARTWORK_4,
      monthlyListeners: "850,230",
      bio: "Contemporary classical ensemble from Oslo exploring acoustic resonance, felt piano harmonics, and tape degradation.",
      genres: ["Modern Classical", "Post-Minimalism", "Ambient"],
      verified: true,
    },
    credits: {
      producers: ["Soren Lindqvist"],
      writers: ["Soren Lindqvist", "Astrid Heldal"],
      mixing: "Rainbow Studio, Oslo",
    },
  },
];

export const MOCK_SHELVES: MockShelf[] = [
  {
    id: "shelf-listen-again",
    title: "Listen Again",
    subtitle: "Heavy rotation based on your desktop workspace sessions",
    tracks: [MOCK_TRACKS[0], MOCK_TRACKS[1], MOCK_TRACKS[2], MOCK_TRACKS[3]],
  },
  {
    id: "shelf-deep-focus",
    title: "Deep Work and Code Sessions",
    subtitle: "Lossless instrumental flow with zero vocal distraction",
    tracks: [MOCK_TRACKS[3], MOCK_TRACKS[2], MOCK_TRACKS[0], MOCK_TRACKS[1]],
  },
  {
    id: "shelf-recent-favorites",
    title: "Recently Added to Library",
    subtitle: "Saved high-fidelity albums and master recordings",
    tracks: [MOCK_TRACKS[1], MOCK_TRACKS[0], MOCK_TRACKS[3], MOCK_TRACKS[2]],
  },
];

export const MOCK_PINS: MockPin[] = [
  {
    id: "pin-1",
    name: "Aetheria",
    type: "artist",
    imageUrl: SVG_ARTWORK_1,
  },
  {
    id: "pin-2",
    name: "Mirai Soundscapes",
    type: "artist",
    imageUrl: SVG_ARTWORK_3,
  },
  {
    id: "pin-3",
    name: "Focus Station Mix",
    type: "radio",
    imageUrl: SVG_ARTWORK_2,
  },
  {
    id: "pin-4",
    name: "Nordic Minimal",
    type: "playlist",
    imageUrl: SVG_ARTWORK_4,
  },
];

export const MOCK_TELEMETRY = {
  wasapiMode: "WASAPI Exclusive Event-Driven",
  bufferLatencyMs: 4.8,
  bufferUnderruns: 0,
  cacheHitRatio: "98.4%",
  diskCacheUsedMb: 412,
  diskCacheMaxMb: 2048,
  gaplessQueuePreloaded: true,
  lastfmScrobbleStatus: "Active (Queued: 0)",
  listenBrainzStatus: "Synced (Token valid)",
};
