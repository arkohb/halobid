import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import { Pending, NeedsKyc } from "./Seller";

export default function Bidder() {
  const { user, refresh } = useAuth();
  const [wins, setWins] = useState([]);
  const [events, setEvents] = useState([]);
  const [openLane, setOpenLane] = useState(null);
  const [laneLots, setLaneLots] = useState({});
  const [watched, setWatched] = useState([]);
  const [rideFor, setRideFor] = useState(null);
  const [ride, setRide] = useState({ dropoff_address: "", dropoff_phone: "", note: "" });
  const [rideErr, setRideErr] = useState("");
  const [feePct, setFeePct] = useState(0);
  const [rateFor, setRateFor] = useState(null);
  const [rating, setRating] = useState({ stars: 5, comment: "" });

  useEffect(() => {
    api.get("/bidder/wins").then((r) => setWins(r.data));
    api.get("/events").then((r) => setEvents(r.data));
    api.get("/watchlist").then((r) => setWatched(r.data)).catch(() => {});
    api.get("/config").then((r) => setFeePct(r.data.buyer_fee_pct)).catch(() => {});
    refresh();
  }, []);

  const toggleLane = async (id) => {
    if (openLane === id) return setOpenLane(null);
    setOpenLane(id);
    if (!laneLots[id]) {
      const { data } = await api.get(`/events/${id}/lots`);
      setLaneLots((prev) => ({ ...prev, [id]: data }));
    }
  };

  const toggleWatch = async (lotId) => {
    const { data } = await api.post(`/watchlist/${lotId}`);
    setWatched((w) => (data.watched ? [...w, lotId] : w.filter((id) => id !== lotId)));
  };

  const pay = async (type, lot_id) => {
    const { data } = await api.post("/payments/init", { type, lot_id });
    window.location.href = data.url;
  };

  const requestRide = async (lot_id) => {
    setRideErr("");
    try {
      await api.post("/deliveries", { lot_id, ...ride });
      setRideFor(null); setRide({ dropoff_address: "", dropoff_phone: "", note: "" });
      api.get("/bidder/wins").then((r) => setWins(r.data));
    } catch (e) { setRideErr(e.response?.data?.error || "Could not request delivery."); }
  };

  const submitRating = async (lot_id) => {
    try {
      await api.post("/ratings", { lot_id, ...rating });
      setRateFor(null); setRating({ stars: 5, comment: "" });
      api.get("/bidder/wins").then((r) => setWins(r.data));
    } catch (e) { setRideErr(e.response?.data?.error || "Could not submit rating."); }
  };

  const RIDE_LABEL = { requested: "Pickup requested", accepted: "Rider assigned", in_transit: "On the move", delivered: "Delivered ✓" };

  if (user.kyc_status === "none" || user.kyc_status === "rejected") return <NeedsKyc rejected={user.kyc_status === "rejected"} />;
  if (user.kyc_status === "submitted" || user.status !== "verified") return <Pending role="bidder" />;

  const active = events.filter((e) => e.status !== "ended");
  const past = events.filter((e) => e.status === "ended");

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-6">Bidder dashboard</h1>

      {user.deposit_paid && (
        <div className="card p-4 mb-4 flex flex-wrap items-center justify-between gap-3 border-gold">
          <div>
            <p className="label !mb-0">Your bidding power</p>
            <p className="font-mono font-bold text-2xl text-goldBright">GH₵ {((user.deposit_total || 0) * (10)).toLocaleString()}</p>
            <p className="text-xs text-sand">Deposit GH₵ {(user.deposit_total || 0).toLocaleString()} × 10 — bids above this are blocked, Copart-style.</p>
          </div>
          <button className="btn-gold" onClick={() => pay("deposit")}>⚡ Top up power</button>
        </div>
      )}
      {user.deposit_paid && (
        <p className="text-xs text-sand mb-4">
          Paddle active ·{" "}
          <button className="underline hover:text-goldBright"
            onClick={async () => {
              if (!window.confirm("Refund your bidder deposit? You won't be able to bid until you pay a new one.")) return;
              try { await api.post("/deposit/refund"); await refresh(); alert("Refund initiated with Paystack."); }
              catch (e) { alert(e.response?.data?.error || "Refund failed."); }
            }}>request deposit refund</button>
        </p>
      )}
      {!user.deposit_paid && (
        <div className="card p-5 mb-6 flex flex-wrap items-center justify-between gap-4 border-gold shadow-glow">
          <div>
            <p className="text-ink font-semibold">Unlock your paddle</p>
            <p className="text-sand text-sm">A one-time refundable deposit activates live bidding on all lanes. Paid securely with Paystack.</p>
          </div>
          <button className="btn-gold" onClick={() => pay("deposit")}>Pay deposit · MoMo / Card</button>
        </div>
      )}

      <h2 className="font-display text-2xl text-ink mb-3">Choose your lane</h2>
      <div className="space-y-3 mb-10">
        {active.map((e) => (
          <div key={e.id} className="card overflow-hidden">
            <div className="p-4 flex flex-wrap justify-between items-center gap-3">
              <div>
                <p className="text-ink font-semibold">
                  {e.title}
                  {e.status === "live" && <span className="tag border-live text-live ml-2">● LIVE</span>}
                </p>
                <p className="font-mono text-sm text-sand/80">
                  {new Date(e.starts_at).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })} · {e.lot_count} lots
                </p>
              </div>
              <div className="flex gap-2">
                <button className="btn-ghost !py-1.5" onClick={() => toggleLane(e.id)}>
                  {openLane === e.id ? "Hide lots" : "Preview lots"}
                </button>
                <Link to={`/live/${e.id}`} className={`${e.status === "live" ? "btn-gold" : "btn-ghost"} !py-1.5`}>
                  {e.status === "live" ? "Enter lane" : "View lane"}
                </Link>
              </div>
            </div>
            {openLane === e.id && (
              <div className="border-t border-line bg-cream/60 p-4">
                {!laneLots[e.id] && <p className="text-sand text-sm">Loading lots…</p>}
                {laneLots[e.id]?.length === 0 && <p className="text-sand text-sm">No approved lots in this lane yet.</p>}
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {laneLots[e.id]?.map((l) => (
                    <div key={l.id} className="bg-panel border border-line rounded-xl overflow-hidden relative">
                      <button onClick={() => toggleWatch(l.id)}
                        aria-label={watched.includes(l.id) ? "Remove from watchlist" : "Add to watchlist"}
                        className={`absolute top-1.5 right-1.5 z-10 text-xl ${watched.includes(l.id) ? "" : "grayscale opacity-60"}`}>⭐</button>
                      {l.thumb
                        ? <img src={l.thumb} alt={l.title} className="h-28 w-full object-cover" />
                        : <div className="h-28 bg-line/50 flex items-center justify-center text-sand/60 text-sm">No photo</div>}
                      <div className="p-3">
                        <p className="text-ink font-semibold text-sm truncate">{l.title}</p>
                        <p className="font-mono text-xs text-sand">
                          {l.status === "sold" ? `SOLD · GH₵ ${l.final_price?.toLocaleString()}` : `Starts GH₵ ${l.start_price?.toLocaleString()}`}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
        {!active.length && <p className="text-sand">No upcoming lanes yet — check back soon.</p>}
      </div>

      <h2 className="font-display text-2xl text-ink mb-3">Items you've won</h2>
      <div className="space-y-3 mb-10">
        {wins.map((l) => (
          <div key={l.id} className="card p-4 flex flex-wrap justify-between items-center gap-3">
            <div>
              <p className="text-ink font-semibold">{l.title}</p>
              <p className="font-mono text-sm text-goldBright">Hammer price GH₵ {l.final_price?.toLocaleString()}</p>
              {!l.paid && l.pay_deadline &&
                <p className="text-xs text-sold mt-0.5">⚠️ Pay by {new Date(l.pay_deadline + "Z").toLocaleString("en-GH")} or your deposit is forfeited.</p>}
              {!l.paid && feePct > 0 &&
                <p className="text-xs text-sand mt-0.5">Total with {feePct}% buyer fee · GH₵ {(l.final_price * (1 + feePct / 100)).toLocaleString("en-GH", { maximumFractionDigits: 2 })}</p>}
              {l.escrow_status === "held" && l.inspection_ends &&
                <p className="text-xs text-sand mt-0.5">Your money is held safely — confirm receipt, or it auto-releases {new Date(l.inspection_ends + "Z").toLocaleString("en-GH")}.</p>}
            </div>
            {l.paid ? (
              <div className="flex flex-wrap items-center gap-2">
                {l.escrow_status === "held" && <>
                  <span className="tag border-gold text-goldBright">In escrow</span>
                  <button className="btn-gold !py-1.5" onClick={() => api.post(`/escrow/${l.id}/confirm`).then(() => window.location.reload())}>
                    Confirm receipt
                  </button>
                  <button className="btn-ghost !py-1.5" onClick={() => api.post(`/escrow/${l.id}/dispute`).then(() => window.location.reload())}>
                    Report issue
                  </button>
                </>}
                {l.escrow_status === "released" && <>
                  <span className="tag border-live text-live">COMPLETE</span>
                  {!l.rating_id && (
                    <button className="btn-ghost !py-1.5" onClick={() => setRateFor(rateFor === l.id ? null : l.id)}>★ Rate seller</button>
                  )}
                </>}
                {l.escrow_status === "disputed" && <span className="tag border-sold text-sold">DISPUTED · under review</span>}
                <Link to={`/receipt/${l.id}`} className="btn-ghost !py-1.5">Receipt</Link>
                {l.delivery_id ? (
                  <span className={`tag ${l.delivery_status === "delivered" ? "border-live text-live" : "border-gold text-goldBright"}`}>
                    🚚 {RIDE_LABEL[l.delivery_status] || l.delivery_status}
                  </span>
                ) : (
                  <button className="btn-ghost !py-1.5" onClick={() => setRideFor(rideFor === l.id ? null : l.id)}>
                    🚚 HaloRide delivery
                  </button>
                )}
              </div>
            ) : (
              <button className="btn-gold" onClick={() => pay("invoice", l.id)}>Pay · MoMo / Card</button>
            )}
            {rateFor === l.id && (
              <div className="w-full border-t border-line pt-3 mt-1 flex flex-wrap gap-2 items-center">
                <div className="flex gap-1 text-2xl">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} onClick={() => setRating({ ...rating, stars: n })}
                      className={n <= rating.stars ? "text-goldBright" : "text-line"}>★</button>
                  ))}
                </div>
                <input className="input flex-1 !py-1.5 text-sm" placeholder="How was the item and the seller?"
                  value={rating.comment} onChange={(e) => setRating({ ...rating, comment: e.target.value })} />
                <button className="btn-gold !py-1.5" onClick={() => submitRating(l.id)}>Submit review</button>
              </div>
            )}
            {rideFor === l.id && (
              <div className="w-full border-t border-line pt-3 mt-1 grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="label">Delivery address</label>
                  <input className="input" value={ride.dropoff_address} onChange={(e) => setRide({ ...ride, dropoff_address: e.target.value })}
                    placeholder="House number, street, area, city" />
                </div>
                <div>
                  <label className="label">Phone for the rider</label>
                  <input className="input" value={ride.dropoff_phone} onChange={(e) => setRide({ ...ride, dropoff_phone: e.target.value })}
                    placeholder="024 000 0000" />
                </div>
                <div>
                  <label className="label">Note (optional)</label>
                  <input className="input" value={ride.note} onChange={(e) => setRide({ ...ride, note: e.target.value })}
                    placeholder="Landmark, call on arrival…" />
                </div>
                {rideErr && <p className="text-sold text-sm sm:col-span-2">{rideErr}</p>}
                <button className="btn-gold sm:col-span-2" onClick={() => requestRide(l.id)}
                  disabled={!ride.dropoff_address || !ride.dropoff_phone}>
                  Request HaloRide pickup
                </button>
              </div>
            )}
          </div>
        ))}
        {!wins.length && <p className="text-sand">No wins yet — the counter is waiting for you.</p>}
      </div>

      {!!past.length && (
        <>
          <h2 className="font-display text-2xl text-ink mb-3">Past lanes</h2>
          <div className="space-y-2">
            {past.map((e) => (
              <div key={e.id} className="card p-3 flex justify-between items-center text-sm">
                <span className="text-sand">{e.title} · {new Date(e.starts_at).toLocaleDateString()}</span>
                <span className="tag border-line text-sand/80">ended</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
