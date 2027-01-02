// knock-nudge: once a day, reminds key-holders about knocks that have waited 5 days,
// if they left "Nudge me if a knock waits 5 days" on. Each knock gets at most one nudge.
// Called by a daily schedule in the database (see schema.sql, section 12). Deploy with "Verify JWT" OFF.
// Safe to call any time: it only emails knocks that are due and haven't been nudged yet.
import { createClient } from "npm:@supabase/supabase-js@2";

function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) { try { const k = JSON.parse(keys); if (k.default) return k.default; } catch { /* fall through */ } }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}
const NUDGE_DAYS = 5;
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

Deno.serve(async () => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });
  const cutoff = new Date(Date.now() - NUDGE_DAYS * 864e5).toISOString();
  const { data: due, error } = await db.from("knocks")
    .select("id, action_token, keyholder_id, creator_name, creator_email, stuck, created_at, keyholders!inner(full_name, nudge)")
    .eq("status", "sent").is("nudged_at", null).lte("created_at", cutoff).eq("keyholders.nudge", true).limit(100);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  let sent = 0;
  for (const k of due ?? []) {
    const { data: u } = await db.auth.admin.getUserById(k.keyholder_id);
    const to = u?.user?.email;
    // Mark first, so a failure can't cause repeat reminders.
    await db.from("knocks").update({ nudged_at: new Date().toISOString() }).eq("id", k.id);
    if (!to) continue;
    const first = String((k as any).keyholders?.full_name ?? "").trim().split(/\s+/)[0] || "there";
    const base = `${Deno.env.get("SUPABASE_URL")}/functions/v1/knock-action?k=${k.id}&t=${k.action_token}`;
    const btn = (href: string, label: string, primary = false) =>
      `<a href="${href}" style="display:inline-block;margin:0 8px 8px 0;padding:11px 16px;border-radius:3px;font:700 14px Arial;text-decoration:none;${primary ? "background:#d9806c;color:#1d1a17" : "border:2px solid #1d1a17;color:#1d1a17"}">${label}</a>`;
    const html = `<div style="background:#f3ecd8;padding:28px"><div style="max-width:600px;margin:0 auto;background:#faf5e6;border:1.5px solid #ddd2b8;padding:26px">
    <p style="font:900 22px Arial;margin:0 0 14px">A knock is still waiting.</p>
    <p style="font:16px/1.5 Arial;margin:0 0 16px">Hi ${esc(first)}, ${esc(k.creator_name)} knocked ${NUDGE_DAYS} days ago about <b>${esc(k.stuck)}</b>. No pressure either way; a quick answer just keeps them from wondering.</p>
    ${btn(base + "&a=reply", "I've got this", true)}${btn(base + "&a=pass", "Pass")}
    <p style="font:13px/1.5 Arial;color:#5b524a;margin:10px 0 0">This is the only reminder you'll get for this knock. Turn these off any time at norfolkfwd.com/join.</p>
    </div></div>`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>",
        to: [to], reply_to: `${k.creator_name} <${k.creator_email}>`,
        subject: `Still waiting: ${k.creator_name}'s knock`.slice(0, 140), html,
      }),
    });
    if (r.ok) sent++;
  }
  return new Response(JSON.stringify({ due: due?.length ?? 0, sent }), { headers: { "Content-Type": "application/json" } });
});
