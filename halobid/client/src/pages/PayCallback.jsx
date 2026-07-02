import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import api from "../api";
import { useAuth } from "../context/AuthContext";

export default function PayCallback() {
  const [params] = useSearchParams();
  const [state, setState] = useState("checking");
  const { refresh } = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    const ref = params.get("reference") || params.get("trxref");
    if (!ref) return setState("failed");
    api.get(`/payments/verify/${ref}`)
      .then((r) => { setState(r.data.ok ? "success" : "failed"); refresh(); })
      .catch(() => setState("failed"));
  }, []);

  return (
    <div className="max-w-md mx-auto px-4 py-20 text-center">
      <div className="card p-8">
        {state === "checking" && <p className="font-display text-2xl text-goldBright">Confirming your payment…</p>}
        {state === "success" && <>
          <p className="font-display text-3xl text-live mb-2">Payment confirmed</p>
          <p className="text-sand/80 mb-6">You're all set. Head back to your dashboard.</p>
          <button className="btn-gold" onClick={() => nav("/bidder")}>Go to dashboard</button>
        </>}
        {state === "failed" && <>
          <p className="font-display text-3xl text-sold mb-2">Payment not confirmed</p>
          <p className="text-sand/80 mb-6">The charge didn't go through. You can retry from your dashboard.</p>
          <button className="btn-ghost" onClick={() => nav("/bidder")}>Back to dashboard</button>
        </>}
      </div>
    </div>
  );
}
