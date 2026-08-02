import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";
import RingTimer from "../components/RingTimer";
import KenteStrip from "../components/KenteStrip";

const CAT_ICONS = { "Vehicles": "🚗", "Phones & Electronics": "📱", "Fashion": "👗", "Home & Furniture": "🛋️", "Other": "📦" };

export default function Landing() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [events, setEvents] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [cats, setCats] = useState(Object.keys(CAT_ICONS));
  const [endsAt, setEndsAt] = useState(Date.now() + 30000);

  useEffect(() => {
    api.get("/events").then((r) => setEvents(r.data)).catch(() => {});
    api.get("/lots/search").then((r) => setFeatured(r.data.slice(0, 8))).catch(() => {});
    api.get("/config").then((r) => setCats(r.data.categories)).catch(() => {});
    const t = setInterval(() => setEndsAt(Date.now() + 30000), 30000);
    return () => clearInterval(t);
  }, []);

  const live = events.filter((e) => e.status === "live");
  const upcoming = events.filter((e) => e.status === "scheduled").slice(0, 4);
  const totalLots = events.reduce((n, e) => n + (e.lot_count || 0), 0);
  const search = () => nav(`/browse?q=${encodeURIComponent(q)}`);
  const registerLink = user ? (user.role === "seller" ? "/seller" : "/bidder") : "/auth?mode=register";

  return (
    <div>
      {/* ── Search bar (Copart header-search style) ── */}
      <div className="bg-ink/95 border-t border-line/20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col sm:flex-row gap-2">
          <input className="input !bg-cream flex-1" placeholder="Search inventory…"
            value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
          <button className="btn-gold whitespace-nowrap" onClick={search}>🔍 Search</button>
        </div>
      </div>

      {/* ── LIVE strip (Copart's "Live Auctions Happening Now!") ── */}
      {live.length > 0 && (
        <Link to={live.length === 1 ? `/live/${live[0].id}` : "/events"}
          className="block bg-gold hover:brightness-105 transition">
          <p className="max-w-6xl mx-auto px-4 py-2.5 font-display font-bold text-ink text-center">
            🔴 {live.length} Live Lane{live.length > 1 ? "s" : ""} Happening Now! Join the bidding ›
          </p>
        </Link>
      )}

      {/* ── Hero: headline + 1-2-3 + CTA, signature counter right ── */}
      <div className="max-w-6xl mx-auto px-4 pt-12 pb-10 grid lg:grid-cols-2 gap-10 items-center">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl md:text-5xl leading-tight text-ink">
            100% Online Live Auctions.<br />
            <span className="text-goldBright">{totalLots > 0 ? `${totalLots}+ lots` : "Phones, vehicles & more"}</span> on the lane — Ghana-wide. 🇬🇭
          </h1>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 mt-8">
            {[
              ["1", "Register", "Create your account and pass KYC — one ID, one trader.", registerLink],
              ["2", "Find", "Search the inventory, save alerts, and pre-bid before the lane opens.", "/browse"],
              ["3", "Bid", "Join scheduled live lanes and beat the 30-second counter.", "/events"],
            ].map(([n, t, d, to]) => (
              <Link key={n} to={to} className="card p-4 hover:border-gold transition-colors">
                <p className="font-display text-3xl text-goldBright">{n}</p>
                <p className="font-semibold text-ink mt-1">{t}</p>
                <p className="text-sand text-xs mt-1">{d}</p>
              </Link>
            ))}
          </div>

          <Link to={registerLink} className="btn-gold inline-block mt-7 !px-8 !py-3.5 text-lg font-display">
            {user ? "Go to your dashboard ›" : "Register to Start Bidding ›"}
          </Link>
          <p className="text-xs text-sand/70 mt-3">
            By trading you accept the <Link to="/terms" className="underline">Terms & Auction Rules</Link>.
          </p>
        </div>

        <div className="flex justify-center">
          <RingTimer endsAt={endsAt} windowMs={30000} size={300}>
            <p className="text-[11px] uppercase tracking-widest text-sand">Current bid</p>
            <p className="font-mono font-bold text-goldBright text-3xl">GH₵ 4,250</p>
            <p className="text-xs text-sand">High bidder · Kwame A.</p>
          </RingTimer>
        </div>
      </div>

      {/* ── Category tiles ── */}
      <div className="max-w-6xl mx-auto px-4 pb-10">
        <h2 className="font-display text-2xl text-ink mb-4">Shop by category</h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {cats.map((c) => (
            <Link key={c} to={`/browse?category=${encodeURIComponent(c)}`}
              className="card p-5 text-center hover:border-gold hover:shadow-glow transition">
              <p className="text-4xl">{CAT_ICONS[c] || "📦"}</p>
              <p className="text-ink text-sm font-semibold mt-2">{c}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* ── Featured inventory (Copart's wholesale banner) ── */}
      {featured.length > 0 && (
        <div className="bg-panel border-y border-line">
          <div className="max-w-6xl mx-auto px-4 py-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-2xl text-ink">Featured lots</h2>
              <Link to="/browse" className="btn-ghost !py-1.5 text-sm">View all inventory ›</Link>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {featured.map((l) => (
                <Link key={l.id} to={l.event_status === "live" ? `/live/${l.event_id}` : "/browse"}
                  className="card overflow-hidden hover:border-gold transition">
                  {l.thumb
                    ? <img src={l.thumb} alt={l.title} className="h-28 w-full object-cover" />
                    : <div className="h-28 bg-line/50 flex items-center justify-center text-sand/60 text-sm">No photo</div>}
                  <div className="p-3">
                    <p className="text-ink text-sm font-semibold truncate">{l.title}</p>
                    <p className="font-mono text-xs text-goldBright mt-0.5">
                      {l.buy_now_price ? `⚡ GH₵ ${l.buy_now_price.toLocaleString()}` : `Starts GH₵ ${l.start_price?.toLocaleString()}`}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Today's / upcoming auctions ── */}
      <div className="max-w-6xl mx-auto px-4 py-10">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-2xl text-ink">Auction calendar</h2>
          <Link to="/events" className="btn-ghost !py-1.5 text-sm">Full calendar ›</Link>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          {[...live, ...upcoming].map((e) => (
            <Link key={e.id} to={`/live/${e.id}`} className="card p-4 flex justify-between items-center hover:border-gold transition">
              <div>
                <p className="text-ink font-semibold">{e.title}
                  {e.status === "live" && <span className="tag border-live text-live ml-2">● LIVE</span>}
                </p>
                <p className="font-mono text-sm text-sand/80">
                  {new Date(e.starts_at).toLocaleString("en-GH", { dateStyle: "medium", timeStyle: "short" })} · {e.lot_count} lots
                </p>
              </div>
              <span className="text-goldBright text-xl">›</span>
            </Link>
          ))}
          {!live.length && !upcoming.length && <p className="text-sand">No lanes scheduled yet — check back soon.</p>}
        </div>
      </div>

      {/* ── Sell banner ── */}
      <div className="max-w-6xl mx-auto px-4 pb-10">
        <div className="kente rounded-2xl p-1.5">
          <div className="bg-ink rounded-xl px-6 py-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-3xl text-gold">Sell on HaloBid</h2>
              <p className="text-cream/80 text-sm mt-1 max-w-md">
                List up to 10 photos per item, set a reserve or a ⚡ Buy It Now price, and get paid to your MoMo through protected escrow.
              </p>
            </div>
            <Link to={user?.role === "seller" ? "/seller" : "/auth?mode=register"} className="btn-gold !px-7 !py-3 font-display">
              {user?.role === "seller" ? "List an item ›" : "Become a seller ›"}
            </Link>
          </div>
        </div>
      </div>

      {/* ── Services & trust strip ── */}
      <div className="bg-panel border-t border-line">
        <div className="max-w-6xl mx-auto px-4 py-10 grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
          {[
            ["🛡️", "Escrow protection", "Money held until you confirm receipt.", "/terms"],
            ["📲", "MoMo payments", "Pay and get paid with Mobile Money via Paystack.", "/terms"],
            ["🏍️", "HaloRide delivery", "Door-to-door delivery on every win.", "/terms"],
            ["🪪", "KYC-verified traders", "Every buyer and seller is identity-checked.", "/terms"],
          ].map(([icon, t, d, to]) => (
            <Link key={t} to={to} className="card p-5 hover:border-gold transition">
              <p className="text-3xl">{icon}</p>
              <p className="text-ink font-semibold mt-2 text-sm">{t}</p>
              <p className="text-sand text-xs mt-1">{d}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* ── Footer ── */}
      <footer className="bg-ink">
        <KenteStrip />
        <div className="max-w-6xl mx-auto px-4 py-8 grid sm:grid-cols-3 gap-6 text-sm">
          <div>
            <p className="font-display text-xl text-gold">Halo<span className="text-cream">Bid</span></p>
            <p className="text-cream/60 text-xs mt-2">Ghana's live lane auction house.<br />One lot. One counter. Last bid wins.</p>
          </div>
          <div className="space-y-1.5">
            <p className="text-cream/50 uppercase text-xs tracking-widest mb-2">Marketplace</p>
            <Link to="/browse" className="block text-cream/80 hover:text-gold">Browse lots</Link>
            <Link to="/events" className="block text-cream/80 hover:text-gold">Auction calendar</Link>
            <Link to="/results" className="block text-cream/80 hover:text-gold">Sold price results</Link>
            <Link to={registerLink} className="block text-cream/80 hover:text-gold">{user ? "Dashboard" : "Register"}</Link>
          </div>
          <div className="space-y-1.5">
            <p className="text-cream/50 uppercase text-xs tracking-widest mb-2">Support</p>
            <Link to="/terms" className="block text-cream/80 hover:text-gold">Terms & auction rules</Link>
            <Link to="/account" className="block text-cream/80 hover:text-gold">Account settings</Link>
            <span className="block text-cream/40">© {new Date().getFullYear()} Halo · Kumasi, Ghana 🇬🇭</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
