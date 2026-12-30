function Voice() {
  return <>
    <defs>
      <linearGradient id="voice-line" x2="1" y2="0">
        <stop stopColor="#629dff"/><stop offset=".45" stopColor="#dac9ff"/>
        <stop offset="1" stopColor="#e0a0ff"/>
      </linearGradient>
      <radialGradient id="voice-bg">
        <stop stopColor="#553ea0"/><stop offset="1" stopColor="#211d48"/>
      </radialGradient>
    </defs>
    <rect width="360" height="154" fill="url(#voice-bg)"/>
    <g transform="translate(0 11) scale(1 .82)" fill="none" stroke="url(#voice-line)" strokeWidth="1.25">
      {Array.from({ length: 28 }, (_, i) =>
        <path key={i} opacity={0.35 + i / 55}
          d={`M-12 77 C70 ${84 - 2*i} 48 ${100 + 3*i} 119 ${98 - 2*i}
            S183 ${7*i - 48} 224 ${128 - 3*i} S296 ${36 + i*4} 372 77`}/>)}
    </g>
  </>;
}

function Morning() {
  return <>
    <defs>
      <linearGradient id="morning-sky" x2="0" y2="1">
        <stop stopColor="#d97556"/><stop offset=".65" stopColor="#ffd391"/>
      </linearGradient>
    </defs>
    <rect width="360" height="154" fill="url(#morning-sky)"/>
    <circle cx="221" cy="72" r="42" fill="#ffefbd"/>
    <path d="M0 81 53 73 79 53 122 82 139 77 165 88 190 73 230 96 291 49 360 73V154H0Z" fill="#dc8458"/>
    <path d="m0 62 32 7 12 9 23 3 55 31 54-22 60 17 42-26 39-12 43-27v112H0Z" fill="#aa5142"/>
    <path d="m0 76 41 13 30 16 22-4 60 23 45-16 29 4 25-11 38-5 70-26v84H0Z" fill="#743843"/>
    <path d="M0 96q61 10 126 36l25-5 23 2 39-10 41 2 55-20 51-6v59H0Z" fill="#39243b"/>
    <path d="M94 41q5-1 8 3 3-5 8-5m6-11q4-1 7 2 3-4 7-4" stroke="#743843" strokeWidth="1.5" fill="none"/>
  </>;
}

function Lab() {
  return <>
    <defs>
      <pattern id="lab-grid" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="5" cy="7" r=".9" fill="#98f1dc" opacity=".34"/>
      </pattern>
    </defs>
    <rect width="360" height="154" fill="#0c3839"/>
    <rect width="360" height="154" fill="url(#lab-grid)"/>
    <g stroke="#58b8a3" strokeWidth="1.6" fill="none">
      <path d="M0 77h360M75 77c40 0 16-42 56-42h98c40 0 16 42 56 42M75 77c40 0 16 42 56 42h98c40 0 16-42 56-42"/>
      <path d="M131 35c28 0 21 42 49 42s21 42 49 42M131 119c28 0 21-42 49-42s21-42 49-42" />
    </g>
    {[[75,77],[131,35],[131,119],[229,35],[229,119],[285,77]].map(([x,y]) =>
      <circle key={x+"-"+y} cx={x} cy={y} r="7" fill="#0c3839" stroke="#97e2c6" strokeWidth="2" />)}
    <rect x="158" y="55" width="44" height="44" rx="12" fill="#b9f4d0"/>
    <path d="M180 61q2 14 16 16-14 2-16 16-2-14-16-16 14-2 16-16" fill="#0c3839"/>
  </>;
}

export default function Cover({ art }: { art: "voice" | "morning" | "lab" }) {
  return <svg viewBox="0 0 360 154" width="100%" aria-hidden="true">
    {art === "voice" ? <Voice /> : art === "morning" ? <Morning /> : <Lab />}
  </svg>;
}
