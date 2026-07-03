import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../api";

const cedis = (n) => "GH₵ " + Number(n || 0).toLocaleString("en-GH", { minimumFractionDigits: 2 });

export default function Receipt() {
  const { lotId } = useParams();
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get(`/receipts/${lotId}`).then((res) => setR(res.data))
      .catch((e) => setErr(e.response?.data?.error || "Could not load this receipt."));
  }, [lotId]);

  if (err) return <div className="max-w-md mx-auto px-4 py-16 text-center text-sold">{err}</div>;
  if (!r) return <div className="max-w-md mx-auto px-4 py-16 text-center text-sand">Loading receipt…</div>;

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      {/* Kente frame along all edges */}
      <div className="kente rounded-2xl p-2.5 shadow-glow">
        <div className="bg-panel rounded-xl p-8 md:p-10">
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="font-display text-3xl text-ink">Halo<span className="text-goldBright">Bid</span></p>
              <p className="text-xs uppercase tracking-[0.25em] text-sand mt-1">Official auction receipt</p>
            </div>
            <div className="text-right">
              <p className="font-mono text-sm text-goldBright">{r.receipt_no}</p>
              <p className="font-mono text-xs text-sand">{r.paid_at ? new Date(r.paid_at + "Z").toLocaleString("en-GH") : ""}</p>
            </div>
          </div>

          <div className="border-t border-line my-5" />

          <div className="grid sm:grid-cols-2 gap-5 text-sm">
            <div>
              <p className="label">Buyer</p>
              <p className="text-ink font-semibold">{r.buyer.name}</p>
              <p className="text-sand">{r.buyer.email}</p>
              <p className="text-sand">{r.buyer.phone}</p>
            </div>
            <div>
              <p className="label">Seller</p>
              <p className="text-ink font-semibold">{r.seller}</p>
              <p className="label mt-3">Auction event</p>
              <p className="text-ink">{r.event_title}</p>
            </div>
          </div>

          <div className="mt-6 bg-cream/70 border border-line rounded-xl p-5">
            <p className="label">Item</p>
            <p className="font-display text-2xl text-ink">{r.item}</p>
            {r.description && <p className="text-sand text-sm mt-1">{r.description}</p>}
            <div className="mt-4 space-y-1.5">
              <div className="flex justify-between text-sm"><span className="text-sand">Hammer price</span><span className="font-mono text-ink">{cedis(r.hammer_price)}</span></div>
              {r.buyer_fee > 0 && <div className="flex justify-between text-sm"><span className="text-sand">Buyer fee</span><span className="font-mono text-ink">{cedis(r.buyer_fee)}</span></div>}
              <div className="flex items-end justify-between border-t border-line pt-2">
                <p className="text-sand text-sm">Total paid</p>
                <p className="font-mono font-bold text-3xl text-goldBright tabular-nums">{cedis(r.total_paid)}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-between items-center gap-3 mt-5 text-sm">
            <p className="text-sand">Paystack ref · <span className="font-mono text-ink">{r.reference}</span></p>
            <span className="tag border-live text-live !text-sm px-3 py-1">PAID</span>
          </div>

          <div className="border-t border-line mt-6 pt-4 flex justify-between items-center">
            <p className="text-xs text-sand">Thank you for trading on HaloBid. Keep this receipt for pickup and your records.</p>
            <button onClick={() => window.print()} className="btn-gold !py-1.5 no-print">Print / Save PDF</button>
          </div>
        </div>
      </div>
    </div>
  );
}
