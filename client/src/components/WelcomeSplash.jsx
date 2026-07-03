import { useEffect, useState } from "react";
import { Confetti } from "./WinnerCelebration";
import KenteStrip from "./KenteStrip";

export default function WelcomeSplash({ name, onDone, mode = "in" }) {
  const [leaving, setLeaving] = useState(false);
  const stay = mode === "in" ? 3200 : 2600;
  useEffect(() => {
    const t1 = setTimeout(() => setLeaving(true), stay);
    const t2 = setTimeout(onDone, stay + 500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onDone, stay]);

  const firstName = (name || "").split(" ")[0];
  const greeting = mode === "in" ? "Akwaaba," : "Nante yie,";
  const sub = mode === "in"
    ? "The lane is warming up. Good hunting today. 🇬🇭"
    : "Thanks for trading on HaloBid. See you in the next lane. 👋";

  return (
    <div onClick={onDone} role="dialog" aria-label={`Welcome ${firstName}`}
      className={`fixed inset-0 z-[70] bg-cream flex flex-col cursor-pointer ${leaving ? "splash-out" : "splash-in"}`}
      aria-live="polite">
      <KenteStrip className="!h-3" />
      <Confetti />
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center overflow-hidden">
        <p className="text-xs uppercase tracking-[0.4em] text-sand mb-3">HaloBid · Live lane auctions</p>
        <h1 className="kente-text font-display font-black text-6xl md:text-8xl leading-tight">
          {greeting}<br />{firstName}!
        </h1>
        <p className="text-sand mt-4">{sub}</p>

        {/* HaloRide motor zooms across and out */}
        <div className="relative w-full h-28 mt-8 pointer-events-none" aria-hidden="true">
          <div className={`${mode === "in" ? "moto-zoom" : "moto-zoom-rev"} absolute left-0 top-1/2 -translate-y-1/2 flex items-center gap-2`}>
            {mode === "in" && <span className="dust text-2xl">💨</span>}
            <span className="text-6xl" style={mode === "in" ? { transform: "scaleX(-1)" } : undefined}>🏍️</span>
            {mode === "out" && <span className="dust text-2xl" style={{ transform: "scaleX(-1)" }}>💨</span>}
            <span className="bg-ink text-gold font-display font-bold text-sm px-2.5 py-1 rounded-lg shadow-glow">
              Halo<span className="text-cream">Ride</span>
            </span>
          </div>
        </div>
        <p className="text-sand/60 text-xs mt-2">tap anywhere to skip</p>
      </div>
      <KenteStrip className="!h-3" />
    </div>
  );
}
