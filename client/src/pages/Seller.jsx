import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import { compressImage } from "../img";

export default function Seller() {
  const { user } = useAuth();
  const [lots, setLots] = useState([]);
  const [events, setEvents] = useState([]);
  const [f, setF] = useState({ event_id: "", title: "", description: "", start_price: "", reserve_price: "" });
  const [images, setImages] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get("/seller/lots").then((r) => setLots(r.data));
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

  const submit = async () => {
    setMsg(""); setBusy(true);
    try {
      await api.post("/seller/lots", { ...f, images });
      setMsg("Item submitted — it will appear in the lane once approved.");
      setF({ event_id: "", title: "", description: "", start_price: "", reserve_price: "" });
      setImages([]);
      load();
    } catch (e) { setMsg(e.response?.data?.error || "Could not submit item."); }
    setBusy(false);
  };

  if (!user.kyc_submitted) return <NeedsKyc />;
  if (user.status !== "verified") return <Pending role="seller" />;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 grid lg:grid-cols-2 gap-8">
      <div className="card p-6 h-fit">
        <h2 className="font-display text-2xl text-ink mb-4">List an item</h2>
        <label className="label">Auction event</label>
        <select className="input mb-4" value={f.event_id} onChange={(e) => setF({ ...f, event_id: e.target.value })}>
          <option value="">Choose an upcoming event</option>
          {events.map((e) => <option key={e.id} value={e.id}>{e.title} — {new Date(e.starts_at).toLocaleDateString()}</option>)}
        </select>
        <label className="label">Item title</label>
        <input className="input mb-4" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="iPhone 13 Pro · 256GB" />
        <label className="label">Description</label>
        <textarea className="input mb-4" rows="3" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Condition, accessories, pickup location…" />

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
        </div>
        <button className="btn-gold w-full" disabled={busy} onClick={submit}>{busy ? "Uploading…" : "Submit for approval"}</button>
        {msg && <p className="text-goldBright text-sm mt-3">{msg}</p>}
      </div>

      <div>
        <h2 className="font-display text-2xl text-ink mb-4">Your lots</h2>
        <div className="space-y-3">
          {lots.map((l) => (
            <div key={l.id} className="card p-4">
              <div className="flex justify-between items-start gap-3">
                <div>
                  <p className="text-ink font-semibold">{l.title}</p>
                  <p className="text-sand text-sm">{l.event_title} · starts GH₵ {l.start_price}</p>
                </div>
                <span className={`tag ${l.status === "sold" ? "border-live text-live" : l.status === "approved" ? "border-gold text-goldBright" : l.status === "rejected" || l.status === "passed" ? "border-sold text-sold" : "border-line text-sand"}`}>{l.status}</span>
              </div>
              {l.status === "sold" && (
                <p className="font-mono text-sm text-goldBright mt-2">
                  Hammer price GH₵ {l.final_price?.toLocaleString()} · won by {l.winner_name} ·{" "}
                  {l.paid ? <Link className="underline" to={`/receipt/${l.id}`}>View receipt</Link> : "payment pending"}
                </p>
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
          Your KYC has been submitted. Our team reviews every {role} account before trading opens — you'll be able to
          {role === "seller" ? " list items" : " bid"} as soon as a HaloBid admin verifies you, usually within a day.
        </p>
      </div>
    </div>
  );
}

export function NeedsKyc() {
  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="card p-8 text-center">
        <p className="font-display text-2xl text-goldBright mb-2">One step left</p>
        <p className="text-sand mb-5">Complete your identity check so our team can verify your account.</p>
        <Link to="/kyc" className="btn-gold inline-block">Complete KYC</Link>
      </div>
    </div>
  );
}
