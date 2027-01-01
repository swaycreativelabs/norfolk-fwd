// send-knock: a gate-crasher knocks on a key-holder's door.
// Checks the limits, saves the knock, and emails the key-holder from knock@norfolkfwd.com
// with the creator's address as reply-to, so the key-holder answers from their own inbox.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   RESEND_API_KEY   from resend.com, with norfolkfwd.com verified
//   KNOCK_FROM       optional, default "Norfolk FWD <knock@norfolkfwd.com>"
//   CREATOR_DOOR_OPEN  "true" to accept knocks; anything else refuses them (pre-launch)
// SUPABASE_URL and the server key (SUPABASE_SECRET_KEYS or SUPABASE_SERVICE_ROLE_KEY) are provided automatically.
// Deploy with "Verify JWT" OFF: the site calls it with the publishable key, which is not a JWT.
// The door switch, honeypot and per-email limits guard it.

import { createClient } from "npm:@supabase/supabase-js@2";

// Server-only key: new-style secret key if the project has one, else the legacy service_role key.
function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) { try { const k = JSON.parse(keys); if (k.default) return k.default; } catch { /* fall through */ } }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MAX_OPEN_KNOCKS = 2;      // per creator email
const OPEN_DAYS = 7;            // a knock counts as open for a week
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const clean = (s: unknown, max: number) => String(s ?? "").trim().slice(0, max);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (Deno.env.get("CREATOR_DOOR_OPEN") !== "true") return json({ error: "The creator door isn't open yet." }, 403);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (b.website) return json({ ok: true }); // honeypot: bots fill hidden fields

  const knock = {
    keyholder_id: clean(b.keyholder_id, 64),
    creator_name: clean(b.creator_name, 80),
    creator_email: clean(b.creator_email, 160).toLowerCase(),
    building: clean(b.building, 600),
    stuck: clean(b.stuck, 300),
    ask: clean(b.ask, 200),
    need_by: clean(b.need_by, 80),
    matched_on: Array.isArray(b.matched_on) ? (b.matched_on as unknown[]).slice(0, 12).map((x) => clean(x, 60)) : [],
  };
  if (!knock.keyholder_id || !knock.creator_name || !knock.building || !knock.stuck || !knock.ask)
    return json({ error: "Please answer every question." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(knock.creator_email))
    return json({ error: "That email doesn't look right." }, 400);
  if (b.age_ok !== true) return json({ error: "Knocks are for creators 18 and up." }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey());

  // The key-holder must be approved, not away, and have a door left this month.
  const { data: kh } = await db.from("public_profiles").select("*").eq("id", knock.keyholder_id).maybeSingle();
  if (!kh) return json({ error: "That key-holder isn't available." }, 404);
  if (kh.away) return json({ error: "That key-holder is away right now." }, 409);
  if (kh.doors_used >= kh.doors) return json({ error: "Their doors are full this month." }, 409);

  // A creator can have at most two open knocks at a time.
  const since = new Date(Date.now() - OPEN_DAYS * 864e5).toISOString();
  const { count: open } = await db.from("knocks").select("id", { count: "exact", head: true })
    .ilike("creator_email", knock.creator_email).eq("status", "sent").gte("created_at", since);
  if ((open ?? 0) >= MAX_OPEN_KNOCKS)
    return json({ error: "You have 2 knocks open. You can knock again when someone answers." }, 429);
  const { count: dup } = await db.from("knocks").select("id", { count: "exact", head: true })
    .ilike("creator_email", knock.creator_email).eq("keyholder_id", knock.keyholder_id).gte("created_at", since);
  if ((dup ?? 0) > 0) return json({ error: "You've already knocked on this door this week." }, 409);

  // Key-holder's email lives only in Auth.
  const { data: u } = await db.auth.admin.getUserById(knock.keyholder_id);
  const to = u?.user?.email;
  if (!to) return json({ error: "That key-holder isn't available." }, 404);
  const { data: full } = await db.from("keyholders").select("full_name").eq("id", knock.keyholder_id).single();
  const first = String(full?.full_name ?? "").trim().split(/\s+/)[0] || "there";

  const { data: saved, error } = await db.from("knocks").insert(knock).select("id, action_token").single();
  if (error) return json({ error: "Couldn't save the knock. Try again." }, 500);

  const base = `${Deno.env.get("SUPABASE_URL")}/functions/v1/knock-action?k=${saved.id}&t=${saved.action_token}`;
  const left = kh.doors - kh.doors_used;
  const row = (k: string, v: string) =>
    v ? `<tr><td style="padding:6px 14px 6px 0;font:600 12px Arial;letter-spacing:.1em;text-transform:uppercase;color:#5b524a;vertical-align:top">${k}</td><td style="padding:6px 0;font:15px/1.45 Arial;color:#1d1a17">${esc(v)}</td></tr>` : "";
  const btn = (href: string, label: string, primary = false) =>
    `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 16px;border-radius:3px;font:700 14px Arial;text-decoration:none;${primary ? "background:#d9806c;color:#1d1a17" : "border:2px solid #1d1a17;color:#1d1a17"}">${label}</a>`;
  const html = `<div style="background:#f3ecd8;padding:28px"><div style="max-width:600px;margin:0 auto;background:#faf5e6;border:1.5px solid #ddd2b8;padding:26px">
  <p style="font:900 22px Arial;margin:0 0 14px">Knock, knock.</p>
  <p style="font:16px/1.5 Arial;margin:0 0 16px">Hi ${esc(first)}, someone's stuck on something you know. Here's their knock:</p>
  <table style="border-left:6px solid #d9806c;background:#f3ecd8;padding:10px 16px;width:100%">
  ${row("From", knock.creator_name)}${row("Building", knock.building)}${row("Stuck on", knock.stuck)}${row("Asking for", knock.ask)}${row("Needs it by", knock.need_by)}${row("Matched on", knock.matched_on.join(", "))}
  </table>
  <p style="font:600 15px/1.5 Arial;margin:20px 0 12px">Can you help? Tap one:</p>
  ${btn(base + "&a=reply", "I've got this", true)}${btn(base + "&a=pass", "Pass")}
  <p style="font:13px/1.5 Arial;color:#5b524a;margin:4px 0 0">"I've got this" opens a reply in your email and uses one door. "Pass" lets ${esc(knock.creator_name)} know kindly, so they can knock on someone else. Hitting reply on this email reaches them too; just tap "I've got this" so we know it's handled.</p>
  <p style="font:13px/1.5 Arial;color:#5b524a;margin:16px 0 0">You have ${left} of ${kh.doors} door${kh.doors > 1 ? "s" : ""} left this month. If a knock sits for 7 days, we'll quietly pass it along so nobody's left waiting. Change your doors or take a break any time at norfolkfwd.com/join.</p>
  </div></div>`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>",
      to: [to],
      reply_to: `${knock.creator_name} <${knock.creator_email}>`,
      subject: `${knock.creator_name} knocked: ${knock.stuck}`.slice(0, 140),
      html,
    }),
  });
  if (!r.ok) {
    await db.from("knocks").delete().eq("id", saved.id);
    return json({ error: "The knock didn't go out. Try again in a minute." }, 502);
  }
  if (b.updates_ok === true) {
    await db.from("mailing_list").upsert(
      { email: knock.creator_email, name: knock.creator_name, role: "gate-crasher", source: "knock", unsubscribed_at: null },
      { onConflict: "email", ignoreDuplicates: false },
    );
  }
  return json({ ok: true, first_name: kh.hide_name ? null : first });
});
