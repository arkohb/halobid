import { useEffect, useRef, useState } from "react";
import api from "../api";

export default function NotificationsBell() {
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const load = () => api.get("/notifications").then((r) => setData(r.data)).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => { clearInterval(t); document.removeEventListener("pointerdown", close); };
  }, []);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && data.unread) api.post("/notifications/read").then(load);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} aria-label={`Notifications, ${data.unread} unread`}
        className="relative text-cream/80 hover:text-gold text-xl leading-none">
        🔔
        {data.unread > 0 && (
          <span className="absolute -top-1.5 -right-2 bg-sold text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
            {data.unread > 9 ? "9+" : data.unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 mt-3 w-80 max-h-96 overflow-y-auto card p-2 z-30 text-left">
          {data.items.map((n) => (
            <div key={n.id} className={`px-3 py-2.5 rounded-xl ${n.read ? "" : "bg-gold/10"}`}>
              <p className="text-ink text-sm font-semibold">{n.title}</p>
              <p className="text-sand text-xs mt-0.5">{n.body}</p>
            </div>
          ))}
          {!data.items.length && <p className="text-sand text-sm p-3">Nothing yet — bids, wins and payouts land here.</p>}
        </div>
      )}
    </div>
  );
}
