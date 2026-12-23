import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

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

async function removeUserStoragePrefix(
  admin: SupabaseClient,
  bucket: string,
  userId: string,
): Promise<void> {
  const limit = 100;
  let offset = 0;

  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(userId, { limit, offset });
    if (error) {
      throw error;
    }
    const files = (data ?? []).filter((entry) => entry.id != null);
    if (files.length > 0) {
      const paths = files.map((entry) => `${userId}/${entry.name}`);
      const { error: removeError } = await admin.storage.from(bucket).remove(paths);
      if (removeError) {
        throw removeError;
      }
    }
    if (!data || data.length < limit) {
      break;
    }
    offset += limit;
  }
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

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    for (const bucket of ["avatars", "task-images"] as const) {
      try {
        await removeUserStoragePrefix(admin, bucket, userId);
      } catch (storageError) {
        console.warn(`delete_account: storage cleanup failed for ${bucket}`, storageError);
      }
    }

    const dbSteps: Array<{ table: string; error: unknown }> = [];

    const runDelete = async (
      label: string,
      action: () => Promise<{ error: unknown | null }>,
    ) => {
      const { error } = await action();
      if (error) {
        dbSteps.push({ table: label, error });
      }
    };

    await runDelete("list_collaborators(user_id)", () =>
      admin.from("list_collaborators").delete().eq("user_id", userId));
    await runDelete("list_collaborators(invited_by)", () =>
      admin.from("list_collaborators").delete().eq("invited_by", userId));
    await runDelete("habits", () => admin.from("habits").delete().eq("user_id", userId));
    await runDelete("ui_state", () => admin.from("ui_state").delete().eq("user_id", userId));
    await runDelete("tasks", () => admin.from("tasks").delete().eq("user_id", userId));
    await runDelete("lists", () =>
      admin.from("lists").delete().or(`user_id.eq.${userId},owner_id.eq.${userId}`));

    if (dbSteps.length > 0) {
      console.error("delete_account: database cleanup errors", dbSteps);
      return jsonResponse({ error: "db_error" }, 500, req);
    }

    const { error: deleteUserError } = await admin.auth.admin.deleteUser(userId);
    if (deleteUserError) {
      console.error("delete_account: auth.admin.deleteUser failed", deleteUserError);
      return jsonResponse({ error: "auth_delete_failed" }, 500, req);
    }

    return jsonResponse({ ok: true }, 200, req);
  } catch (_err) {
    return jsonResponse({ error: "unexpected" }, 500, req);
  }
});
