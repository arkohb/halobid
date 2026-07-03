import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import { compressImage } from "../img";
import KenteStrip from "../components/KenteStrip";

const ID_TYPES = ["Ghana Card", "Passport", "Driver's License", "Voter ID"];

export default function Kyc() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ id_type: "Ghana Card", id_number: "", id_image: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setF({ ...f, id_image: await compressImage(file, 1000, 0.75) });
  };

  const submit = async () => {
    setErr(""); setBusy(true);
    try {
      await api.post("/auth/kyc", f);
      await refresh();
      nav(user.role === "seller" ? "/seller" : "/bidder");
    } catch (e) { setErr(e.response?.data?.error || "Something went wrong."); }
    setBusy(false);
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <div className="card overflow-hidden">
        <KenteStrip />
        <div className="p-7">
          <h1 className="font-display text-3xl text-ink mb-1">Identity check</h1>
          {user?.kyc_status === "rejected" && (
            <p className="bg-sold/10 border border-sold/40 text-sold rounded-xl px-4 py-2.5 text-sm mb-4">
              Your previous submission was rejected. Please resubmit with a clear, readable photo of a valid ID.
            </p>
          )}
          <p className="text-sand text-sm mb-6">
            Every trader on HaloBid is KYC-verified. Submit a valid ID — our team reviews and approves it before your account is activated.
          </p>
          <label className="label">ID type</label>
          <select className="input mb-4" value={f.id_type} onChange={(e) => setF({ ...f, id_type: e.target.value })}>
            {ID_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <label className="label">ID number</label>
          <input className="input mb-4" value={f.id_number} onChange={(e) => setF({ ...f, id_number: e.target.value })}
            placeholder="GHA-000000000-0" />
          <label className="label">Photo of your ID</label>
          <input type="file" accept="image/*" onChange={onFile}
            className="block w-full text-sm text-sand mb-3 file:btn-gold file:border-0 file:mr-3" />
          {f.id_image && <img src={f.id_image} alt="ID preview" className="rounded-xl border border-line mb-4 max-h-52 object-contain" />}
          {err && <p className="text-sold text-sm mb-3">{err}</p>}
          <button className="btn-gold w-full" disabled={busy || !f.id_image} onClick={submit}>
            {busy ? "Submitting…" : "Submit for verification"}
          </button>
        </div>
      </div>
    </div>
  );
}
