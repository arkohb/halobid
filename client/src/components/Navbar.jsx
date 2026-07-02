import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import KenteStrip from "./KenteStrip";

export default function Navbar() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const dash = user?.role === "admin" ? "/admin" : user?.role === "seller" ? "/seller" : "/bidder";
  return (
    <header className="sticky top-0 z-20 no-print">
      <div className="bg-ink">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/" className="font-display text-2xl text-gold tracking-tight">
            Halo<span className="text-cream">Bid</span>
          </Link>
          <nav className="flex items-center gap-3 text-sm">
            <Link to="/events" className="text-cream/80 hover:text-gold">Auction calendar</Link>
            {user ? (
              <>
                <Link to={dash} className="text-cream/80 hover:text-gold">Dashboard</Link>
                <button className="border border-cream/25 text-cream/90 rounded-xl px-4 py-1.5 hover:border-gold hover:text-gold transition-colors"
                  onClick={() => { signOut(); nav("/"); }}>Sign out</button>
              </>
            ) : (
              <Link to="/auth" className="btn-gold !py-1.5">Sign in</Link>
            )}
          </nav>
        </div>
      </div>
      <KenteStrip />
    </header>
  );
}
