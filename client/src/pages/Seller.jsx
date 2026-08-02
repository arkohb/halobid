import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import { compressImage } from "../img";

export default function Seller() {
  const { user } = useAuth();
  const [lots, setLots] = useState([]);
  const [events, setEvents] = useState([]);
  const EMPTY = { event_id: "", title: "", description: "", start_price: "", reserve_price: "", category: "Other", condition: "Good", defects: "", buy_now_price: "", location: "Ashanti" };
  const [f, setF] = useState(EMPTY);
  const CATEGORIES = ["Vehicles", "Phones & Electronics", "Fashion", "Home & Furniture", "Other"];
  const CONDITIONS = ["New", "Like New", "Good", "Fair", "Salvage"];
  const REGIONS = ["Greater Accra", "Ashanti", "Western", "Central", "Eastern", "Northern", "Volta", "Bono", "Upper East", "Upper West", "Other"];
  const [images, setImages] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [offers, setOffers] = useState([]);
  const [schemas, setSchemas] = useState({});
  const [an, setAn] = useState(null);
  const [qs, setQs] = useState([]);
  const [blocked, setBlocked] = useState([]);
  const [guide, setGuide] = useState(null);
  const [specs, setSpecs] = useState({});

  const load = () => {
    api.get("/config").then((r) => setSchemas(r.data.spec_schemas || {}));
    api.get("/seller/lots").then((r) => setLots(r.data));
    api.get("/seller/offers").then((r) => setOffers(r.data)).catch(() => {});
    api.get("/seller/analytics").then((r) => setAn(r.data)).catch(() => {});
    api.get("/seller/questions").then((r) => setQs(r.data)).catch(() => {});
    api.get("/seller/blocked").then((r) => setBlocked(r.data)).catch(() => {});
    api.get("/events").then((r) => setEvents(r.data.filter((e) => e.status === "scheduled")));
  };
  useEffect(load, []);

  const onFiles = async (e) => {
    const files = Array.from(e.target.files || []).slice(0, 10 - images.length);
    const compressed = await Promise.all(files.map((file) => compressImage(file)));
    setImages((prev) => [...prev, ...compressed].slice(0, 10));
    e.target.value = "";
  };
  const removeImage = (i) => setImages(images.filter((_, idx) => idx !== i));

  const relist = async (lotId) => {
    const target = events[0];
    if (!target) return setMsg("No upcoming event to relist into — ask HaloBid to schedule one.");
    const chosen = window.prompt(
      "Relist into which event?\n" + events.map((e, i) => `${i + 1}. ${e.title} — ${new Date(e.starts_at).toLocaleDateString()}`).join("\n") + "\n\nEnter a number:", "1");
    const ev2 = events[Number(chosen) - 1];
    if (!ev2) return;
    try {
      await api.post(`/lots/${lotId}/relist`, { event_id: ev2.id });
      setMsg(`Relisted into ${ev2.title} — it's back on the lane.`);
      load();
    } catch (e) { setMsg(e.response?.data?.error || "Could not relist."); }
  };

  const startEdit = (l) => {
    setEditingId(l.id);
    try { setSpecs(l.specs ? JSON.parse(l.specs) : {}); } catch { setSpecs({}); }
    setF({ event_id: l.event_id, title: l.title, description: l.description || "", start_price: l.start_price,
           reserve_price: l.reserve_price || "", category: l.category || "Other", condition: l.condition || "Good",
           defects: l.defects || "", buy_now_price: l.buy_now_price || "", location: l.location || "Ashanti" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const withdraw = async (id) => {
    if (!window.confirm("Withdraw this lot from the lane?")) return;
    try { await api.delete(`/seller/lots/${id}`); setMsg("Lot withdrawn."); load(); }
    catch (e) { setMsg(e.response?.data?.error || "Could not withdraw."); }
  };

  const submit = async () => {
    setMsg(""); setBusy(true);
    try {
      if (editingId) {
        const { data } = await api.put(`/seller/lots/${editingId}`, { ...f, specs });
        setMsg(data.back_to_review ? "Updated — the edit goes back through review before the lane." : "Lot updated.");
        setEditingId(null); setF(EMPTY); setImages([]); setBusy(false); load();
        return;
      }
      // Tiny thumbnail keeps list pages fast — full photos load per lot
      let thumb = "";
      if (images[0]) {
        const img = new Image();
        await new Promise((res) => { img.onload = res; img.src = images[0]; });
        const c = document.createElement("canvas");
        const sc = 240 / Math.max(img.width, img.height);
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        thumb = c.toDataURL("image/jpeg", 0.6);
      }
      await api.post("/seller/lots", { ...f, images, thumb, specs });
      setMsg("Item submitted — it will appear in the lane once approved.");
      setF(EMPTY);
      setImages([]); setSpecs({});
      load();
    } catch (e) { setMsg(e.response?.data?.error || "Could not submit item."); }
    setBusy(false);
  };

  if (user.kyc_status === "none" || user.kyc_status === "rejected") return <NeedsKyc rejected={user.kyc_status === "rejected"} />;
  if (user.kyc_status === "submitted" || user.status !== "verified") return <Pending role="seller" />;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 grid lg:grid-cols-2 gap-6 lg:gap-8">
      <div className="card p-6 h-fit">
        <h2 className="font-display text-2xl text-ink mb-4">{editingId ? `Edit lot #${editingId}` : "List an item"}</h2>
        {editingId && (
          <button className="text-xs text-sand underline mb-3" onClick={() => { setEditingId(null); setF(EMPTY); }}>
            ✕ Cancel editing — back to new listing
          </button>
        )}
        <label className="label">Auction event</label>
        <select className="input mb-4" value={f.event_id} onChange={(e) => setF({ ...f, event_id: e.target.value })}>
          <option value="">Choose an upcoming event</option>
          {events.map((e) => <option key={e.id} value={e.id}>{e.title} — {new Date(e.starts_at).toLocaleDateString()}</option>)}
        </select>
        <label className="label">Item title</label>
        <input className="input mb-1" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })}
          onBlur={() => f.title.length > 2 && api.get("/price-guide", { params: { q: f.title.split(" ")[0], category: f.category } }).then((r) => setGuide(r.data)).catch(() => {})}
          placeholder="iPhone 13 Pro · 256GB" />
        {guide?.count > 0 && (
          <p className="text-xs text-goldBright mb-3">
            💡 Similar items sold for GH₵ {guide.low.toLocaleString()}–{guide.high.toLocaleString()} (median GH₵ {guide.median.toLocaleString()}, {guide.count} sales)
          </p>
        )}
        <div className="mb-3" />
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div>
            <label className="label">Category</label>
            <select className="input" value={f.category} onChange={(e) => { setF({ ...f, category: e.target.value }); setSpecs({}); }}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Condition</label>
            <select className="input" value={f.condition} onChange={(e) => setF({ ...f, condition: e.target.value })}>
              {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        {(schemas[f.category] || []).length > 0 && (
          <div className="border border-gold/40 bg-gold/5 rounded-xl p-3 mb-4">
            <p className="label !text-goldBright">{f.category === "Vehicles" ? "🚗 Vehicle details" : `${f.category} details`}</p>
            <div className="grid grid-cols-2 gap-3">
              {(schemas[f.category] || []).map((field) => (
                <div key={field.key} className={field.type === "text" && !field.options && field.key === "vin" ? "col-span-2" : ""}>
                  <label className="label">{field.label}</label>
                  {field.type === "select" ? (
                    <select className="input !py-2 text-sm" value={specs[field.key] || ""}
                      onChange={(e) => setSpecs({ ...specs, [field.key]: e.target.value })}>
                      <option value="">—</option>
                      {field.options.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  ) : (
                    <input type={field.type} className="input !py-2 text-sm" placeholder={field.placeholder}
                      value={specs[field.key] || ""}
                      onChange={(e) => setSpecs({ ...specs, [field.key]: e.target.value })} />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <label className="label">Item location (region)</label>
        <select className="input mb-4" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })}>
          {REGIONS.map((r) => <option key={r}>{r}</option>)}
        </select>
        <label className="label">Description</label>
        <textarea className="input mb-4" rows="3" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Accessories, history, pickup location…" />
        <label className="label">Known faults / defects (honesty builds your rating)</label>
        <textarea className="input mb-4" rows="2" value={f.defects} onChange={(e) => setF({ ...f, defects: e.target.value })} placeholder="e.g. small crack on the back, battery holds ~80%…" />

        <label className="label">Photos · {images.length}/10</label>
        <input type="file" accept="image/*" multiple onChange={onFiles} disabled={images.length >= 10}
          className="block w-full text-sm text-sand mb-3" />
        {!!images.length && (
          <div className="grid grid-cols-5 gap-2 mb-4">
            {images.map((src, i) => (
              <div key={i} className="relative group">
                <img src={src} alt={`Photo ${i + 1}`} className="h-16 w-full object-cover rounded-lg border border-line" />
                <button onClick={() => removeImage(i)} aria-label={`Remove photo ${i + 1}`}
                  className="absolute -top-1.5 -right-1.5 bg-sold text-white rounded-full w-5 h-5 text-xs leading-none">×</button>
                {i === 0 && <span className="absolute bottom-0.5 left-0.5 bg-gold text-ink text-[9px] px-1 rounded">COVER</span>}
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 mb-5">
          <div>
            <label className="label">Starting price (GH₵)</label>
            <input type="number" className="input" value={f.start_price} onChange={(e) => setF({ ...f, start_price: e.target.value })} />
          </div>
          <div>
            <label className="label">Reserve (optional)</label>
            <input type="number" className="input" value={f.reserve_price} onChange={(e) => setF({ ...f, reserve_price: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="label">⚡ Buy It Now price (optional — sells instantly before the lane)</label>
            <input type="number" className="input" value={f.buy_now_price} onChange={(e) => setF({ ...f, buy_now_price: e.target.value })} />
          </div>
        </div>
        <button className="btn-gold w-full" disabled={busy} onClick={submit}>
          {busy ? "Saving…" : editingId ? "Save changes" : "Submit for approval"}
        </button>
        {msg && <p className="text-goldBright text-sm mt-3">{msg}</p>}
      </div>

      <div>
        {an && (
          <div className="mb-6">
            <h2 className="font-display text-2xl text-ink mb-3">📊 Your performance</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ["Revenue", `GH₵ ${an.revenue.toLocaleString()}`],
                ["Sold", `${an.sold} lots`],
                ["Sell-through", an.sell_through === null ? "—" : `${an.sell_through}%`],
                ["Followers", an.followers],
              ].map(([t, v]) => (
                <div key={t} className="card p-3">
                  <p className="label !mb-0.5">{t}</p>
                  <p className="font-mono font-bold text-lg text-goldBright">{v}</p>
                </div>
              ))}
            </div>
            <div className="card p-3 mt-3 text-sm">
              <p className="label">Per-lot activity</p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {an.lots.map((l) => (
                  <div key={l.id} className="flex justify-between items-center gap-2 border-b border-line/60 pb-1">
                    <span className="text-ink truncate flex-1">{l.promoted === 1 ? "★ " : ""}{l.title}</span>
                    <span className="font-mono text-xs text-sand whitespace-nowrap">👁 {l.views} · ⭐ {l.watchers} · 🔨 {l.bids}</span>
                    {l.status === "approved" && l.promoted === 0 && (
                      <button className="btn-ghost !py-0.5 !px-2 text-[11px] whitespace-nowrap"
                        onClick={() => api.post(`/seller/lots/${l.id}/promote`).then((r) => { window.location.href = r.data.url; })
                          .catch((e) => setMsg(e.response?.data?.error || "Could not promote"))}>★ Promote</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!!qs.length && (
          <div className="mb-6">
            <h2 className="font-display text-2xl text-ink mb-3">❓ Questions to answer ({qs.length})</h2>
            <div className="space-y-2">
              {qs.map((q) => (
                <div key={q.id} className="card p-3">
                  <p className="text-ink text-sm"><span className="text-sand">{q.asker} on {q.title}:</span> {q.question}</p>
                  <div className="flex gap-2 mt-2">
                    <input className="input !py-1.5 text-sm" placeholder="Your answer…" id={`ans-${q.id}`} />
                    <button className="btn-gold !py-1.5 text-sm" onClick={() => {
                      const v = document.getElementById(`ans-${q.id}`).value;
                      if (v) api.post(`/questions/${q.id}/answer`, { answer: v }).then(load);
                    }}>Reply</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!!blocked.length && (
          <div className="mb-6 text-sm">
            <p className="label">Blocked bidders</p>
            <div className="flex flex-wrap gap-2">
              {blocked.map((b) => (
                <span key={b.bidder_id} className="tag border-sold text-sold !normal-case flex items-center gap-1.5">
                  {b.name}
                  <button aria-label="Unblock" onClick={() => api.post(`/seller/blocked/${b.bidder_id}`).then(load)}>✕</button>
                </span>
              ))}
            </div>
          </div>
        )}

        {!!offers.length && (
          <div className="mb-6">
            <h2 className="font-display text-2xl text-ink mb-3">💬 Offers on your items ({offers.length})</h2>
            <div className="space-y-2">
              {offers.map((o) => (
                <div key={o.id} className="card p-4">
                  <p className="text-ink font-semibold">{o.title}</p>
                  <p className="text-sm text-sand">
                    {o.buyer_name} offers <span className="font-mono font-bold text-goldBright">GH₵ {o.amount.toLocaleString()}</span>
                    {" "}· starts GH₵ {o.start_price.toLocaleString()}{o.buy_now_price ? ` · ⚡ ${o.buy_now_price.toLocaleString()}` : ""}
                    {o.status === "countered" && <span className="text-goldBright"> · you countered GH₵ {o.counter_amount.toLocaleString()}</span>}
                  </p>
                  {o.status === "pending" && (
                    <div className="flex gap-2 mt-2">
                      <button className="btn-gold !py-1.5 text-sm"
                        onClick={() => window.confirm(`Accept GH₵ ${o.amount.toLocaleString()} and sell now?`) &&
                          api.post(`/offers/${o.id}/respond`, { action: "accept" }).then(load)}>Accept</button>
                      <button className="btn-ghost !py-1.5 text-sm"
                        onClick={() => {
                          const c = window.prompt("Counter at (GH₵):", String(Math.round(o.amount * 1.15)));
                          if (c) api.post(`/offers/${o.id}/respond`, { action: "counter", counter_amount: c }).then(load).catch((e) => setMsg(e.response?.data?.error || "Counter failed"));
                        }}>Counter</button>
                      <button className="btn-ghost !py-1.5 text-sm"
                        onClick={() => api.post(`/offers/${o.id}/respond`, { action: "decline" }).then(load)}>Decline</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        <h2 className="font-display text-2xl text-ink mb-4">Your lots</h2>
        <div className="space-y-3">
          {lots.map((l) => (
            <div key={l.id} className="card p-4">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <p className="text-ink font-semibold">{l.title}</p>
                  <p className="text-sand text-sm">{l.event_title} · starts GH₵ {l.start_price}</p>
                </div>
                <div className="flex items-center gap-2">
                  {["pending", "approved"].includes(l.status) && (
                    <>
                      <button className="btn-ghost !py-1 !px-2.5 text-xs" onClick={() => startEdit(l)}>Edit</button>
                      <button className="btn-ghost !py-1 !px-2.5 text-xs" onClick={() => withdraw(l.id)}>Withdraw</button>
                    </>
                  )}
                  {(l.status === "passed" || (l.status === "sold" && l.penalized === 1 && !l.paid)) && (
                    <button className="btn-ghost !py-1 !px-2.5 text-xs" onClick={() => relist(l.id)}>↻ Relist</button>
                  )}
                  <span className={`tag ${l.status === "sold" ? "border-live text-live" : l.status === "approved" ? "border-gold text-goldBright" : l.status === "rejected" || l.status === "passed" ? "border-sold text-sold" : "border-line text-sand"}`}>{l.status}</span>
                </div>
              </div>
              {l.status === "sold" && (
                <div className="mt-2">
                  <p className="font-mono text-sm text-goldBright">
                    Hammer price GH₵ {l.final_price?.toLocaleString()} · won by {l.winner_name} ·{" "}
                    {l.paid ? <Link className="underline" to={`/receipt/${l.id}`}>Receipt</Link> : "payment pending"}
                  </p>
                  {l.paid && (
                    <p className="text-xs mt-1">
                      {l.paid_out
                        ? <span className="text-live">✓ Payout sent</span>
                        : l.escrow_status === "released"
                        ? <span className="text-goldBright">Funds released — payout on the way</span>
                        : l.escrow_status === "disputed"
                        ? <span className="text-sold">Buyer raised an issue — HaloBid is reviewing</span>
                        : <span className="text-sand">Buyer inspecting · funds in escrow{l.inspection_ends ? ` until ${new Date(l.inspection_ends + "Z").toLocaleDateString("en-GH")}` : ""}</span>}
                    </p>
                  )}
                  {l.paid === 1 && l.winner_id && (
                    <div className="flex gap-2 mt-1.5">
                      <button className="btn-ghost !py-0.5 !px-2 text-[11px]" onClick={() => {
                        const st = window.prompt(`Rate ${l.winner_name} as a buyer (1-5 stars):`, "5");
                        if (st) api.post("/buyer-ratings", { lot_id: l.id, stars: st, comment: window.prompt("Comment (optional):") || "" })
                          .then(() => setMsg("Buyer rated.")).catch((e) => setMsg(e.response?.data?.error || "Already rated"));
                      }}>★ Rate buyer</button>
                      <button className="btn-ghost !py-0.5 !px-2 text-[11px]"
                        onClick={() => api.post(`/seller/blocked/${l.winner_id}`).then(load)}>🚫 Block bidder</button>
                    </div>
                  )}
                  {l.delivery_status && (
                    <p className="text-xs mt-1 text-goldBright">
                      🚚 HaloRide · {l.delivery_status === "requested" ? "pickup requested — have the item ready" : l.delivery_status.replace("_", " ")}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
          {!lots.length && <p className="text-sand">Nothing listed yet — your first lot goes here.</p>}
        </div>
      </div>
    </div>
  );
}

export function Pending({ role }) {
  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="card p-8 text-center">
        <p className="font-display text-2xl text-goldBright mb-2">Verification in progress</p>
        <p className="text-sand">
          Your KYC is under review. A HaloBid admin checks every submitted ID before trading opens — you'll be able to
          {role === "seller" ? " list items" : " bid"} the moment your KYC is approved, usually within a day.
        </p>
      </div>
    </div>
  );
}

export function NeedsKyc({ rejected }) {
  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="card p-8 text-center">
        <p className="font-display text-2xl text-goldBright mb-2">{rejected ? "KYC not approved" : "One step left"}</p>
        <p className="text-sand mb-5">
          {rejected
            ? "Your submission couldn't be approved — usually a blurry photo or a mismatched ID number. Resubmit with a clear photo of a valid ID."
            : "Complete your identity check so our team can verify your account."}
        </p>
        <Link to="/kyc" className="btn-gold inline-block">{rejected ? "Resubmit KYC" : "Complete KYC"}</Link>
      </div>
    </div>
  );
}
