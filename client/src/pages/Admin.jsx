import { useEffect, useState } from "react";
import api from "../api";

export default function Admin() {
  const [tab, setTab] = useState("overview");
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [lots, setLots] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [ev, setEv] = useState({ title: "", description: "", starts_at: "", repeat_weeks: 1 });
  const [evList, setEvList] = useState([]);
  const [msg, setMsg] = useState("");

  const load = () => {
    api.get("/admin/users").then((r) => setUsers(r.data));
    api.get("/admin/lots").then((r) => setLots(r.data));
    api.get("/admin/payouts").then((r) => setPayouts(r.data));
    api.get("/admin/deliveries").then((r) => setDeliveries(r.data));
    api.get("/admin/stats").then((r) => setStats(r.data));
    api.get("/events").then((r) => setEvList(r.data.filter((e) => e.status === "scheduled")));
  };
  useEffect(load, []);

  const setStatus = (id, status) => api.post(`/admin/users/${id}/status`, { status }).then(load);
  const decideKyc = (id, status) => api.post(`/admin/users/${id}/kyc`, { status }).then(load);
  const setLot = (id, status) => api.post(`/admin/lots/${id}/status`, { status }).then(load);
  const createEvent = async () => {
    setMsg("");
    try {
      const { data } = await api.post("/admin/events", { ...ev, starts_at: new Date(ev.starts_at).toISOString() });
      setMsg(data.count > 1 ? `Series scheduled — ${data.count} weekly lanes created.` : "Event scheduled.");
      setEv({ title: "", description: "", starts_at: "", repeat_weeks: 1 });
    } catch (e) { setMsg(e.response?.data?.error || "Could not create event."); }
  };

  const pendingU = users.filter((u) => u.kyc_status === "submitted");
  const pendingL = lots.filter((l) => l.status === "pending");

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-6">Auction house control</h1>
      <div className="flex gap-2 mb-6 flex-wrap">
        {[["overview", "Overview"], ["users", `KYC reviews (${pendingU.length})`], ["lots", `Approve lots (${pendingL.length})`], ["events", "Schedule event"], ["payouts", `Payouts (${payouts.filter((p) => p.escrow_status === "released" && !p.paid_out).length})`], ["deliveries", `HaloRide (${deliveries.filter((d) => d.status !== "delivered" && d.status !== "cancelled").length})`]].map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`rounded-xl px-4 py-2 border ${tab === k ? "border-gold text-goldBright" : "border-line text-sand"}`}>{t}</button>
        ))}
      </div>

      {tab === "overview" && stats && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ["GMV (paid sales)", `GH₵ ${stats.money.gmv.toLocaleString()}`, `${stats.money.paid_sales} sales`],
            ["Fees earned", `GH₵ ${stats.money.fees_earned.toLocaleString()}`, "buyer premiums"],
            ["Escrow held", `GH₵ ${stats.money.escrow_held.toLocaleString()}`, "awaiting release"],
            ["Deposits held", `GH₵ ${stats.money.deposits_held.toLocaleString()}`, "bidder power backing"],
            ["Sell-through", stats.sell_through === null ? "—" : `${stats.sell_through}%`, "sold vs passed"],
            ["Traders", stats.users.total, `${stats.users.kyc_pending} KYC pending · ${stats.users.suspended} suspended`],
            ["Live inventory", stats.lots.approved, `${stats.lots.pending} awaiting approval`],
            ["Outcomes", `${stats.lots.sold} sold`, `${stats.lots.passed} passed — relist them`],
          ].map(([t, v, d]) => (
            <div key={t} className="card p-4">
              <p className="label !mb-1">{t}</p>
              <p className="font-mono font-bold text-2xl text-goldBright">{v}</p>
              <p className="text-xs text-sand mt-0.5">{d}</p>
            </div>
          ))}
        </div>
      )}

      {tab === "users" && (
        <div className="space-y-3">
          {users.map((u) => (
            <div key={u.id} className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-ink font-semibold">{u.name} <span className="text-sand/50 font-normal">· {u.role}</span></p>
                <p className="text-sand/80 text-sm font-mono">{u.email} · {u.phone || "no phone"}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`tag ${
                  u.kyc_status === "approved" ? "border-live text-live"
                  : u.kyc_status === "submitted" ? "border-gold text-goldBright"
                  : u.kyc_status === "rejected" ? "border-sold text-sold"
                  : "border-line text-sand"}`}>
                  {u.kyc_status === "approved" ? "KYC approved" : u.kyc_status === "submitted" ? "KYC review" : u.kyc_status === "rejected" ? "KYC rejected" : "no KYC"}
                </span>
                {u.kyc_status === "submitted" && <>
                  <button className="btn-gold !py-1.5" onClick={() => decideKyc(u.id, "approved")}>Approve KYC</button>
                  <button className="btn-ghost !py-1.5" onClick={() => decideKyc(u.id, "rejected")}>Reject</button>
                </>}
              </div>
            </div>
          ))}
          {!users.length && <p className="text-sand/80">No registrations yet.</p>}
        </div>
      )}

      {tab === "lots" && (
        <div className="space-y-3">
          {lots.map((l) => (
            <div key={l.id} className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {l.image_url && <img src={l.image_url} alt="" className="w-14 h-14 object-cover rounded-lg" />}
                <div>
                  <p className="text-ink font-semibold">{l.title}</p>
                  <p className="text-sand/80 text-sm">{l.event_title} · {l.seller_name} · starts GH₵ {l.start_price}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {l.status === "approved" && (
                  <input type="number" title="Run order (lower runs first)" defaultValue={l.lot_order || 0}
                    onBlur={(e) => api.post(`/admin/lots/${l.id}/order`, { lot_order: e.target.value })}
                    className="input !w-20 !py-1 text-sm" aria-label="Run order" />
                )}
                <span className="tag border-line text-sand">{l.status}</span>
                {l.status === "pending" && <>
                  <button className="btn-gold !py-1.5" onClick={() => setLot(l.id, "approved")}>Approve</button>
                  <button className="btn-ghost !py-1.5" onClick={() => setLot(l.id, "rejected")}>Reject</button>
                </>}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "payouts" && (
        <div className="space-y-3">
          {payouts.map((p) => (
            <div key={p.id} className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-ink font-semibold">{p.title} <span className="font-mono text-goldBright">GH₵ {p.final_price?.toLocaleString()}</span></p>
                <p className="text-sand text-sm">Seller · {p.seller_name} · Buyer · {p.buyer_name}</p>
                <p className={`text-sm font-mono ${p.payout_momo ? "text-goldBright" : "text-sold"}`}>
                  {p.payout_momo ? `Pay to · ${p.payout_momo} (${p.payout_network})` : `⚠ No MoMo on file — phone ${p.seller_phone || "unknown"}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {p.paid_out
                  ? <span className="tag border-live text-live">Payout sent</span>
                  : p.escrow_status === "released"
                  ? <button className="btn-gold !py-1.5" onClick={() => api.post(`/admin/payouts/${p.id}/paid`).then(load)}>Mark payout sent</button>
                  : <span className={`tag ${p.escrow_status === "disputed" ? "border-sold text-sold" : "border-gold text-goldBright"}`}>
                      {p.escrow_status === "disputed" ? "Disputed" : "In escrow"}
                    </span>}
              </div>
            </div>
          ))}
          {!payouts.length && <p className="text-sand">No paid sales yet — payouts appear here after buyers pay.</p>}
        </div>
      )}

      {tab === "deliveries" && (
        <div className="space-y-3">
          {deliveries.map((d) => {
            const NEXT = { requested: "accepted", accepted: "in_transit", in_transit: "delivered" };
            const NEXT_LABEL = { requested: "Assign rider", accepted: "Mark in transit", in_transit: "Mark delivered" };
            return (
              <div key={d.id} className="card p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-ink font-semibold">HB-{String(d.id).padStart(5, "0")} · {d.title}</p>
                  <p className="text-sand text-sm">To · {d.dropoff_address} · {d.dropoff_phone} ({d.buyer_name})</p>
                  <p className="text-sand text-sm">From · {d.seller_name} ({d.seller_phone || "no phone"}){d.note ? ` · “${d.note}”` : ""}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`tag ${d.status === "delivered" ? "border-live text-live" : "border-gold text-goldBright"}`}>{d.status.replace("_", " ")}</span>
                  {NEXT[d.status] && (
                    <button className="btn-gold !py-1.5"
                      onClick={() => api.post(`/admin/deliveries/${d.id}/status`, { status: NEXT[d.status] }).then(load)}>
                      {NEXT_LABEL[d.status]}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {!deliveries.length && <p className="text-sand">No HaloRide requests yet.</p>}
        </div>
      )}

      {tab === "events" && (
        <div className="card p-6 max-w-lg">
          <label className="label">Event title</label>
          <input className="input mb-4" value={ev.title} onChange={(e) => setEv({ ...ev, title: e.target.value })} placeholder="Saturday Lane · Kumasi" />
          <label className="label">Description</label>
          <input className="input mb-4" value={ev.description} onChange={(e) => setEv({ ...ev, description: e.target.value })} placeholder="Electronics, phones and accessories" />
          <label className="label">Date & time (first lane)</label>
          <input type="datetime-local" className="input mb-4" value={ev.starts_at} onChange={(e) => setEv({ ...ev, starts_at: e.target.value })} />
          <label className="label">Repeat weekly for</label>
          <select className="input mb-5" value={ev.repeat_weeks} onChange={(e) => setEv({ ...ev, repeat_weeks: Number(e.target.value) })}>
            {[1, 2, 4, 8, 12].map((n) => <option key={n} value={n}>{n === 1 ? "Just once" : `${n} weeks (a consistent series)`}</option>)}
          </select>
          <button className="btn-gold" onClick={createEvent}>{ev.repeat_weeks > 1 ? "Schedule series" : "Schedule event"}</button>
          {msg && <p className="text-gold text-sm mt-3">{msg}</p>}
          <p className="text-sand/80 text-sm mt-4">To go live at start time: open the event's lane page and press "Open the lane".</p>
        </div>
      )}
    </div>
  );
}
