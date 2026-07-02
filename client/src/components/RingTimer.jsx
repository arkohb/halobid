import { useEffect, useRef, useState } from "react";

/**
 * HaloBid signature timer.
 * A gold auction ring that drains as the bid window closes,
 * turns red and pulses in the final 5 seconds — Copart counter energy.
 */
export default function RingTimer({ endsAt, windowMs = 15000, size = 260, children }) {
  const [now, setNow] = useState(Date.now());
  const raf = useRef();

  useEffect(() => {
    const tick = () => { setNow(Date.now()); raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const remaining = Math.max(0, (endsAt || 0) - now);
  const frac = windowMs ? Math.min(1, remaining / windowMs) : 0;
  const secs = remaining / 1000;
  const critical = secs > 0 && secs <= 5;

  const stroke = 10;
  const r = (size - stroke * 2) / 2;
  const C = 2 * Math.PI * r;

  return (
    <div className="relative inline-block" style={{ width: size, height: size }}>
      <svg width={size} height={size} className={critical ? "ring-critical" : ""}>
        <defs>
          <linearGradient id="haloGold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E9C763" />
            <stop offset="55%" stopColor="#C9A227" />
            <stop offset="100%" stopColor="#8F6E14" />
          </linearGradient>
          <linearGradient id="haloRed" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E86A50" />
            <stop offset="100%" stopColor="#A33122" />
          </linearGradient>
        </defs>
        {/* track */}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#3A3222" strokeWidth={stroke} />
        {/* tick marks like an auction clock */}
        {Array.from({ length: 60 }).map((_, i) => {
          const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
          const r1 = r - 7, r2 = r - (i % 5 === 0 ? 15 : 11);
          return (
            <line key={i}
              x1={size / 2 + r1 * Math.cos(a)} y1={size / 2 + r1 * Math.sin(a)}
              x2={size / 2 + r2 * Math.cos(a)} y2={size / 2 + r2 * Math.sin(a)}
              stroke={i % 5 === 0 ? "#CFC3A6" : "#3A3222"} strokeWidth="1.5" opacity="0.6" />
          );
        })}
        {/* draining arc */}
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={critical ? "url(#haloRed)" : "url(#haloGold)"}
          strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - frac)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dashoffset 120ms linear" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
        {children}
        <div className={`font-mono font-bold tabular-nums leading-none mt-1 ${critical ? "text-sold" : "text-goldBright"}`}
          style={{ fontSize: size * 0.17 }}>
          {secs.toFixed(1)}
          <span className="text-sand/60" style={{ fontSize: size * 0.06 }}> s</span>
        </div>
      </div>
    </div>
  );
}
