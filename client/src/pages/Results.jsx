import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";

const cedis = (n) => "GH₵ " + Number(n || 0).toLocaleString("en-GH");

export default function Results() {
  const [cfg, setCfg] = useState({ categories: [] });
  const [f, setF] = useState({ q: "", category: "" });
  const [rows, setRows] = useState([]);

  const search = (params = f) => api.get("/results", { params }).then((r) => setRows(r.data));
  useEffect(() => { api.get("/config").then((r) => setCfg(r.data)); search(); }, []);

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-1">Auction results</h1>
      <p className="text-sand text-sm mb-5">Research real hammer prices from past HaloBid lanes before you bid.</p>

      <div className="card p-4 mb-6 flex flex-wrap gap-3">
        <input className="input flex-1 min-w-48" placeholder="Search sold items…" value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })} onKeyDown={(e) => e.key === "Enter" && search()} />
        <select className="input w-56" value={f.category}
          onChange={(e) => { const nf = { ...f, category: e.target.value }; setF(nf); search(nf); }}>
          <option value="">All categories</option>
          {cfg.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <button className="btn-gold" onClick={() => search()}>Search</button>
      </div>

      <div className="space-y-2">
        {rows.map((r) => (
          <Link key={r.id} to={`/lot/${r.id}`} className="card p-3 flex items-center gap-4 hover:border-gold transition">
            {r.thumb ? <img src={r.thumb} alt="" className="w-16 h-12 object-cover rounded-lg" /> : <div className="w-16 h-12 bg-line/50 rounded-lg" />}
            <div className="flex-1 min-w-0">
              <p className="text-ink font-semibold truncate">{r.title}</p>
              <p className="text-sand text-xs">{r.category}{r.condition ? ` · ${r.condition}` : ""}{r.location ? ` · ${r.location}` : ""} · {new Date(r.starts_at).toLocaleDateString("en-GH")}</p>
            </div>
            <div className="text-right">
              <p className="font-mono font-bold text-live">{cedis(r.final_price)}</p>
              <p className="font-mono text-xs text-sand">started {cedis(r.start_price)}</p>
            </div>
          </Link>
        ))}
        {!rows.length && <p className="text-sand">No sales recorded yet — results appear after the first hammer falls.</p>}
      </div>
    </div>
  );
}
