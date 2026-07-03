import { BrowserRouter, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Navbar from "./components/Navbar";
import WelcomeSplash from "./components/WelcomeSplash";
import { useState } from "react";
import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Events from "./pages/Events";
import Live from "./pages/Live";
import Admin from "./pages/Admin";
import Seller from "./pages/Seller";
import Bidder from "./pages/Bidder";
import PayCallback from "./pages/PayCallback";
import Kyc from "./pages/Kyc";
import Receipt from "./pages/Receipt";
import Browse from "./pages/Browse";
import Store from "./pages/Store";
import Terms from "./pages/Terms";
import Account from "./pages/Account";
import Lot from "./pages/Lot";
import Results from "./pages/Results";
import Watchlist from "./pages/Watchlist";

function SplashGate() {
  const { user, farewell, completeSignOut } = useAuth();
  const [show, setShow] = useState(true);
  const nav = useNavigate();
  if (farewell !== null) {
    const bye = () => { completeSignOut(); nav("/"); };
    return <WelcomeSplash name={farewell} mode="out" onDone={bye} />;
  }
  if (!user || !show || sessionStorage.getItem("halobid_splash") !== "1") return null;
  const done = () => { sessionStorage.removeItem("halobid_splash"); setShow(false); };
  return <WelcomeSplash name={user.name} onDone={done} />;
}

function Guard({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/auth" />;
  if (role && user.role !== role) return <Navigate to="/" />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <SplashGate />
        <Navbar />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/events" element={<Events />} />
          <Route path="/browse" element={<Browse />} />
          <Route path="/store/:sellerId" element={<Store />} />
          <Route path="/lot/:lotId" element={<Lot />} />
          <Route path="/results" element={<Results />} />
          <Route path="/watchlist" element={<Guard><Watchlist /></Guard>} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/account" element={<Guard><Account /></Guard>} />
          <Route path="/live/:eventId" element={<Live />} />
          <Route path="/pay/callback" element={<PayCallback />} />
          <Route path="/kyc" element={<Guard><Kyc /></Guard>} />
          <Route path="/receipt/:lotId" element={<Guard><Receipt /></Guard>} />
          <Route path="/admin" element={<Guard role="admin"><Admin /></Guard>} />
          <Route path="/seller" element={<Guard role="seller"><Seller /></Guard>} />
          <Route path="/bidder" element={<Guard role="bidder"><Bidder /></Guard>} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
