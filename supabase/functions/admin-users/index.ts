// Edge Function: gestió d'usuaris (només administradors).
// Accions: create | update_password | delete
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Qui fa la crida?
  const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: isAdmin, error: e1 } = await caller.rpc("is_admin");
  if (e1 || !isAdmin) return json({ error: "Només els administradors poden gestionar usuaris" }, 403);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const body = await req.json();

  try {
    if (body.action === "create") {
      const { email, password, full_name, role, permissions, school_ids, monitor_id } = body;
      if (!email || !password || password.length < 8) return json({ error: "Cal correu i una contrasenya d'almenys 8 caràcters" }, 400);
      const { data, error } = await admin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name, role },
      });
      if (error) return json({ error: error.message }, 400);
      const patch: Record<string, unknown> = { full_name, role: role ?? "coordinador", permissions: permissions ?? {}, school_ids: school_ids ?? null };
      if (monitor_id) patch.monitor_id = monitor_id;
      const { error: e2 } = await admin.from("profiles").update(patch).eq("id", data.user.id);
      if (e2) return json({ error: e2.message }, 400);
      return json({ id: data.user.id });
    }
    if (body.action === "update_password") {
      if (!body.password || body.password.length < 8) return json({ error: "La contrasenya ha de tenir almenys 8 caràcters" }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.user_id, { password: body.password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    if (body.action === "delete") {
      const { error } = await admin.auth.admin.deleteUser(body.user_id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }
    return json({ error: "Acció desconeguda" }, 400);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
