import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { getSocket } from "../socket";
import { useAuth } from "../context/AuthContext";
import RingTimer from "../components/RingTimer";
import api from "../api";
import { sounds } from "../sounds";
import { Confetti, ShareWinCard } from "../components/WinnerCelebration";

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
  const [viewers, setViewers] = useState(0);
  const [paddles, setPaddles] = useState([]);
  const [maxInput, setMaxInput] = useState("");
  const [myMax, setMyMax] = useState(null);
  const [watched, setWatched] = useState([]);
  const [celebrate, setCelebrate] = useState(null);
  const [chat, setChat] = useState([]);
  const [chatText, setChatText] = useState("");
  const [feePct, setFeePct] = useState(0);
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
    socket.on("viewers", setViewers);
    socket.on("chat", (m) => setChat((c) => [...c.slice(-60), m]));
    if (user) api.get("/watchlist").then((r) => setWatched(r.data)).catch(() => {});
    api.get("/config").then((r) => setFeePct(r.data.buyer_fee_pct)).catch(() => {});
    const t = setInterval(() => setNow(Date.now()), 250);
    const unlock = () => sounds.unlock();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => { socket.off("auction_state", setS); socket.off("viewers", setViewers); socket.off("chat"); clearInterval(t); window.removeEventListener("pointerdown", unlock); };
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

  // Auctioneer voice
  const speak = (text) => {
    if (!soundRef.current || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05; u.pitch = 0.9;
    window.speechSynthesis.speak(u);
  };
  const spokenRef = useRef({});
  useEffect(() => {
    if (s?.phase !== "running" || !s?.leaderName) { spokenRef.current = {}; return; }
    const whole = Math.ceil(secsLeft);
    if (whole === 10 && !spokenRef.current.once) { spokenRef.current.once = true; speak("Going once"); }
    if (whole === 5 && !spokenRef.current.twice) { spokenRef.current.twice = true; speak("Going twice"); }
  }, [secsLeft, s?.phase, s?.leaderName]);

  // Hammer sound + voice + winner celebration on SOLD/PASSED
  useEffect(() => {
    if (s?.phase === "pause" && lastPhase.current === "running") {
      if (soundRef.current) sounds.sold();
      spokenRef.current = {};
      if (s.lastResult?.outcome === "sold") {
        speak("Sold!");
        if (user && s.lastResult.winnerId === user.id)
          setCelebrate({ item: s.lastResult.title, price: s.lastResult.price });
      } else if (s.lastResult) speak("Passed");
    }
    lastPhase.current = s?.phase;
  }, [s?.phase]);

  // Paddle raise animation on each new bid
  useEffect(() => {
    const b = s?.recentBids?.[0];
    if (!b) return;
    const id = b.at;
    setPaddles((p) => [...p.slice(-6), { id, left: 15 + Math.random() * 70, auto: b.auto }]);
    const t = setTimeout(() => setPaddles((p) => p.filter((x) => x.id !== id)), 1300);
    return () => clearTimeout(t);
  }, [s?.recentBids?.[0]?.at]);

  const start = () => getSocket().emit("start_event", eventId, (r) => r?.error && setErr(r.error));
  const bid = () => {
    setErr("");
    getSocket().emit("place_bid", eventId, (r) => r?.error && setErr(r.error));
  };
  const payDeposit = async () => {
    const { data } = await api.post("/payments/init", { type: "deposit" });
    window.location.href = data.url;
  };
  const sendChat = () => {
    if (!chatText.trim()) return;
    getSocket().emit("chat", eventId, chatText, (r) => r?.error && setErr(r.error));
    setChatText("");
  };
  const submitMax = () => {
    setErr("");
    getSocket().emit("set_max_bid", eventId, Number(maxInput), (r) => {
      if (r?.error) return setErr(r.error);
      setMyMax(r.max); setMaxInput("");
    });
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
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-3">
          <span className="tag border-live text-live">● LIVE</span>
          <span className="text-sand text-sm">👀 {viewers} watching</span>
        </div>
        <div className="flex items-center gap-3">
          <button className="btn-ghost !py-1 !px-3 text-sm" onClick={() => setSoundOn(!soundOn)}
            aria-label={soundOn ? "Mute counter sounds" : "Unmute counter sounds"}>
            {soundOn ? "🔊 Sound on" : "🔇 Muted"}
          </button>
          <span className="font-mono text-sand text-sm">LOT {s.lotIndex + 1} / {s.totalLots}</span>
        </div>
      </div>

      {(() => {
        if (!watched.length || !s.lotList) return null;
        const upcoming = s.lotList.map((l, i) => ({ ...l, i })).filter((l) => l.i >= s.lotIndex && watched.includes(l.id));
        if (!upcoming.length) return null;
        const nxt = upcoming[0];
        return (
          <div className="card border-gold px-4 py-2.5 mb-4 text-sm flex items-center gap-2">
            <span>⭐</span>
            <span className="text-ink">
              {nxt.i === s.lotIndex
                ? <><strong>{nxt.title}</strong> from your watchlist is up right now!</>
                : <><strong>{nxt.title}</strong> from your watchlist is {nxt.i - s.lotIndex} lot{nxt.i - s.lotIndex > 1 ? "s" : ""} away.</>}
            </span>
          </div>
        );
      })()}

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
        <div className="card p-6 flex flex-col items-center shadow-glow relative overflow-hidden">
          {paddles.map((p) => (
            <span key={p.id} aria-hidden="true" className="paddle-float absolute bottom-24 text-3xl pointer-events-none" style={{ left: `${p.left}%` }}>
              {p.auto ? "🤖" : "🖐️"}
            </span>
          ))}
          {s.hasReserve && s.phase === "running" && (
            <span className={`tag mb-2 ${s.reserveMet ? "border-live text-live" : "border-sold text-sold"}`}>
              {s.reserveMet ? "✓ Reserve met — this lot will sell" : "Reserve not met"}
            </span>
          )}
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
                Pay bidder deposit (MoMo / Card) to unlock bidding
              </button>
            )
          )}
          {user?.role === "bidder" && user.deposit_paid && s.phase === "running" && (
            <p className="text-[11px] text-sand mt-2">⚡ Your bidding power · GH₵ {((user.deposit_total || 0) * 10).toLocaleString()}</p>
          )}
          {feePct > 0 && s.phase === "running" && (
            <p className="text-[11px] text-sand mt-2">
              Winning adds a {feePct}% buyer fee · next bid totals {cedis(Math.round(s.nextBid * (1 + feePct / 100)))}
            </p>
          )}
          {s.phase === "running" && user?.role === "bidder" && user.deposit_paid && (
            <div className="w-full max-w-xs mt-3">
              {myMax && <p className="text-xs text-goldBright text-center mb-1.5">🤖 Auto-bidding for you up to GH₵ {myMax.toLocaleString()}</p>}
              <div className="flex gap-2">
                <input type="number" className="input !py-2 text-sm" placeholder="Your max bid (GH₵)"
                  value={maxInput} onChange={(e) => setMaxInput(e.target.value)} />
                <button className="btn-ghost !py-2 text-sm whitespace-nowrap" onClick={submitMax} disabled={!maxInput}>
                  Set max
                </button>
              </div>
            </div>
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
                  <span className="text-sand">{b.name}{b.auto ? " 🤖" : ""}</span>
                  <span className="text-goldBright tabular-nums">{cedis(b.amount)}</span>
                </li>
              ))}
              {!s.recentBids.length && <li className="text-sand/60">No bids yet — the floor is open.</li>}
            </ul>
          </div>
        </div>
      </div>
      {/* Live chat — eBay Live style */}
      <div className="card mt-6 p-4">
        <p className="label">💬 Lane chat</p>
        <div className="h-40 overflow-y-auto space-y-1.5 text-sm mb-2 flex flex-col-reverse">
          <div>
            {chat.map((m, i) => (
              <p key={i} className="py-0.5">
                <span className={`font-semibold ${m.role === "admin" ? "text-sold" : m.role === "seller" ? "text-live" : "text-goldBright"}`}>
                  {m.name}{m.role === "admin" ? " (auctioneer)" : m.role === "seller" ? " (seller)" : ""}:
                </span>{" "}
                <span className="text-ink">{m.text}</span>
              </p>
            ))}
            {!chat.length && <p className="text-sand">Say hello — the auctioneer and sellers are listening.</p>}
          </div>
        </div>
        {user ? (
          <div className="flex gap-2">
            <input className="input !py-2 text-sm" placeholder="Type a message…" maxLength={240}
              value={chatText} onChange={(e) => setChatText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendChat()} />
            <button className="btn-gold !py-2" onClick={sendChat}>Send</button>
          </div>
        ) : <p className="text-sand text-sm">Sign in to join the chat.</p>}
      </div>

      {/* Run list — Copart's lane order with results */}
      {s.lotList?.length > 1 && (
        <div className="card mt-6 p-4">
          <p className="label">Lane run list · {s.totalLots} lots</p>
          <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm font-mono max-h-52 overflow-y-auto">
            {s.lotList.map((l) => (
              <div key={l.id} className={`flex justify-between rounded px-2 py-1 ${l.num - 1 === s.lotIndex ? "bg-gold/15 text-ink font-bold" : ""}`}>
                <span className="truncate">
                  {l.num - 1 === s.lotIndex ? "▶" : l.status === "sold" ? "✓" : l.status === "passed" ? "✗" : "·"} #{l.num} {l.title}
                </span>
                <span className={l.status === "sold" ? "text-live" : l.status === "passed" ? "text-sold" : "text-sand"}>
                  {l.status === "sold" ? `GH₵ ${l.final_price?.toLocaleString()}` : l.status === "passed" ? "passed" : `GH₵ ${l.start_price?.toLocaleString()}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {celebrate && (
        <>
          <Confetti />
          <ShareWinCard item={celebrate.item} price={celebrate.price} onClose={() => setCelebrate(null)} />
        </>
      )}
    </Shell>
  );
}

function Shell({ children }) {
  return <div className="max-w-6xl mx-auto px-4 py-8">{children}</div>;
}
