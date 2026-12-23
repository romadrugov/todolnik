import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

type InviteRequest = {
  list_id: string;
  email: string;
  role: "view" | "admin" | "edit";
};

const DEFAULT_ALLOWED_ORIGINS = [
  "https://todolnik.com",
  "https://www.todolnik.com",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function parseAllowedOrigins(): string[] {
  const fromEnv = Deno.env.get("ALLOWED_ORIGINS");
  if (!fromEnv) return DEFAULT_ALLOWED_ORIGINS;
  return fromEnv.split(",").map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  const allowed = parseAllowedOrigins();
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (origin && allowed.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  req: Request,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

/** Uniform 200 — does not reveal whether the email is registered. */
function inviteAck(req: Request): Response {
  return jsonResponse({ ok: true }, 200, req);
}

serve(async (req) => {
  const headers = corsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers });
  }

  try {
    if (req.method !== "POST") {
      return jsonResponse({ error: "method_not_allowed" }, 405, req);
    }

    const { list_id, email, role } = (await req.json()) as InviteRequest;

    if (!list_id || !email || !role) {
      return jsonResponse({ error: "missing_fields" }, 400, req);
    }

    if (!(["view", "admin", "edit"] as const).includes(role)) {
      return jsonResponse({ error: "invalid_role" }, 400, req);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: "missing_env" }, 500, req);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "missing_auth" }, 401, req);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      return jsonResponse({ error: "unauthorized" }, 401, req);
    }

    const userId = userData.user.id;
    const emailNormalized = email.trim().toLowerCase();

    const { data: listData, error: listError } = await supabase
      .from("lists")
      .select("id, owner_id, user_id")
      .eq("id", list_id)
      .maybeSingle();

    if (listError || !listData) {
      return jsonResponse({ error: "list_not_found" }, 404, req);
    }

    if (listData.owner_id !== userId && listData.user_id !== userId) {
      return jsonResponse({ error: "not_owner" }, 403, req);
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: profile, error: profileError } = await admin
      .from("user_profiles")
      .select("id")
      .eq("email", emailNormalized)
      .maybeSingle();

    if (profileError || !profile || profile.id === userId) {
      return inviteAck(req);
    }

    const { data: existing, error: existingError } = await supabase
      .from("list_collaborators")
      .select("id, status")
      .eq("list_id", list_id)
      .eq("user_id", profile.id)
      .maybeSingle();

    if (existingError) {
      return jsonResponse({ error: "db_error" }, 500, req);
    }

    if (existing) {
      if (existing.status === "pending" || existing.status === "accepted") {
        return inviteAck(req);
      }

      const { error: updateError } = await supabase
        .from("list_collaborators")
        .update({ status: "pending", role, invited_by: userId })
        .eq("id", existing.id);

      if (updateError) {
        return jsonResponse({ error: "db_error" }, 500, req);
      }

      return inviteAck(req);
    }

    const { error: insertError } = await supabase
      .from("list_collaborators")
      .insert({
        list_id,
        user_id: profile.id,
        role,
        invited_by: userId,
        status: "pending",
      });

    if (insertError) {
      return jsonResponse({ error: "db_error" }, 500, req);
    }

    return inviteAck(req);
  } catch (_err) {
    return jsonResponse({ error: "unexpected" }, 500, req);
  }
});
