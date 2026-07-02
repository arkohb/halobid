import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getSocket } from "../socket";
import { useAuth } from "../context/AuthContext";
import RingTimer from "../components/RingTimer";
import api from "../api";

const cedis = (n) => "GH₵ " + Number(n || 0).toLocaleString("en-GH", { minimumFractionDigits: 0 });

export default function Live() {
  const { eventId } = useParams();
  const { user } = useAuth();
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const socket = getSocket();
    socket.emit("join_event", eventId);
    socket.on("auction_state", setS);
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => { socket.off("auction_state", setS); clearInterval(t); };
  }, [eventId]);

  const start = () => getSocket().emit("start_event", eventId, (r) => r?.error && setErr(r.error));
  const bid = () => {
    setErr("");
    getSocket().emit("place_bid", eventId, (r) => r?.error && setErr(r.error));
  };
  const payDeposit = async () => {
    const { data } = await api.post("/payments/init", { type: "deposit" });
    window.location.href = data.url;
  };

  const secsLeft = s?.endsAt ? Math.max(0, (s.endsAt - now) / 1000) : 0;
  const callout =
    s?.phase === "running" && s.leaderName
      ? secsLeft <= 5 ? "GOING TWICE" : secsLeft <= 10 ? "GOING ONCE" : "BIDDING OPEN"
      : s?.phase === "running" ? "OPENING BID" : "";

  if (!s)
    return (
      <Shell>
        <div className="card p-10 text-center max-w-lg mx-auto">
          <p className="font-display text-2xl text-goldBright mb-2">The lane is quiet.</p>
          <p className="text-sand/80 mb-6">This event hasn't gone live yet. When the auctioneer opens the lane, the counter appears here automatically.</p>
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
          <p className="text-sand/80 mt-2">Winners can settle invoices from the bidder dashboard.</p>
        </div>
      </Shell>
    );

  const isLeader = user && s.leaderId === user.id;

  return (
    <Shell>
      <div className="flex items-center justify-between mb-4">
        <span className="tag border-live text-live">● LIVE</span>
        <span className="font-mono text-sand/70 text-sm">LOT {s.lotIndex + 1} / {s.totalLots}</span>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Lot panel */}
        <div className="card overflow-hidden relative">
          {s.lot?.image_url
            ? <img src={s.lot.image_url} alt={s.lot.title} className="w-full h-64 object-cover" />
            : <div className="w-full h-64 bg-line/40 flex items-center justify-center text-sand/40 font-display text-xl">No photo provided</div>}
          <div className="p-6">
            <h1 className="font-display text-3xl text-cream">{s.lot?.title}</h1>
            <p className="text-sand/80 mt-2">{s.lot?.description}</p>
            <p className="font-mono text-sm text-sand/60 mt-4">Opening bid · {cedis(s.lot?.start_price)}</p>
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
            <p className="text-[11px] uppercase tracking-widest text-sand/60">
              {s.phase === "pause" ? "Next lot in" : s.currentBid ? "Current bid" : "Starts at"}
            </p>
            <p className="font-mono font-bold text-goldBright text-3xl tabular-nums">
              {cedis(s.currentBid ?? s.lot?.start_price)}
            </p>
            {s.leaderName && (
              <p className="text-xs text-sand/70 mt-0.5">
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
            <p className="text-sand/70 mt-5 text-sm">Sign in as a verified bidder to raise your paddle.</p>
          )}
          {err && <p className="text-sold mt-3 text-sm">{err}</p>}

          {/* Bid tape */}
          <div className="w-full mt-6 border-t border-line pt-4">
            <p className="label">Bid tape · {s.bidCount} bids</p>
            <ul className="space-y-1.5 max-h-40 overflow-y-auto font-mono text-sm">
              {s.recentBids.map((b, i) => (
                <li key={b.at + "-" + i} className={`flex justify-between rounded px-2 py-1 ${i === 0 ? "bid-flash" : ""}`}>
                  <span className="text-sand/80">{b.name}</span>
                  <span className="text-goldBright tabular-nums">{cedis(b.amount)}</span>
                </li>
              ))}
              {!s.recentBids.length && <li className="text-sand/40">No bids yet — the floor is open.</li>}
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
