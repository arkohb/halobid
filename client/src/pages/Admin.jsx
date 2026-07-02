import { useEffect, useState } from "react";
import api from "../api";

export default function Admin() {
  const [tab, setTab] = useState("users");
  const [users, setUsers] = useState([]);
  const [lots, setLots] = useState([]);
  const [ev, setEv] = useState({ title: "", description: "", starts_at: "" });
  const [msg, setMsg] = useState("");

  const load = () => {
    api.get("/admin/users").then((r) => setUsers(r.data));
    api.get("/admin/lots").then((r) => setLots(r.data));
  };
  useEffect(load, []);

  const setStatus = (id, status) => api.post(`/admin/users/${id}/status`, { status }).then(load);
  const setLot = (id, status) => api.post(`/admin/lots/${id}/status`, { status }).then(load);
  const createEvent = async () => {
    setMsg("");
    try {
      await api.post("/admin/events", { ...ev, starts_at: new Date(ev.starts_at).toISOString() });
      setMsg("Event scheduled."); setEv({ title: "", description: "", starts_at: "" });
    } catch (e) { setMsg(e.response?.data?.error || "Could not create event."); }
  };

  const pendingU = users.filter((u) => u.status === "pending");
  const pendingL = lots.filter((l) => l.status === "pending");

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl text-ink mb-6">Auction house control</h1>
      <div className="flex gap-2 mb-6">
        {[["users", `Verify users (${pendingU.length})`], ["lots", `Approve lots (${pendingL.length})`], ["events", "Schedule event"]].map(([k, t]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`rounded-xl px-4 py-2 border ${tab === k ? "border-gold text-goldBright" : "border-line text-sand"}`}>{t}</button>
        ))}
      </div>

      {tab === "users" && (
        <div className="space-y-3">
          {users.map((u) => (
            <div key={u.id} className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-ink font-semibold">{u.name} <span className="text-sand/50 font-normal">· {u.role}</span></p>
                <p className="text-sand/80 text-sm font-mono">{u.email} · {u.phone || "no phone"}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`tag ${u.status === "verified" ? "border-live text-live" : u.status === "rejected" ? "border-sold text-sold" : "border-gold text-goldBright"}`}>{u.status}</span>
                {u.status === "pending" && <>
                  <button className="btn-gold !py-1.5" onClick={() => setStatus(u.id, "verified")}>Verify</button>
                  <button className="btn-ghost !py-1.5" onClick={() => setStatus(u.id, "rejected")}>Reject</button>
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

      {tab === "events" && (
        <div className="card p-6 max-w-lg">
          <label className="label">Event title</label>
          <input className="input mb-4" value={ev.title} onChange={(e) => setEv({ ...ev, title: e.target.value })} placeholder="Saturday Lane · Kumasi" />
          <label className="label">Description</label>
          <input className="input mb-4" value={ev.description} onChange={(e) => setEv({ ...ev, description: e.target.value })} placeholder="Electronics, phones and accessories" />
          <label className="label">Date & time</label>
          <input type="datetime-local" className="input mb-5" value={ev.starts_at} onChange={(e) => setEv({ ...ev, starts_at: e.target.value })} />
          <button className="btn-gold" onClick={createEvent}>Schedule event</button>
          {msg && <p className="text-gold text-sm mt-3">{msg}</p>}
          <p className="text-sand/80 text-sm mt-4">To go live at start time: open the event's lane page and press "Open the lane".</p>
        </div>
      )}
    </div>
  );
}
