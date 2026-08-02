import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../api";
import KenteStrip from "../components/KenteStrip";

const Stars = ({ n }) => <span className="text-goldBright">{"★".repeat(Math.round(n))}{"☆".repeat(5 - Math.round(n))}</span>;

export default function Store() {
  const { sellerId } = useParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [following, setFollowing] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    api.get(`/store/${sellerId}`).then((r) => setD(r.data)).catch((e) => setErr(e.response?.data?.error || "Store not found."));
    if (user) api.get("/follow/mine").then((r) => setFollowing(r.data.includes(Number(sellerId)))).catch(() => {});
  }, [sellerId]);

  const toggleFollow = async () => {
    const { data } = await api.post(`/follow/${sellerId}`);
    setFollowing(data.following);
  };

  if (err) return <p className="text-center text-sold py-16">{err}</p>;
  if (!d) return <p className="text-center text-sand py-16">Loading store…</p>;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <div className="card overflow-hidden mb-6">
        <KenteStrip />
        <div className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl text-ink">{d.seller.name}'s Garage</h1>
            <p className="text-sand text-sm mt-1">Trading on HaloBid since {new Date(d.seller.created_at + "Z").toLocaleDateString("en-GH", { month: "long", year: "numeric" })}</p>
          </div>
          <div className="text-right">
            {user && (
              <button className={`${following ? "btn-ghost" : "btn-gold"} !py-1.5 mb-2`} onClick={toggleFollow}>
                {following ? "✓ Following" : "+ Follow seller"}
              </button>
            )}
            <br />
            {d.rating.avg
              ? <><p className="text-2xl"><Stars n={d.rating.avg} /></p><p className="text-sand text-sm">{d.rating.avg} · {d.rating.count} review{d.rating.count > 1 ? "s" : ""}</p></>
              : <p className="text-sand text-sm">No reviews yet</p>}
          </div>
        </div>
      </div>

      <h2 className="font-display text-2xl text-ink mb-3">Lots</h2>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-10">
        {d.lots.map((l) => (
          <div key={l.id} className="card overflow-hidden">
            {l.thumb ? <img src={l.thumb} alt={l.title} className="h-36 w-full object-cover" /> : <div className="h-36 bg-line/50" />}
            <div className="p-3">
              <p className="text-ink font-semibold text-sm">{l.title}</p>
              <p className="font-mono text-xs mt-1">
                {l.status === "sold"
                  ? <span className="text-live">SOLD · GH₵ {l.final_price?.toLocaleString()}</span>
                  : <span className="text-goldBright">Starts GH₵ {l.start_price?.toLocaleString()}{l.buy_now_price ? ` · ⚡ ${l.buy_now_price.toLocaleString()}` : ""}</span>}
              </p>
            </div>
          </div>
        ))}
        {!d.lots.length && <p className="text-sand">Nothing listed yet.</p>}
      </div>

      {!!d.reviews.length && <>
        <h2 className="font-display text-2xl text-ink mb-3">Reviews</h2>
        <div className="space-y-3">
          {d.reviews.map((r, i) => (
            <div key={i} className="card p-4">
              <p><Stars n={r.stars} /> <span className="text-sand text-sm">· {r.buyer_name} · {r.title}</span></p>
              {r.comment && <p className="text-ink text-sm mt-1">{r.comment}</p>}
            </div>
          ))}
        </div>
      </>}
    </div>
  );
}
