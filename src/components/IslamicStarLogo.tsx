interface IslamicStarLogoProps {
  className?: string;
}

export function IslamicStarLogo({className = 'h-9 w-9'}: IslamicStarLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="alBayanEmerald" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1A6539" />
          <stop offset="100%" stopColor="#0E3F22" />
        </linearGradient>
        <linearGradient id="alBayanGold" x1="14" y1="14" x2="50" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F3DC9B" />
          <stop offset="50%" stopColor="#D6AE5A" />
          <stop offset="100%" stopColor="#B88933" />
        </linearGradient>
      </defs>

      {/* Rounded emerald medallion */}
      <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#alBayanEmerald)" />
      <rect
        x="4.5"
        y="4.5"
        width="55"
        height="55"
        rx="11.5"
        stroke="url(#alBayanGold)"
        strokeOpacity="0.4"
        strokeWidth="1"
      />

      {/* Outer Rub el Hizb interlaced 8-point star */}
      <g transform="translate(32 32)">
        <rect
          x="-15.5"
          y="-15.5"
          width="31"
          height="31"
          rx="1.5"
          stroke="url(#alBayanGold)"
          strokeWidth="2.2"
          fill="#14532D"
          fillOpacity="0.35"
        />
        <rect
          x="-15.5"
          y="-15.5"
          width="31"
          height="31"
          rx="1.5"
          transform="rotate(45)"
          stroke="url(#alBayanGold)"
          strokeWidth="2.2"
          fill="#14532D"
          fillOpacity="0.35"
        />

        {/* Sharp inner 8-pointed star polygon */}
        <polygon
          points="0,-16 4.2,-5.8 11.3,-11.3 5.8,-4.2 16,0 5.8,4.2 11.3,11.3 4.2,5.8 0,16 -4.2,5.8 -11.3,11.3 -5.8,4.2 -16,0 -5.8,-4.2 -11.3,-11.3 -4.2,-5.8"
          fill="#FBF9F5"
          fillOpacity="0.95"
          stroke="url(#alBayanGold)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />

        {/* Center octagon jewel */}
        <circle cx="0" cy="0" r="5" fill="#14532D" stroke="url(#alBayanGold)" strokeWidth="1.4" />
        <circle cx="0" cy="0" r="2.1" fill="#F3DC9B" />
      </g>
    </svg>
  );
}
