import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { getSocket } from "../socket";
import { useAuth } from "../context/AuthContext";
import RingTimer from "../components/RingTimer";
import api from "../api";
import { sounds } from "../sounds";

const cedis = (n) => "GH₵ " + Number(n || 0).toLocaleString("en-GH", { minimumFractionDigits: 0 });

export default function Live() {
  const { eventId } = useParams();
  const { user } = useAuth();
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());
  const [images, setImages] = useState([]);
  const [imgIdx, setImgIdx] = useState(0);
  const [soundOn, setSoundOn] = useState(true);
  const soundRef = useRef(true);
  soundRef.current = soundOn;
  const lastSecond = useRef(null);
  const lastBidAt = useRef(null);
  const lastPhase = useRef(null);
  const prevLeaderId = useRef(null);

  useEffect(() => {
    const socket = getSocket();
    socket.emit("join_event", eventId);
    socket.on("auction_state", setS);
    const t = setInterval(() => setNow(Date.now()), 250);
    const unlock = () => sounds.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => { socket.off("auction_state", setS); clearInterval(t); window.removeEventListener("pointerdown", unlock); };
  }, [eventId]);

  // Fetch gallery when the lot changes
  useEffect(() => {
    if (!s?.lot?.id) return setImages([]);
    setImgIdx(0);
    api.get(`/lots/${s.lot.id}/images`).then((r) => setImages(r.data)).catch(() => setImages([]));
  }, [s?.lot?.id]);

  const secsLeft = s?.endsAt ? Math.max(0, (s.endsAt - now) / 1000) : 0;

  // Counter beeps: soft heartbeat every second while a bid stands,
  // sharper in the final 5, urgent in the final 2 — until time runs out and the high bidder wins
  useEffect(() => {
    if (!soundRef.current || s?.phase !== "running") return;
    const whole = Math.ceil(secsLeft);
    if (whole > 0 && whole !== lastSecond.current) {
      lastSecond.current = whole;
      if (whole <= 2) sounds.urgentTick();
      else if (whole <= 5) sounds.tick();
      else if (s?.bidCount > 0) sounds.heartbeat();
    }
  }, [secsLeft, s?.phase, s?.bidCount]);

  // New bid ping — and an outbid alert if YOU just lost the lead
  useEffect(() => {
    const at = s?.recentBids?.[0]?.at;
    if (at && at !== lastBidAt.current) {
      if (lastBidAt.current && soundRef.current) {
        const iWasLeading = user && prevLeaderId.current === user.id;
        const iStillLead = user && s?.leaderId === user.id;
        if (iWasLeading && !iStillLead) sounds.outbid();
        else sounds.bid();
      }
      lastBidAt.current = at;
    }
    prevLeaderId.current = s?.leaderId ?? prevLeaderId.current;
  }, [s?.recentBids, s?.leaderId]);

  // Hammer sound on SOLD/PASSED
  useEffect(() => {
    if (s?.phase === "pause" && lastPhase.current === "running" && soundRef.current) sounds.sold();
    lastPhase.current = s?.phase;
  }, [s?.phase]);

  const start = () => getSocket().emit("start_event", eventId, (r) => r?.error && setErr(r.error));
  const bid = () => {
    setErr("");
    getSocket().emit("place_bid", eventId, (r) => r?.error && setErr(r.error));
  };
  const payDeposit = async () => {
    const { data } = await api.post("/payments/init", { type: "deposit" });
    window.location.href = data.url;
  };

  const callout =
    s?.phase === "running" && s.leaderName
      ? secsLeft <= 5 ? "GOING TWICE" : secsLeft <= 10 ? "GOING ONCE" : "BIDDING OPEN"
      : s?.phase === "running" ? "OPENING BID" : "";

  if (!s)
    return (
      <Shell>
        <div className="card p-10 text-center max-w-lg mx-auto">
          <p className="font-display text-2xl text-goldBright mb-2">The lane is quiet.</p>
          <p className="text-sand mb-6">This event hasn't gone live yet. When the auctioneer opens the lane, the counter appears here automatically.</p>
          {user?.role === "admin" && <button className="btn-gold" onClick={start}>Open the lane</button>}
          {err && <p className="text-sold mt-4">{err}</p>}
        </div>
      </Shell>
    );

  if (s.phase === "ended")
    return (
      <Shell>
        <div className="card p-10 text-center max-w-lg mx-auto">
          <p className="font-display text-3xl text-goldBright">Hammer down. Event closed.</p>
          <p className="text-sand mt-2">Winners can settle invoices from the bidder dashboard.</p>
        </div>
      </Shell>
    );

  const isLeader = user && s.leaderId === user.id;
  const mainImage = images[imgIdx];

  return (
    <Shell>
      <div className="flex items-center justify-between mb-4">
        <span className="tag border-live text-live">● LIVE</span>
        <div className="flex items-center gap-3">
          <button className="btn-ghost !py-1 !px-3 text-sm" onClick={() => setSoundOn(!soundOn)}
            aria-label={soundOn ? "Mute counter sounds" : "Unmute counter sounds"}>
            {soundOn ? "🔊 Sound on" : "🔇 Muted"}
          </button>
          <span className="font-mono text-sand text-sm">LOT {s.lotIndex + 1} / {s.totalLots}</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Lot panel with gallery */}
        <div className="card overflow-hidden relative">
          {mainImage
            ? <img src={mainImage} alt={s.lot?.title} className="w-full h-64 object-cover" />
            : <div className="w-full h-64 bg-line/50 flex items-center justify-center text-sand/60 font-display text-xl">No photo provided</div>}
          {images.length > 1 && (
            <div className="flex gap-1.5 p-2 overflow-x-auto bg-cream/70">
              {images.map((src, i) => (
                <button key={i} onClick={() => setImgIdx(i)} aria-label={`Photo ${i + 1}`}
                  className={`shrink-0 rounded-lg overflow-hidden border-2 ${i === imgIdx ? "border-gold" : "border-transparent"}`}>
                  <img src={src} alt="" className="h-12 w-16 object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="p-6">
            <h1 className="font-display text-3xl text-ink">{s.lot?.title}</h1>
            <p className="text-sand mt-2">{s.lot?.description}</p>
            <p className="font-mono text-sm text-sand/80 mt-4">Opening bid · {cedis(s.lot?.start_price)}</p>
          </div>
          {s.phase === "pause" && s.lastResult && (
            <div className="absolute inset-0 bg-ink/85 flex items-center justify-center">
              <div className={`stamp border-4 rounded-xl px-8 py-4 font-display text-5xl tracking-wider
                ${s.lastResult.outcome === "sold" ? "border-live text-live" : "border-sold text-sold"}`}>
                {s.lastResult.outcome === "sold" ? "SOLD" : "PASSED"}
              </div>
            </div>
          )}
        </div>

        {/* Counter panel */}
        <div className="card p-6 flex flex-col items-center shadow-glow">
          {callout && (
            <p className={`font-display tracking-[0.3em] text-sm mb-3 ${secsLeft <= 10 ? "text-sold" : "text-goldBright"}`}>
              {callout}
            </p>
          )}
          <RingTimer endsAt={s.endsAt} windowMs={s.windowMs}>
            <p className="text-[11px] uppercase tracking-widest text-sand">
              {s.phase === "pause" ? "Next lot in" : s.currentBid ? "Current bid" : "Starts at"}
            </p>
            <p className="font-mono font-bold text-goldBright text-3xl tabular-nums">
              {cedis(s.currentBid ?? s.lot?.start_price)}
            </p>
            {s.leaderName && (
              <p className="text-xs text-sand mt-0.5">
                {isLeader ? "You're on top" : `High bidder · ${s.leaderName}`}
              </p>
            )}
          </RingTimer>

          {s.phase === "running" && user?.role === "bidder" && (
            user.deposit_paid ? (
              <button onClick={bid} disabled={isLeader}
                className="btn-gold w-full max-w-xs mt-5 py-4 text-lg font-mono">
                {isLeader ? "You hold the bid" : `BID ${cedis(s.nextBid)}`}
              </button>
            ) : (
              <button onClick={payDeposit} className="btn-ghost w-full max-w-xs mt-5">
                Pay bidder deposit to unlock bidding
              </button>
            )
          )}
          {s.phase === "running" && !user && (
            <p className="text-sand mt-5 text-sm">Sign in as a verified bidder to raise your paddle.</p>
          )}
          {err && <p className="text-sold mt-3 text-sm">{err}</p>}

          {/* Bid tape */}
          <div className="w-full mt-6 border-t border-line pt-4">
            <p className="label">Bid tape · {s.bidCount} bids</p>
            <ul className="space-y-1.5 max-h-40 overflow-y-auto font-mono text-sm">
              {s.recentBids.map((b, i) => (
                <li key={b.at + "-" + i} className={`flex justify-between rounded px-2 py-1 ${i === 0 ? "bid-flash" : ""}`}>
                  <span className="text-sand">{b.name}</span>
                  <span className="text-goldBright tabular-nums">{cedis(b.amount)}</span>
                </li>
              ))}
              {!s.recentBids.length && <li className="text-sand/60">No bids yet — the floor is open.</li>}
            </ul>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }) {
  return <div className="max-w-6xl mx-auto px-4 py-8">{children}</div>;
}
