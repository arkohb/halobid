import { useEffect, useState } from "react";
import api from "../api";
import { useAuth } from "../context/AuthContext";

export default function Account() {
  const { user, refresh } = useAuth();
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [payout, setPayout] = useState({ payout_momo: user.payout_momo || "", payout_network: user.payout_network || "MTN" });
  const [msg, setMsg] = useState("");
  const [history, setHistory] = useState([]);
  useEffect(() => { api.get("/payments/history").then((r) => setHistory(r.data)).catch(() => {}); }, []);

  const changePw = async () => {
    setMsg("");
    try {
      await api.post("/auth/change-password", pw);
      setMsg("Password changed."); setPw({ current_password: "", new_password: "" });
    } catch (e) { setMsg(e.response?.data?.error || "Could not change password."); }
  };
  const savePayout = async () => {
    setMsg("");
    try {
      await api.put("/auth/payout", payout);
      await refresh();
      setMsg("Payout details saved — payouts go to this MoMo number.");
    } catch (e) { setMsg(e.response?.data?.error || "Could not save payout details."); }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-10 space-y-6">
      <div className="card p-6">
        <h2 className="font-display text-2xl text-ink mb-4">Change password</h2>
        <label className="label">Current password</label>
        <input type="password" className="input mb-4" value={pw.current_password}
          onChange={(e) => setPw({ ...pw, current_password: e.target.value })} />
        <label className="label">New password (min 6 characters)</label>
        <input type="password" className="input mb-4" value={pw.new_password}
          onChange={(e) => setPw({ ...pw, new_password: e.target.value })} />
        <button className="btn-gold w-full" onClick={changePw}>Update password</button>
      </div>

      {user.role === "seller" && (
        <div className="card p-6">
          <h2 className="font-display text-2xl text-ink mb-1">Payout details</h2>
          <p className="text-sand text-sm mb-4">Your escrow payouts are sent to this Mobile Money account.</p>
          <label className="label">MoMo number</label>
          <input className="input mb-4" value={payout.payout_momo}
            onChange={(e) => setPayout({ ...payout, payout_momo: e.target.value })} placeholder="024 000 0000" />
          <label className="label">Network</label>
          <select className="input mb-4" value={payout.payout_network}
            onChange={(e) => setPayout({ ...payout, payout_network: e.target.value })}>
            {["MTN", "Telecel", "AirtelTigo"].map((n) => <option key={n}>{n}</option>)}
          </select>
          <button className="btn-gold w-full" onClick={savePayout}>Save payout details</button>
        </div>
      )}
      {msg && <p className="text-goldBright text-sm text-center">{msg}</p>}

      <div className="card p-6">
        <h2 className="font-display text-2xl text-ink mb-4">Payment history</h2>
        <div className="space-y-1.5 text-sm max-h-72 overflow-y-auto">
          {history.map((p) => (
            <div key={p.id} className="flex justify-between items-center border-b border-line/60 pb-1.5">
              <div>
                <p className="text-ink">{p.type === "deposit" ? "Bidder deposit" : p.lot_title || "Invoice"}</p>
                <p className="text-sand text-xs font-mono">{new Date(p.created_at + "Z").toLocaleString("en-GH")} · {p.reference || "—"}</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-goldBright">GH₵ {p.amount.toLocaleString()}</p>
                <span className={`tag !text-[10px] ${p.status === "success" ? "border-live text-live" : p.status === "refunded" ? "border-gold text-goldBright" : p.status === "failed" ? "border-sold text-sold" : "border-line text-sand"}`}>{p.status}</span>
              </div>
            </div>
          ))}
          {!history.length && <p className="text-sand">No payments yet.</p>}
        </div>
      </div>
    </div>
  );
}
