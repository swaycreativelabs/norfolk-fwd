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
    const html = `<div style="font:15px/1.55 Arial,sans-serif;color:#222;max-width:560px">
    <p>Hi ${esc(first)},</p>
    <p>${esc(k.creator_name)} knocked ${NUDGE_DAYS} days ago about <b>${esc(k.stuck)}</b> and is still waiting. No pressure either way; a quick answer just keeps them from wondering.</p>
    <p><a href="${base}&a=reply">I've got this</a> &nbsp;·&nbsp; <a href="${base}&a=pass">Pass</a></p>
    <p style="color:#666;font-size:13px">This is the only reminder for this knock. Turn reminders off any time at norfolkfwd.com/join.</p>
    <p style="color:#666;font-size:13px">Norfolk FWD</p>
    </div>`;
    const text = `Hi ${first},\n\n${k.creator_name} knocked ${NUDGE_DAYS} days ago about "${k.stuck}" and is still waiting. No pressure either way.\n\nI've got this: ${base}&a=reply\nPass: ${base}&a=pass\n\nThis is the only reminder for this knock.\n\nNorfolk FWD`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("KNOCK_FROM") ?? "Norfolk FWD <knock@norfolkfwd.com>",
        to: [to], reply_to: `${k.creator_name} <${k.creator_email}>`,
        subject: `Still waiting: ${k.creator_name}'s knock`.slice(0, 140), html, text,
      }),
    });
    if (r.ok) sent++;
  }
  return new Response(JSON.stringify({ due: due?.length ?? 0, sent }), { headers: { "Content-Type": "application/json" } });
});
