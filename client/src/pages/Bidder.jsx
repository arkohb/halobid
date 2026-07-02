import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import { Pending } from "./Seller";

export default function Bidder() {
  const { user, refresh } = useAuth();
  const [wins, setWins] = useState([]);
  const [events, setEvents] = useState([]);

  useEffect(() => {
    api.get("/bidder/wins").then((r) => setWins(r.data));
    api.get("/events").then((r) => setEvents(r.data.filter((e) => e.status !== "ended")));
    refresh();
  }, []);

  const pay = async (type, lot_id) => {
    const { data } = await api.post("/payments/init", { type, lot_id });
    window.location.href = data.url;
  };

  if (user.status !== "verified") return <Pending role="bidder" />;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-cream mb-6">Bidder dashboard</h1>

      {!user.deposit_paid && (
        <div className="card p-5 mb-6 flex flex-wrap items-center justify-between gap-4 border-gold">
          <div>
            <p className="text-cream font-semibold">Unlock your paddle</p>
            <p className="text-sand/70 text-sm">A one-time refundable deposit activates live bidding on all events. Paid securely with Paystack.</p>
          </div>
          <button className="btn-gold" onClick={() => pay("deposit")}>Pay deposit</button>
        </div>
      )}

      <h2 className="font-display text-2xl text-cream mb-3">Upcoming & live lanes</h2>
      <div className="space-y-3 mb-10">
        {events.map((e) => (
          <div key={e.id} className="card p-4 flex flex-wrap justify-between items-center gap-3">
            <div>
              <p className="text-cream font-semibold">{e.title} {e.status === "live" && <span className="tag border-live text-live ml-2">LIVE</span>}</p>
              <p className="font-mono text-sm text-sand/60">{new Date(e.starts_at).toLocaleString()} · {e.lot_count} lots</p>
            </div>
            <Link to={`/live/${e.id}`} className={e.status === "live" ? "btn-gold" : "btn-ghost"}>
              {e.status === "live" ? "Enter the lane" : "Preview"}
            </Link>
          </div>
        ))}
        {!events.length && <p className="text-sand/60">No upcoming events yet.</p>}
      </div>

      <h2 className="font-display text-2xl text-cream mb-3">Items you've won</h2>
      <div className="space-y-3">
        {wins.map((l) => (
          <div key={l.id} className="card p-4 flex flex-wrap justify-between items-center gap-3">
            <div>
              <p className="text-cream font-semibold">{l.title}</p>
              <p className="font-mono text-sm text-goldBright">Hammer price GH₵ {l.final_price?.toLocaleString()}</p>
            </div>
            {l.paid
              ? <span className="tag border-live text-live">PAID</span>
              : <button className="btn-gold" onClick={() => pay("invoice", l.id)}>Pay with Paystack</button>}
          </div>
        ))}
        {!wins.length && <p className="text-sand/60">No wins yet — the counter is waiting for you.</p>}
      </div>
    </div>
  );
}
