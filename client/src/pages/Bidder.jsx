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

  useEffect(() => {
    api.get("/bidder/wins").then((r) => setWins(r.data));
    api.get("/events").then((r) => setEvents(r.data));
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

  const pay = async (type, lot_id) => {
    const { data } = await api.post("/payments/init", { type, lot_id });
    window.location.href = data.url;
  };

  if (!user.kyc_submitted) return <NeedsKyc />;
  if (user.status !== "verified") return <Pending role="bidder" />;

  const active = events.filter((e) => e.status !== "ended");
  const past = events.filter((e) => e.status === "ended");

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-6">Bidder dashboard</h1>

      {!user.deposit_paid && (
        <div className="card p-5 mb-6 flex flex-wrap items-center justify-between gap-4 border-gold shadow-glow">
          <div>
            <p className="text-ink font-semibold">Unlock your paddle</p>
            <p className="text-sand text-sm">A one-time refundable deposit activates live bidding on all lanes. Paid securely with Paystack.</p>
          </div>
          <button className="btn-gold" onClick={() => pay("deposit")}>Pay deposit</button>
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
                    <div key={l.id} className="bg-panel border border-line rounded-xl overflow-hidden">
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
            </div>
            {l.paid ? (
              <div className="flex items-center gap-3">
                <span className="tag border-live text-live">PAID</span>
                <Link to={`/receipt/${l.id}`} className="btn-ghost !py-1.5">View receipt</Link>
              </div>
            ) : (
              <button className="btn-gold" onClick={() => pay("invoice", l.id)}>Pay with Paystack</button>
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
