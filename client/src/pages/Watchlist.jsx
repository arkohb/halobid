import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

const cedis = (n) => "GH₵ " + Number(n || 0).toLocaleString("en-GH");

export default function Watchlist() {
  const [lots, setLots] = useState(null);
  const load = () => api.get("/watchlist/lots").then((r) => setLots(r.data));
  useEffect(() => { load(); }, []);

  const remove = async (id) => { await api.post(`/watchlist/${id}`); load(); };

  if (!lots) return <p className="text-center text-sand py-16">Loading watchlist…</p>;
  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-1">⭐ My watchlist</h1>
      <p className="text-sand text-sm mb-6">The live lane will flag you when a watched lot is coming up.</p>
      <div className="space-y-2">
        {lots.map((l) => (
          <div key={l.id} className="card p-3 flex items-center gap-4">
            <Link to={`/lot/${l.id}`}>
              {l.thumb ? <img src={l.thumb} alt="" className="w-16 h-12 object-cover rounded-lg" /> : <div className="w-16 h-12 bg-line/50 rounded-lg" />}
            </Link>
            <div className="flex-1 min-w-0">
              <Link to={`/lot/${l.id}`} className="text-ink font-semibold hover:text-goldBright truncate block">{l.title}</Link>
              <p className="text-sand text-xs">
                {l.event_title} · {new Date(l.starts_at).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })}
                {l.event_status === "live" && <span className="tag border-live text-live ml-2">● LIVE</span>}
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-sm text-goldBright">
                {l.status === "sold" ? `SOLD ${cedis(l.final_price)}` : `Starts ${cedis(l.start_price)}`}
              </p>
              <div className="flex gap-2 justify-end mt-1">
                {l.event_status === "live" && <Link to={`/live/${l.event_id}`} className="btn-gold !py-1 !px-2.5 text-xs">Enter lane</Link>}
                <button className="btn-ghost !py-1 !px-2.5 text-xs" onClick={() => remove(l.id)}>Remove</button>
              </div>
            </div>
          </div>
        ))}
        {!lots.length && <p className="text-sand">Nothing watched yet — tap ⭐ on any lot to track it here.</p>}
      </div>
    </div>
  );
}
