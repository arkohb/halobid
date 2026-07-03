import KenteStrip from "../components/KenteStrip";

export default function Terms() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="card overflow-hidden">
        <KenteStrip />
        <div className="p-8 space-y-5 text-sm leading-relaxed">
          <h1 className="font-display text-3xl text-ink">HaloBid Terms & Auction Rules</h1>
          <section>
            <h2 className="font-display text-xl text-goldBright mb-1">1. Accounts & KYC</h2>
            <p className="text-sand">Every trader must complete identity verification with a valid ID. One account per person — duplicate ID numbers are blocked. Accounts may be suspended for fraud, shill bidding, or repeated non-payment.</p>
          </section>
          <section>
            <h2 className="font-display text-xl text-goldBright mb-1">2. Bidding & the deposit</h2>
            <p className="text-sand">A one-time refundable deposit unlocks live bidding. Every bid — manual, pre-bid, or auto-bid — is a binding commitment to buy at that price plus the buyer fee. You may request a deposit refund any time you have no unpaid wins.</p>
          </section>
          <section>
            <h2 className="font-display text-xl text-goldBright mb-1">3. Payment & non-payment</h2>
            <p className="text-sand">Winners must pay within 48 hours of the hammer. Miss the deadline and your deposit is forfeited; a second default suspends your account. Sellers may relist defaulted items.</p>
          </section>
          <section>
            <h2 className="font-display text-xl text-goldBright mb-1">4. Escrow & disputes</h2>
            <p className="text-sand">Buyer payments are held while the buyer inspects the item (48 hours). Funds release to the seller when the buyer confirms receipt or the window closes. Raising an issue freezes the funds while HaloBid reviews; our decision on disputed escrow is final.</p>
          </section>
          <section>
            <h2 className="font-display text-xl text-goldBright mb-1">5. Sellers</h2>
            <p className="text-sand">Describe items honestly, including faults. Bidding on your own lots through any account is prohibited and leads to permanent removal. Payouts go to your registered Mobile Money after escrow release.</p>
          </section>
          <section>
            <h2 className="font-display text-xl text-goldBright mb-1">6. Fees & delivery</h2>
            <p className="text-sand">A buyer fee (shown on the live counter) is added to the hammer price. HaloRide delivery is optional and arranged at the buyer's request.</p>
          </section>
          <p className="text-sand/70 text-xs border-t border-line pt-4">These terms may be updated as HaloBid grows. Continued use means acceptance of the current version.</p>
        </div>
      </div>
    </div>
  );
}
