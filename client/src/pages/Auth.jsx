import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

export default function Auth() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get("mode") === "register" ? "register" : "login");
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", role: "bidder" });
  const [err, setErr] = useState("");
  const [agreed, setAgreed] = useState(false);
  const { signIn } = useAuth();
  const nav = useNavigate();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setErr("");
    try {
      const { data } = await api.post(`/auth/${mode}`, form);
      signIn(data.token, data.user);
      const u = data.user;
      if (u.role === "admin") nav("/admin");
      else if (!u.kyc_submitted) nav("/kyc");
      else nav(u.role === "seller" ? "/seller" : "/bidder");
    } catch (e) { setErr(e.response?.data?.error || "Something went wrong."); }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="card p-7">
        <h1 className="font-display text-3xl text-ink mb-1">{mode === "login" ? "Welcome back" : "Join the lane"}</h1>
        <p className="text-sand text-sm mb-6">
          {mode === "login" ? "Sign in to your HaloBid account." : "New accounts are reviewed by our team before you can trade."}
        </p>
        {mode === "register" && (
          <>
            <label className="label">Full name</label>
            <input className="input mb-4" value={form.name} onChange={set("name")} placeholder="Kwame Asante" />
            <label className="label">Phone</label>
            <input className="input mb-4" value={form.phone} onChange={set("phone")} placeholder="024 000 0000" />
            <label className="label">I want to</label>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {["bidder", "seller"].map((r) => (
                <button key={r} onClick={() => setForm({ ...form, role: r })}
                  className={`rounded-xl border py-2.5 capitalize ${form.role === r ? "border-gold text-goldBright" : "border-line text-sand"}`}>
                  {r === "bidder" ? "Bid on items" : "Sell items"}
                </button>
              ))}
            </div>
          </>
        )}
        <label className="label">Email</label>
        <input className="input mb-4" value={form.email} onChange={set("email")} placeholder="you@example.com" />
        <label className="label">Password</label>
        <input type="password" className="input mb-5" value={form.password} onChange={set("password")}
          onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="••••••••" />
        {mode === "register" && (
          <label className="flex items-start gap-2 text-sm text-sand mb-4 cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-[#C9A227]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            <span>I agree to the <a href="/terms" target="_blank" className="text-goldBright underline">Terms & Auction Rules</a>, including the 48-hour payment deadline and deposit forfeiture for unpaid wins.</span>
          </label>
        )}
        {err && <p className="text-sold text-sm mb-3">{err}</p>}
        <button className="btn-gold w-full" onClick={submit} disabled={mode === "register" && !agreed}>{mode === "login" ? "Sign in" : "Create account"}</button>
        <button className="text-sand text-sm mt-4 hover:text-goldBright w-full"
          onClick={() => setMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "New here? Create an account" : "Already registered? Sign in"}
        </button>
      </div>
    </div>
  );
}
