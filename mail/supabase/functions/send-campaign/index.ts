// Supabase Edge Function: sends a campaign to its audience through Resend (https://resend.com).
//
// Body: { campaign_id, base, test_to? }
//   base     public address of the mail/ folder (for unsubscribe links), e.g. https://site/mail/
//   test_to  send one test copy to this address instead of the audience
//
// Secrets (supabase secrets set ...):
//   RESEND_API_KEY   API key from Resend, with the municipality's sending domain verified there
//   MAIL_FROM        e.g.  "עיריית טירת כרמל <news@mail.tirat-carmel.muni.il>"
//   MAIL_REPLY_TO    optional reply-to address
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Sub = { id: string; email: string; name: string | null; neighbourhood: string | null; topics: string[]; status: string; unsub_token: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// Same rules as personalize() in mail/js/template.js
function personalize(html: string, sub: Partial<Sub>, base: string) {
  const name = (sub.name || "").trim().split(/\s+/)[0];
  const greet = name ? `שלום ${esc(name)},` : "שלום לתושבות ולתושבי העיר,";
  return html
    .split("{{פתיח}}").join(greet)
    .split("{{שם}}").join(esc(name || "תושבת/תושב"))
    .split("{{הסרה}}").join(`${base}unsubscribe.html?t=${encodeURIComponent(sub.unsub_token || "")}`)
    .split("{{עדכון}}").join(`${base}join.html`);
}

// Same rule as matches() in mail/js/store.js
function matches(sub: Sub, audience: { topics?: string[]; neighbourhoods?: string[] }) {
  if (sub.status !== "active") return false;
  const t = audience.topics || [], n = audience.neighbourhoods || [];
  if (t.length && !(sub.topics || []).some((x) => t.includes(x))) return false;
  if (n.length && !n.includes(sub.neighbourhood || "")) return false;
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("MAIL_FROM");
    const replyTo = Deno.env.get("MAIL_REPLY_TO") || undefined;
    if (!key || !from) return json({ error: "השרת עדיין לא הוגדר לשליחה (חסרים RESEND_API_KEY או MAIL_FROM)." }, 500);

    // 1. the caller must be signed-in staff
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") || "" } },
    });
    const { data: isStaff } = await userClient.rpc("is_mail_staff");
    if (!isStaff) return json({ error: "אין הרשאה לשלוח דיוור." }, 403);

    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { campaign_id, base, test_to } = await req.json();
    if (!/^https?:\/\//.test(base || "")) return json({ error: "חסרה כתובת האתר (base)." }, 400);

    const { data: c, error: ce } = await admin.from("mail_campaigns").select("*").eq("id", campaign_id).single();
    if (ce || !c) return json({ error: "הדיוור לא נמצא." }, 404);
    if (!c.html || !c.subject) return json({ error: "לדיוור חסרים נושא או תוכן. שמרו אותו שוב." }, 400);

    const message = (sub: Partial<Sub>, subject: string) => ({
      from, to: [sub.email!], subject, reply_to: replyTo,
      html: personalize(c.html, sub, base),
      text: (c.text || "") + `\n\nלהסרה מרשימת הדיוור: ${base}unsubscribe.html?t=${sub.unsub_token || ""}`,
      headers: sub.unsub_token ? {
        "List-Unsubscribe": `<${base}unsubscribe.html?t=${sub.unsub_token}>`,
      } : undefined,
    });

    const sendBatch = async (msgs: unknown[]) => {
      const r = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(msgs),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body?.message || `Resend ${r.status}`);
      return (body?.data || []) as { id: string }[];
    };

    // 2a. test copy
    if (test_to) {
      const ids = await sendBatch([message({ email: String(test_to).trim().toLowerCase(), name: "", unsub_token: "" }, `[בדיקה] ${c.subject}`)]);
      await admin.from("mail_sends").insert({ campaign_id, email: test_to, status: "test", provider_id: ids[0]?.id });
      return json({ ok: true, test: true });
    }

    // 2b. real send — only once per campaign
    if (c.status === "sent" || c.status === "sending") return json({ error: "הדיוור הזה כבר נשלח." }, 409);
    const { data: locked } = await admin.from("mail_campaigns").update({ status: "sending" })
      .eq("id", campaign_id).eq("status", c.status).select("id");
    if (!locked?.length) return json({ error: "הדיוור נמצא כבר בשליחה." }, 409);

    let subs: Sub[] = [];
    for (let from_ = 0; ; from_ += 1000) {
      const { data, error } = await admin.from("mail_subscribers")
        .select("id,email,name,neighbourhood,topics,status,unsub_token").eq("status", "active").range(from_, from_ + 999);
      if (error) throw error;
      subs = subs.concat(data as Sub[]);
      if (!data || data.length < 1000) break;
    }
    const list = subs.filter((s) => matches(s, c.audience || {}));

    let sent = 0, failed = 0;
    for (let i = 0; i < list.length; i += 100) {
      const chunk = list.slice(i, i + 100);
      try {
        const ids = await sendBatch(chunk.map((s) => message(s, c.subject)));
        await admin.from("mail_sends").insert(chunk.map((s, k) => ({
          campaign_id, subscriber_id: s.id, email: s.email, status: "sent", provider_id: ids[k]?.id,
        })));
        sent += chunk.length;
      } catch (e) {
        await admin.from("mail_sends").insert(chunk.map((s) => ({
          campaign_id, subscriber_id: s.id, email: s.email, status: "failed", error: String((e as Error).message).slice(0, 300),
        })));
        failed += chunk.length;
      }
      await new Promise((r) => setTimeout(r, 600)); // stay under the provider's rate limit
    }

    await admin.from("mail_campaigns").update({
      status: sent ? "sent" : "failed", recipients: list.length, sent_count: sent, failed_count: failed,
      sent_at: new Date().toISOString(),
    }).eq("id", campaign_id);

    return json({ ok: true, recipients: list.length, sent, failed });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
