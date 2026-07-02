import { Link } from "react-router-dom";
import RingTimer from "../components/RingTimer";
import { useEffect, useState } from "react";

export default function Landing() {
  const [endsAt, setEndsAt] = useState(Date.now() + 15000);
  useEffect(() => {
    const t = setInterval(() => setEndsAt(Date.now() + 15000), 15000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="max-w-6xl mx-auto px-4 py-16 grid lg:grid-cols-2 gap-12 items-center">
      <div>
        <p className="tag border-gold text-gold inline-block mb-4">Live lane auctions · Ghana</p>
        <h1 className="font-display text-5xl md:text-6xl leading-tight text-cream">
          One lot. One counter.<br /><span className="text-goldBright">Last bid wins.</span>
        </h1>
        <p className="text-sand/80 mt-5 max-w-md">
          HaloBid runs scheduled live auction events the way a real lane runs: items come up one at a time,
          the counter drains, every bid resets the clock, and the hammer falls on the final bidder.
          Verified sellers list. Verified bidders raise the paddle. Paystack settles it.
        </p>
        <div className="flex gap-3 mt-7">
          <Link to="/auth?mode=register" className="btn-gold">Register to bid or sell</Link>
          <Link to="/events" className="btn-ghost">See the calendar</Link>
        </div>
      </div>
      <div className="flex justify-center">
        <RingTimer endsAt={endsAt} windowMs={15000} size={300}>
          <p className="text-[11px] uppercase tracking-widest text-sand/60">Current bid</p>
          <p className="font-mono font-bold text-goldBright text-3xl">GH₵ 4,250</p>
          <p className="text-xs text-sand/70">High bidder · Kwame A.</p>
        </RingTimer>
      </div>
    </div>
  );
}
