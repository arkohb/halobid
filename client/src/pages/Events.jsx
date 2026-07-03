import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

function Countdown({ starts_at }) {
  const ms = new Date(starts_at) - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), d = Math.floor(h / 24);
  const label = d >= 1 ? `${d}d ${h % 24}h` : h >= 1 ? `${h}h ${m}m` : `${m}m`;
  return <span className="tag border-gold text-goldBright ml-2">opens in {label}</span>;
}
import api from "../api";

export default function Events() {
  const [events, setEvents] = useState([]);
  useEffect(() => { api.get("/events").then((r) => setEvents(r.data)); }, []);
  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-6">Auction calendar</h1>
      {events.filter((e) => e.status === "live").length > 1 && (
        <p className="text-sand text-sm mb-4">🔴 {events.filter((e) => e.status === "live").length} lanes are running right now — pick one, or open each in its own tab to follow several at once.</p>
      )}
      <div className="space-y-4">
        {[...events].sort((a, b) => (a.status === "live" ? -1 : 0) - (b.status === "live" ? -1 : 0)).map((e) => (
          <div key={e.id} className="card p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl text-ink">{e.title}</h2>
                <span className={`tag ${e.status === "live" ? "border-live text-live" : e.status === "ended" ? "border-line text-sand/50" : "border-gold text-goldBright"}`}>
                  {e.status}
                </span>
                {e.status === "scheduled" && <Countdown starts_at={e.starts_at} />}
              </div>
              <p className="text-sand text-sm mt-1">{e.description}</p>
              <p className="font-mono text-sm text-sand/80 mt-1">
                {new Date(e.starts_at).toLocaleString("en-GH", { dateStyle: "full", timeStyle: "short" })} · {e.lot_count} lots
              </p>
            </div>
            <Link to={`/live/${e.id}`} className={e.status === "live" ? "btn-gold" : "btn-ghost"}>
              {e.status === "live" ? "Enter the lane" : "View lane"}
            </Link>
          </div>
        ))}
        {!events.length && <p className="text-sand/80">No events scheduled yet. Check back soon.</p>}
      </div>
    </div>
  );
}
