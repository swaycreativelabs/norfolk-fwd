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
  // Deliberately plain: a personal-looking note lands in Primary, not Promotions.
  const line = (k: string, v: string) => (v ? `<p style="margin:0 0 8px"><b>${k}:</b> ${esc(v)}</p>` : "");
  const html = `<div style="font:15px/1.55 Arial,sans-serif;color:#222;max-width:560px">
  <p>Hi ${esc(first)},</p>
  <p>${esc(knock.creator_name)} found you on Norfolk FWD and is stuck on something you know. Here's their knock:</p>
  <div style="margin:16px 0;padding-left:14px;border-left:3px solid #d9806c">
  ${line("Building", knock.building)}${line("Stuck on", knock.stuck)}${line("Asking for", knock.ask)}${line("Needs it by", knock.need_by)}${line("Matched on", knock.matched_on.join(", "))}
  </div>
  <p>Can you help?<br><a href="${base}&a=reply">I've got this</a> &nbsp;·&nbsp; <a href="${base}&a=pass">Pass</a></p>
  <p style="color:#666;font-size:13px">"I've got this" opens a reply to ${esc(knock.creator_name)} and uses one of your doors (${left} of ${kh.doors} left this month). "Pass" lets them know kindly so they can knock on someone else. Replying to this email reaches them too; just tap "I've got this" so we know it's handled.</p>
  <p style="color:#666;font-size:13px">Norfolk FWD · norfolkfwd.com/join to change your doors or take a break</p>
  </div>`;
  const text = `Hi ${first},\n\n${knock.creator_name} found you on Norfolk FWD and is stuck on something you know. Here's their knock:\n\n` +
    [["Building", knock.building], ["Stuck on", knock.stuck], ["Asking for", knock.ask], ["Needs it by", knock.need_by], ["Matched on", knock.matched_on.join(", ")]]
      .filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n") +
    `\n\nI've got this: ${base}&a=reply\nPass: ${base}&a=pass\n\n"I've got this" opens a reply and uses one of your doors (${left} of ${kh.doors} left this month). "Pass" lets them know kindly.\n\nNorfolk FWD`;

  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>",
      to: [to],
      reply_to: `${knock.creator_name} <${knock.creator_email}>`,
      subject: `${knock.creator_name} knocked: ${knock.stuck}`.slice(0, 140),
      html, text,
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
