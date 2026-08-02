import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

const cedis = (n) => "GH₵ " + Number(n || 0).toLocaleString("en-GH");

export function recordRecentlyViewed(lot) {
  try {
    const key = "halobid_recent";
    const list = JSON.parse(localStorage.getItem(key) || "[]").filter((x) => x.id !== lot.id);
    list.unshift({ id: lot.id, title: lot.title, thumb: lot.thumb || lot.images?.[0] || "", price: lot.start_price });
    localStorage.setItem(key, JSON.stringify(list.slice(0, 8)));
  } catch { /* private mode */ }
}

export default function Lot() {
  const { lotId } = useParams();
  const { user } = useAuth();
  const [l, setL] = useState(null);
  const [err, setErr] = useState("");
  const [imgIdx, setImgIdx] = useState(0);
  const [preMax, setPreMax] = useState("");
  const [msg, setMsg] = useState("");
  const [watched, setWatched] = useState(false);
  const [cfg, setCfg] = useState(null);
  const [offerAmt, setOfferAmt] = useState("");
  const [myOffer, setMyOffer] = useState(null);
  const [destRegion, setDestRegion] = useState("");
  const [planBid, setPlanBid] = useState("");
  const [questions, setQuestions] = useState([]);
  const [qText, setQText] = useState("");

  useEffect(() => {
    setImgIdx(0); setMsg("");
    api.get(`/lots/${lotId}/detail`)
      .then((r) => { setL(r.data); recordRecentlyViewed(r.data); })
      .catch((e) => setErr(e.response?.data?.error || "Lot not found."));
    if (user) {
      api.get("/watchlist").then((r) => setWatched(r.data.includes(Number(lotId)))).catch(() => {});
      api.get(`/lots/${lotId}/my-offer`).then((r) => setMyOffer(r.data)).catch(() => {});
    }
    api.get("/config").then((r) => setCfg(r.data)).catch(() => {});
    api.get(`/lots/${lotId}/questions`).then((r) => setQuestions(r.data)).catch(() => {});
  }, [lotId]);

  const canTrade = user?.role === "bidder" && user.kyc_status === "approved" && user.status === "verified";

  const prebid = async () => {
    setMsg("");
    try {
      const { data } = await api.post("/prebids", { lot_id: l.id, max: preMax });
      setMsg(`🤖 Pre-bid set — the lane will bid for you up to ${cedis(data.max)}.`);
      setPreMax("");
    } catch (e) { setMsg(e.response?.data?.error || "Could not place pre-bid."); }
  };
  const buyNow = async () => {
    if (!window.confirm(`Buy ${l.title} now for ${cedis(l.buy_now_price)}?`)) return;
    try { await api.post(`/lots/${l.id}/buy-now`); setMsg("It's yours! Pay from your dashboard to start the escrow."); }
    catch (e) { setMsg(e.response?.data?.error || "Buy It Now failed."); }
  };
  const toggleWatch = async () => {
    const { data } = await api.post(`/watchlist/${l.id}`);
    setWatched(data.watched);
  };
  const makeOffer = async () => {
    setMsg("");
    try {
      await api.post(`/lots/${l.id}/offers`, { amount: offerAmt });
      setMsg("Offer sent — the seller can accept, counter, or decline.");
      api.get(`/lots/${l.id}/my-offer`).then((r) => setMyOffer(r.data));
      setOfferAmt("");
    } catch (e) { setMsg(e.response?.data?.error || "Could not send offer."); }
  };
  const acceptCounter = async () => {
    try {
      await api.post(`/offers/${myOffer.id}/accept-counter`);
      setMsg("Deal! The item is yours — pay from your dashboard within 48h.");
      setMyOffer({ ...myOffer, status: "accepted" });
    } catch (e) { setMsg(e.response?.data?.error || "Could not accept counter."); }
  };

  const askQuestion = async () => {
    try {
      await api.post(`/lots/${l.id}/questions`, { question: qText });
      setQText(""); setMsg("Question sent — the seller will reply here.");
      api.get(`/lots/${l.id}/questions`).then((r) => setQuestions(r.data));
    } catch (e) { setMsg(e.response?.data?.error || "Could not send question."); }
  };
  const share = () => window.open(
    `https://wa.me/?text=${encodeURIComponent(`Check out ${l.title} on HaloBid — starts ${cedis(l.start_price)}! ${window.location.href}`)}`, "_blank");

  if (err) return <p className="text-center text-sold py-16">{err}</p>;
  if (!l) return <p className="text-center text-sand py-16">Loading lot…</p>;

  const main = l.images[imgIdx];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <p className="text-sand text-sm mb-3">
        <Link to="/browse" className="hover:text-goldBright">Browse</Link> › {l.category} › <span className="text-ink">{l.title}</span>
      </p>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Gallery */}
        <div className="lg:col-span-3 card overflow-hidden">
          {main
            ? <img src={main} alt={l.title} className="w-full h-80 object-contain bg-ink/5" />
            : <div className="w-full h-80 bg-line/50 flex items-center justify-center text-sand/60 font-display text-xl">No photo provided</div>}
          {l.images.length > 1 && (
            <div className="flex gap-1.5 p-2 overflow-x-auto bg-cream/70">
              {l.images.map((src, i) => (
                <button key={i} onClick={() => setImgIdx(i)} aria-label={`Photo ${i + 1}`}
                  className={`shrink-0 rounded-lg overflow-hidden border-2 ${i === imgIdx ? "border-gold" : "border-transparent"}`}>
                  <img src={src} alt="" className="h-14 w-20 object-cover" />
                </button>
              ))}
            </div>
          )}
          <div className="p-6">
            <div className="flex items-start justify-between gap-3">
              <h1 className="font-display text-3xl text-ink">{l.title}</h1>
              <div className="flex gap-2 shrink-0">
                {user && <button onClick={toggleWatch} className="text-2xl" aria-label="Watchlist">
                  <span className={watched ? "" : "grayscale opacity-50"}>⭐</span>
                </button>}
                <button onClick={share} className="btn-ghost !py-1 !px-2.5 text-sm">Share</button>
              </div>
            </div>
            <p className="text-sand mt-2">{l.description || "No description provided."}</p>
            {l.defects && (
              <div className="mt-3 bg-sold/5 border border-sold/30 rounded-xl px-4 py-2.5 text-sm">
                <span className="text-sold font-semibold">Declared faults:</span> <span className="text-ink">{l.defects}</span>
              </div>
            )}
            {Object.keys(l.specs || {}).length > 0 && (
              <div className="mt-5">
                <p className="label">{l.category === "Vehicles" ? "🚗 Vehicle details" : "Item details"}</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                  {(l.spec_schema || []).filter((f2) => l.specs[f2.key]).map((f2) => (
                    <div key={f2.key} className="bg-cream/70 border border-line rounded-xl px-3 py-2">
                      <p className="label !mb-0">{f2.label}</p>
                      <p className="text-ink font-semibold break-words">{l.specs[f2.key]}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 text-sm">
              {[["Lot", `#${l.id}`], ["Condition", l.condition || "—"], ["Location", l.location || "—"], ["Category", l.category]].map(([k, v]) => (
                <div key={k} className="bg-cream/70 border border-line rounded-xl px-3 py-2">
                  <p className="label !mb-0">{k}</p><p className="text-ink font-semibold">{v}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sale info / bid box */}
        <div className="lg:col-span-2 space-y-4">
          <div className="card p-5">
            <p className="label">Sale information</p>
            <p className="text-ink font-semibold">{l.event_title}</p>
            <p className="font-mono text-sm text-sand mt-0.5">
              {new Date(l.starts_at).toLocaleString("en-GH", { dateStyle: "full", timeStyle: "short" })}
            </p>
            <div className="border-t border-line my-4" />
            {l.status === "sold" ? (
              <p className="font-mono text-2xl text-live">SOLD · {cedis(l.final_price)}</p>
            ) : l.status === "passed" ? (
              <p className="font-mono text-xl text-sold">PASSED — reserve not met</p>
            ) : (
              <>
                <p className="text-sand text-sm">Opening bid</p>
                <p className="font-mono font-bold text-3xl text-goldBright">{cedis(l.start_price)}</p>
                {l.event_status === "live" && (
                  <Link to={`/live/${l.event_id}`} className="btn-gold w-full block text-center mt-4">● Join the live lane</Link>
                )}
                {l.event_status === "scheduled" && canTrade && user.deposit_paid && (
                  <div className="mt-4">
                    <p className="label">Pre-bid (auto-bids for you at the lane)</p>
                    <div className="flex gap-2">
                      <input type="number" className="input !py-2" placeholder="Your max (GH₵)"
                        value={preMax} onChange={(e) => setPreMax(e.target.value)} />
                      <button className="btn-gold !py-2 whitespace-nowrap" disabled={!preMax} onClick={prebid}>Set pre-bid</button>
                    </div>
                  </div>
                )}
                {l.buy_now_price && canTrade && l.event_status !== "live" && (
                  <button className="btn-ghost w-full mt-3" onClick={buyNow}>⚡ Buy It Now · {cedis(l.buy_now_price)}</button>
                )}

                {/* Make an Offer / counteroffer */}
                {canTrade && l.event_status === "scheduled" && (
                  <div className="mt-4 border-t border-line pt-3">
                    {!myOffer || ["declined", "expired"].includes(myOffer.status) ? (
                      <>
                        <p className="label">Make the seller an offer</p>
                        <div className="flex gap-2">
                          <input type="number" className="input !py-2" placeholder="Your offer (GH₵)"
                            value={offerAmt} onChange={(e) => setOfferAmt(e.target.value)} />
                          <button className="btn-ghost !py-2 whitespace-nowrap" disabled={!offerAmt} onClick={makeOffer}>💬 Offer</button>
                        </div>
                      </>
                    ) : myOffer.status === "pending" ? (
                      <p className="text-sm text-goldBright">💬 Offer of {cedis(myOffer.amount)} sent — waiting on the seller.</p>
                    ) : myOffer.status === "countered" ? (
                      <div>
                        <p className="text-sm text-ink">Seller countered at <span className="font-mono font-bold text-goldBright">{cedis(myOffer.counter_amount)}</span></p>
                        <button className="btn-gold w-full mt-2 !py-2" onClick={acceptCounter}>Accept counter — buy it</button>
                      </div>
                    ) : (
                      <p className="text-sm text-live">✓ Offer accepted — pay from your dashboard.</p>
                    )}
                  </div>
                )}

                {/* Fee calculator */}
                {cfg && (
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="label">Fee calculator</p>
                    <input type="number" className="input !py-2" placeholder={`If you bid… (GH₵)`}
                      value={planBid} onChange={(e) => setPlanBid(e.target.value)} />
                    {Number(planBid) > 0 && (
                      <p className="text-sm text-sand mt-1.5">
                        Hammer {cedis(planBid)} + {cfg.buyer_fee_pct}% fee = <span className="font-mono font-bold text-goldBright">{cedis(planBid * (1 + cfg.buyer_fee_pct / 100))}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* HaloRide delivery estimate */}
                {cfg && (
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="label">🏍️ HaloRide delivery estimate</p>
                    <select className="input !py-2" value={destRegion} onChange={(e) => setDestRegion(e.target.value)}>
                      <option value="">Deliver to…</option>
                      {cfg.regions.map((r) => <option key={r}>{r}</option>)}
                    </select>
                    {destRegion && (
                      <p className="text-sm text-sand mt-1.5">
                        Estimated <span className="font-mono font-bold text-goldBright">
                          GH₵ {(destRegion === (l.location || "") ? cfg.delivery.same_region : cfg.delivery.cross_region).toLocaleString()}
                        </span> · {destRegion === (l.location || "") ? "within" : "outside"} {l.location || "the item's region"} — final quote at booking.
                      </p>
                    )}
                  </div>
                )}
                {!user && <Link to="/auth?mode=register" className="btn-gold w-full block text-center mt-4">Register to bid ›</Link>}
              </>
            )}
            {msg && <p className="text-goldBright text-sm mt-3">{msg}</p>}
          </div>

          <div className="card p-5">
            <p className="label">Seller</p>
            <Link to={`/store/${l.seller_id}`} className="text-ink font-semibold hover:text-goldBright">{l.seller_name}'s Garage ›</Link>
            <p className="text-sm text-sand mt-0.5">
              {l.seller_rating.avg
                ? <><span className="text-goldBright">{"★".repeat(Math.round(l.seller_rating.avg))}</span> {l.seller_rating.avg} · {l.seller_rating.count} reviews</>
                : "No reviews yet"}
            </p>
          </div>

          {!!l.bids.length && (
            <div className="card p-5">
              <p className="label">Bid history</p>
              <ul className="space-y-1.5 font-mono text-sm max-h-44 overflow-y-auto">
                {l.bids.map((b, i) => (
                  <li key={i} className="flex justify-between">
                    <span className="text-sand">{b.bidder}</span>
                    <span className="text-goldBright tabular-nums">{cedis(b.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Q&A */}
      <div className="mt-10 card p-6">
        <h2 className="font-display text-2xl text-ink mb-3">Questions & answers</h2>
        {user && (
          <div className="flex gap-2 mb-4">
            <input className="input !py-2" placeholder="Ask the seller about this item…" maxLength={300}
              value={qText} onChange={(e) => setQText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && qText && askQuestion()} />
            <button className="btn-gold !py-2 whitespace-nowrap" disabled={!qText} onClick={askQuestion}>Ask</button>
          </div>
        )}
        <div className="space-y-3">
          {questions.map((q) => (
            <div key={q.id} className="border-b border-line pb-2.5">
              <p className="text-ink text-sm"><span className="text-sand">Q · {q.asker}:</span> {q.question}</p>
              {q.answer
                ? <p className="text-ink text-sm mt-1 pl-4 border-l-2 border-gold"><span className="text-goldBright">A · seller:</span> {q.answer}</p>
                : <p className="text-sand text-xs mt-1 pl-4">Awaiting the seller's reply…</p>}
            </div>
          ))}
          {!questions.length && <p className="text-sand text-sm">No questions yet — be the first to ask.</p>}
        </div>
      </div>

      {!!l.similar.length && (
        <div className="mt-10">
          <h2 className="font-display text-2xl text-ink mb-4">Similar lots</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {l.similar.map((s) => (
              <Link key={s.id} to={`/lot/${s.id}`} className="card overflow-hidden hover:border-gold transition">
                {s.thumb ? <img src={s.thumb} alt={s.title} className="h-28 w-full object-cover" /> : <div className="h-28 bg-line/50" />}
                <div className="p-3">
                  <p className="text-ink text-sm font-semibold truncate">{s.title}</p>
                  <p className="font-mono text-xs text-goldBright mt-0.5">
                    {s.buy_now_price ? `⚡ ${cedis(s.buy_now_price)}` : `Starts ${cedis(s.start_price)}`}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
