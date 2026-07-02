import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Navbar from "./components/Navbar";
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
        <Navbar />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/events" element={<Events />} />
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
