import { useEffect, useMemo, useState } from "react";

const KENTE = ["#C9A227", "#241C0E", "#B3402E", "#2E7D5B", "#E9C763"];

export function Confetti() {
  const bits = useMemo(() => Array.from({ length: 60 }).map((_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.6,
    dur: 2.4 + Math.random() * 1.6,
    color: KENTE[i % KENTE.length],
  })), []);
  return (
    <div aria-hidden="true">
      {bits.map((b, i) => (
        <span key={i} className="confetti-bit" style={{
          left: `${b.left}%`, background: b.color,
          animationDuration: `${b.dur}s`, animationDelay: `${b.delay}s`,
        }} />
      ))}
    </div>
  );
}

function drawCard(item, price) {
  const c = document.createElement("canvas");
  c.width = 1080; c.height = 1080;
  const x = c.getContext("2d");
  x.fillStyle = "#F7F1E3"; x.fillRect(0, 0, 1080, 1080);
  // kente bands top & bottom
  const band = (y) => {
    let px = 0; const widths = [90, 32, 74, 32, 74, 32];
    while (px < 1080) widths.forEach((w, i) => { x.fillStyle = KENTE[i % KENTE.length]; x.fillRect(px, y, w, 70); px += w; });
  };
  band(0); band(1010);
  x.fillStyle = "#241C0E"; x.textAlign = "center";
  x.font = "bold 92px Georgia"; x.fillText("I WON ON", 540, 300);
  x.fillStyle = "#8F6E14"; x.font = "bold 130px Georgia"; x.fillText("HaloBid", 540, 440);
  x.fillStyle = "#241C0E"; x.font = "54px Georgia";
  const title = item.length > 30 ? item.slice(0, 29) + "…" : item;
  x.fillText(title, 540, 580);
  x.fillStyle = "#8F6E14"; x.font = "bold 110px monospace";
  x.fillText("GH₵ " + Number(price).toLocaleString(), 540, 740);
  x.fillStyle = "#6B5E42"; x.font = "40px Georgia";
  x.fillText("Live lane auctions · Ghana 🇬🇭", 540, 880);
  return c;
}

export function ShareWinCard({ item, price, onClose }) {
  const [dataUrl, setDataUrl] = useState("");
  useEffect(() => { setDataUrl(drawCard(item, price).toDataURL("image/png")); }, [item, price]);

  const shareWhatsApp = async () => {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], "halobid-win.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: `I just won ${item} for GH₵ ${Number(price).toLocaleString()} on HaloBid! 🎉` });
        return;
      }
    } catch { /* fall through to wa.me */ }
    window.open(`https://wa.me/?text=${encodeURIComponent(`I just won ${item} for GH₵ ${Number(price).toLocaleString()} on HaloBid! 🎉 ${window.location.origin}`)}`, "_blank");
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/70 flex items-center justify-center p-4" role="dialog" aria-label="You won">
      <div className="card p-5 max-w-sm w-full text-center">
        <p className="font-display text-2xl text-goldBright mb-3">Hammer's down — it's yours! 🎉</p>
        {dataUrl && <img src={dataUrl} alt="Your win card" className="rounded-xl border border-line mb-4" />}
        <div className="flex gap-2 justify-center">
          <button className="btn-gold" onClick={shareWhatsApp}>Share on WhatsApp</button>
          <a className="btn-ghost" href={dataUrl} download="halobid-win.png">Download</a>
          <button className="btn-ghost" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
