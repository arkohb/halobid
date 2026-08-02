import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import KenteStrip from "./KenteStrip";
import NotificationsBell from "./NotificationsBell";

export default function Navbar() {
  const { user, requestSignOut } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const dash = user?.role === "admin" ? "/admin" : user?.role === "seller" ? "/seller" : "/bidder";

  // Close the menu whenever the route changes
  useEffect(() => { setOpen(false); }, [pathname]);

  const links = [
    { to: "/browse", label: "Browse lots" },
    { to: "/events", label: "Calendar" },
    { to: "/results", label: "Results" },
    ...(user ? [{ to: dash, label: "Dashboard" }, { to: "/watchlist", label: "⭐ Watchlist" }, { to: "/account", label: "Account" }] : []),
  ];

  return (
    <header className="sticky top-0 z-30 no-print">
      <div className="bg-ink">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <Link to="/" className="font-display text-2xl text-gold tracking-tight shrink-0 leading-none">
            Halo<span className="text-cream">Bid</span>
          </Link>

          {/* Desktop links */}
          <nav className="hidden lg:flex items-center gap-4 text-sm">
            {links.map((l) => (
              <Link key={l.to} to={l.to}
                className={`whitespace-nowrap hover:text-gold transition-colors ${pathname === l.to ? "text-gold" : "text-cream/80"}`}>
                {l.label}
              </Link>
            ))}
          </nav>

          {/* Right cluster */}
          <div className="flex items-center gap-3 shrink-0">
            {user && <NotificationsBell />}
            {user ? (
              <button onClick={requestSignOut}
                className="hidden lg:inline-block border border-cream/25 text-cream/90 rounded-xl px-3.5 py-1.5 text-sm hover:border-gold hover:text-gold transition-colors whitespace-nowrap">
                Sign out
              </button>
            ) : (
              <Link to="/auth" className="btn-gold !py-1.5 !px-4 text-sm whitespace-nowrap">Sign in</Link>
            )}
            {/* Hamburger — mobile only */}
            <button onClick={() => setOpen(!open)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}
              className="lg:hidden text-cream w-9 h-9 flex flex-col items-center justify-center gap-1.5">
              <span className={`block w-5 h-0.5 bg-cream transition-transform ${open ? "translate-y-2 rotate-45" : ""}`} />
              <span className={`block w-5 h-0.5 bg-cream transition-opacity ${open ? "opacity-0" : ""}`} />
              <span className={`block w-5 h-0.5 bg-cream transition-transform ${open ? "-translate-y-2 -rotate-45" : ""}`} />
            </button>
          </div>
        </div>

        {/* Mobile drawer */}
        {open && (
          <nav className="lg:hidden border-t border-cream/10 px-4 pb-4 pt-2">
            {links.map((l) => (
              <Link key={l.to} to={l.to}
                className={`block py-3 border-b border-cream/10 ${pathname === l.to ? "text-gold" : "text-cream/90"}`}>
                {l.label}
              </Link>
            ))}
            {user ? (
              <button onClick={requestSignOut}
                className="w-full text-left py-3 text-cream/90 hover:text-gold">
                Sign out
              </button>
            ) : (
              <Link to="/auth" className="btn-gold block text-center mt-3">Sign in</Link>
            )}
          </nav>
        )}
      </div>
      <KenteStrip />
    </header>
  );
}
