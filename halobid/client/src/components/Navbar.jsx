import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Navbar() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const dash = user?.role === "admin" ? "/admin" : user?.role === "seller" ? "/seller" : "/bidder";
  return (
    <header className="border-b border-line bg-ink/90 backdrop-blur sticky top-0 z-20">
      <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
        <Link to="/" className="font-display text-2xl text-goldBright tracking-tight">
          Halo<span className="text-cream">Bid</span>
        </Link>
        <nav className="flex items-center gap-3 text-sm">
          <Link to="/events" className="text-sand hover:text-gold">Auction calendar</Link>
          {user ? (
            <>
              <Link to={dash} className="text-sand hover:text-gold">Dashboard</Link>
              <button className="btn-ghost !py-1.5" onClick={() => { signOut(); nav("/"); }}>Sign out</button>
            </>
          ) : (
            <Link to="/auth" className="btn-gold !py-1.5">Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}
