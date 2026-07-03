import db from "./db.js";

const TERMII_KEY = process.env.TERMII_API_KEY || "";
const TERMII_SENDER = process.env.TERMII_SENDER || "HaloBid";

export function notify(userId, title, body, { sms = false } = {}) {
  try {
    db.prepare("INSERT INTO notifications (user_id, title, body) VALUES (?,?,?)").run(userId, title, body);
    if (sms && TERMII_KEY) {
      const u = db.prepare("SELECT phone FROM users WHERE id=?").get(userId);
      if (u?.phone) {
        fetch("https://api.ng.termii.com/api/sms/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: TERMII_KEY, to: u.phone.replace(/\s/g, ""), from: TERMII_SENDER,
            sms: `${title} — ${body}`, type: "plain", channel: "generic",
          }),
        }).catch(() => {});
      }
    }
  } catch { /* never let a notification break the flow */ }
}

export function notifyAdmins(title, body) {
  for (const a of db.prepare("SELECT id FROM users WHERE role='admin'").all()) notify(a.id, title, body);
}
