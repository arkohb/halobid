import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

export default function Events() {
  const [events, setEvents] = useState([]);
  useEffect(() => { api.get("/events").then((r) => setEvents(r.data)); }, []);
  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-cream mb-6">Auction calendar</h1>
      <div className="space-y-4">
        {events.map((e) => (
          <div key={e.id} className="card p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl text-cream">{e.title}</h2>
                <span className={`tag ${e.status === "live" ? "border-live text-live" : e.status === "ended" ? "border-line text-sand/50" : "border-gold text-gold"}`}>
                  {e.status}
                </span>
              </div>
              <p className="text-sand/70 text-sm mt-1">{e.description}</p>
              <p className="font-mono text-sm text-sand/60 mt-1">
                {new Date(e.starts_at).toLocaleString("en-GH", { dateStyle: "full", timeStyle: "short" })} · {e.lot_count} lots
              </p>
            </div>
            <Link to={`/live/${e.id}`} className={e.status === "live" ? "btn-gold" : "btn-ghost"}>
              {e.status === "live" ? "Enter the lane" : "View lane"}
            </Link>
          </div>
        ))}
        {!events.length && <p className="text-sand/60">No events scheduled yet. Check back soon.</p>}
      </div>
    </div>
  );
}
