import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

export default function Browse() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [cfg, setCfg] = useState({ categories: [] });
  const [f, setF] = useState({ q: params.get("q") || "", category: params.get("category") || "", min: "", max: "", region: "" });
  const [recent, setRecent] = useState([]);
  const [recs, setRecs] = useState([]);
  const [lots, setLots] = useState([]);
  const [prebids, setPrebids] = useState({});
  const [preInput, setPreInput] = useState({});
  const [alerts, setAlerts] = useState([]);
  const [msg, setMsg] = useState("");

  const [more, setMore] = useState(false);
  const search = (params = f) =>
    api.get("/lots/search", { params }).then((r) => { setLots(r.data); setMore(r.data.length === 60); });
  const loadMore = () =>
    api.get("/lots/search", { params: { ...f, offset: lots.length } }).then((r) => {
      setLots([...lots, ...r.data]); setMore(r.data.length === 60);
    });

  useEffect(() => {
    api.get("/config").then((r) => setCfg(r.data));
    try { setRecent(JSON.parse(localStorage.getItem("halobid_recent") || "[]")); } catch { /* ignore */ }
    if (user) api.get("/recommendations").then((r) => setRecs(r.data)).catch(() => {});
    search();
    if (user) {
      api.get("/prebids/mine").then((r) => setPrebids(r.data)).catch(() => {});
      api.get("/saved-searches").then((r) => setAlerts(r.data)).catch(() => {});
    }
  }, []);

  const placePrebid = async (lotId) => {
    setMsg("");
    try {
      const { data } = await api.post("/prebids", { lot_id: lotId, max: preInput[lotId] });
      setPrebids({ ...prebids, [lotId]: data.max });
      setPreInput({ ...preInput, [lotId]: "" });
    } catch (e) { setMsg(e.response?.data?.error || "Could not place pre-bid."); }
  };

  const buyNow = async (lotId) => {
    setMsg("");
    if (!window.confirm("Buy this item now at the listed price? An invoice goes straight to your dashboard.")) return;
    try { await api.post(`/lots/${lotId}/buy-now`); search(); setMsg("It's yours! Pay from your dashboard to start the escrow."); }
    catch (e) { setMsg(e.response?.data?.error || "Buy It Now failed."); }
  };

  const saveAlert = async () => {
    setMsg("");
    try {
      await api.post("/saved-searches", { query: f.q, category: f.category, max_price: f.max || null });
      api.get("/saved-searches").then((r) => setAlerts(r.data));
      setMsg("Alert saved — you'll get a notification when a matching lot is approved.");
    } catch (e) { setMsg(e.response?.data?.error || "Could not save alert."); }
  };

  const canTrade = user?.role === "bidder" && user.kyc_status === "approved" && user.status === "verified";

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-5">Browse lots</h1>

      <div className="card p-4 mb-6">
        <div className="grid sm:grid-cols-4 gap-3">
          <input className="input sm:col-span-2" placeholder="Search — e.g. iPhone, Corolla, sofa…"
            value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && search()} />
          <input type="number" className="input" placeholder="Min GH₵" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} />
          <input type="number" className="input" placeholder="Max GH₵" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} />
        </div>
        <select className="input mt-3 sm:w-64" value={f.region}
          onChange={(e) => { const nf = { ...f, region: e.target.value }; setF(nf); search(nf); }}>
          <option value="">📍 All regions</option>
          {(cfg.regions || []).map((r) => <option key={r}>{r}</option>)}
        </select>
        <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={() => { const nf = { ...f, category: "" }; setF(nf); search(nf); }}
            className={`tag !text-xs !py-1 ${!f.category ? "border-gold text-goldBright" : "border-line text-sand"}`}>All</button>
          {cfg.categories.map((c) => (
            <button key={c} onClick={() => { const nf = { ...f, category: c }; setF(nf); search(nf); }}
              className={`tag !text-xs !py-1 ${f.category === c ? "border-gold text-goldBright" : "border-line text-sand"}`}>{c}</button>
          ))}
          <span className="flex-1" />
          <button className="btn-gold !py-1.5 text-sm" onClick={() => search()}>Search</button>
          {user && <button className="btn-ghost !py-1.5 text-sm" onClick={saveAlert}>🔔 Save as alert</button>}
        </div>
      </div>

      {!!alerts.length && (
        <div className="mb-6 flex flex-wrap gap-2 items-center">
          <span className="text-sand text-sm">Your alerts:</span>
          {alerts.map((a) => (
            <span key={a.id} className="tag border-gold text-goldBright !normal-case flex items-center gap-1.5">
              {[a.query, a.category, a.max_price ? `≤GH₵${a.max_price}` : ""].filter(Boolean).join(" · ")}
              <button aria-label="Delete alert" onClick={() => api.delete(`/saved-searches/${a.id}`).then(() => setAlerts(alerts.filter((x) => x.id !== a.id)))}>✕</button>
            </span>
          ))}
        </div>
      )}

      {!!recs.length && (
        <div className="mb-6">
          <p className="label">✨ Recommended for you</p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {recs.map((r) => (
              <Link key={r.id} to={`/lot/${r.id}`} className="card shrink-0 w-40 overflow-hidden hover:border-gold transition">
                {r.thumb ? <img src={r.thumb} alt="" className="h-24 w-full object-cover" /> : <div className="h-24 bg-line/50" />}
                <div className="px-2 py-1.5">
                  <p className="text-xs text-ink font-semibold truncate">{r.title}</p>
                  <p className="font-mono text-[11px] text-goldBright">
                    {r.buy_now_price ? `⚡ GH₵ ${r.buy_now_price.toLocaleString()}` : `GH₵ ${r.start_price?.toLocaleString()}`}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {!!recent.length && (
        <div className="mb-6">
          <p className="label">Recently viewed</p>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {recent.map((r) => (
              <Link key={r.id} to={`/lot/${r.id}`} className="card shrink-0 w-36 overflow-hidden hover:border-gold transition">
                {r.thumb ? <img src={r.thumb} alt="" className="h-20 w-full object-cover" /> : <div className="h-20 bg-line/50" />}
                <p className="text-xs text-ink font-semibold truncate px-2 py-1.5">{r.title}</p>
              </Link>
            ))}
          </div>
        </div>
      )}

      {msg && <p className="text-goldBright text-sm mb-4">{msg}</p>}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {lots.map((l) => (
          <div key={l.id} className="card overflow-hidden flex flex-col">
            <Link to={`/lot/${l.id}`} className="relative block">
              {l.promoted === 1 && (
                <span className="absolute top-2 left-2 z-10 bg-gold text-ink text-[10px] font-bold px-2 py-0.5 rounded-full">★ PROMOTED</span>
              )}
              {l.thumb
                ? <img src={l.thumb} alt={l.title} className="h-40 w-full object-cover" />
                : <div className="h-40 bg-line/50 flex items-center justify-center text-sand/60">No photo</div>}
            </Link>
            <div className="p-4 flex-1 flex flex-col">
              <div className="flex justify-between items-start gap-2">
                <Link to={`/lot/${l.id}`} className="text-ink font-semibold hover:text-goldBright">{l.title}</Link>
                {l.condition && <span className="tag border-line text-sand !text-[10px] shrink-0">{l.condition}</span>}
              </div>
              {l.specs && Object.keys(l.specs).length > 0 && (
                <p className="text-goldBright text-xs mt-0.5 font-mono truncate">
                  {Object.values(l.specs).slice(0, 3).join(" · ")}
                </p>
              )}
              <p className="text-sand text-xs mt-0.5">
                {l.category} · <Link className="underline hover:text-goldBright" to={`/store/${l.seller_id}`}>{l.seller_name}</Link>
              </p>
              <p className="text-sand text-xs mt-1">{l.location ? `📍 ${l.location} · ` : ""}{l.event_title} · {new Date(l.starts_at).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })}</p>
              <p className="font-mono text-goldBright mt-2">Starts GH₵ {l.start_price?.toLocaleString()}</p>
              <div className="mt-auto pt-3 space-y-2">
                {l.buy_now_price && canTrade && l.event_status !== "live" && (
                  <button className="btn-gold w-full !py-2 text-sm" onClick={() => buyNow(l.id)}>
                    ⚡ Buy now · GH₵ {l.buy_now_price.toLocaleString()}
                  </button>
                )}
                {l.buy_now_price && !canTrade && (
                  <p className="text-center text-sm font-mono text-goldBright">⚡ Buy now GH₵ {l.buy_now_price.toLocaleString()}</p>
                )}
                {canTrade && user.deposit_paid && l.event_status === "scheduled" && (
                  prebids[l.id]
                    ? <p className="text-xs text-goldBright text-center">🤖 Pre-bid set · up to GH₵ {Number(prebids[l.id]).toLocaleString()}</p>
                    : <div className="flex gap-2">
                        <input type="number" className="input !py-1.5 text-sm" placeholder="Pre-bid max"
                          value={preInput[l.id] || ""} onChange={(e) => setPreInput({ ...preInput, [l.id]: e.target.value })} />
                        <button className="btn-ghost !py-1.5 text-sm whitespace-nowrap" disabled={!preInput[l.id]}
                          onClick={() => placePrebid(l.id)}>Pre-bid</button>
                      </div>
                )}
                {l.event_status === "live" && (
                  <Link to={`/live/${l.event_id}`} className="btn-gold w-full !py-2 text-sm block text-center">● In the lane now</Link>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      {more && (
        <div className="text-center mt-6">
          <button className="btn-ghost" onClick={loadMore}>Load more lots</button>
        </div>
      )}
      {!lots.length && <p className="text-sand">No lots match — widen the filters or save an alert to be notified.</p>}
    </div>
  );
}
