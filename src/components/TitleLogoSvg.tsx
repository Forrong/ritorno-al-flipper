export function TitleLogoSvg() {
  return (
    <svg
      viewBox="0 0 680 210"
      className="w-full max-w-[540px] h-auto drop-shadow-[0_10px_28px_rgba(255,95,0,0.45)]"
      aria-label="Ritorno al Flipper — DeLorean 88 MPH"
    >
      <defs>
        <linearGradient id="bttf-orange" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff36b" />
          <stop offset="45%" stopColor="#ff8800" />
          <stop offset="100%" stopColor="#e61c00" />
        </linearGradient>
        <linearGradient id="bttf-cyan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#18b6ff" />
          <stop offset="50%" stopColor="#8bf7ff" />
          <stop offset="100%" stopColor="#18b6ff" />
        </linearGradient>
        <linearGradient id="bttf-chrome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="52%" stopColor="#334155" />
          <stop offset="100%" stopColor="#e2e8f0" />
        </linearGradient>
      </defs>

      {/* Skewed Retro Speed Arrow Backdrop */}
      <g transform="skewX(-12) translate(32, 0)">
        <path
          d="M 28 36 L 610 18 L 575 84 L 18 96 Z"
          fill="#09132e"
          stroke="url(#bttf-cyan)"
          strokeWidth="3"
        />
        <path
          d="M 48 92 L 622 80 L 584 156 L 26 168 Z"
          fill="#120b1e"
          stroke="#ff6a00"
          strokeWidth="3.5"
        />

        {/* Top Line: RITORNO AL */}
        <text
          x="312"
          y="74"
          textAnchor="middle"
          fontFamily="Orbitron, sans-serif"
          fontWeight="900"
          fontSize="44"
          letterSpacing="5"
          fill="url(#bttf-chrome)"
          stroke="#060c1f"
          strokeWidth="2"
        >
          RITORNO AL
        </text>

        {/* Main Line: FLIPPER */}
        <text
          x="318"
          y="142"
          textAnchor="middle"
          fontFamily="Orbitron, sans-serif"
          fontWeight="900"
          fontSize="68"
          letterSpacing="6"
          fill="url(#bttf-orange)"
          stroke="#130500"
          strokeWidth="3"
        >
          FLIPPER
        </text>
      </g>

      {/* Bottom Badge: DELOREAN 88 MPH */}
      <g transform="translate(185, 162)">
        <rect
          x="0"
          y="0"
          width="310"
          height="34"
          rx="4"
          fill="#070c1b"
          stroke="#2ce6ff"
          strokeWidth="2"
        />
        <text
          x="155"
          y="23"
          textAnchor="middle"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="800"
          fontSize="16"
          letterSpacing="3"
          fill="#2ce6ff"
        >
          DELOREAN DMC-12 · 88 MPH
        </text>
      </g>
    </svg>
  );
}
