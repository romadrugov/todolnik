import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { JWT } from "npm:google-auth-library@9.14.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Body = {
  purchase_token?: string;
  product_id?: string;
};

const PACKAGE_NAME = Deno.env.get("PLAY_PACKAGE_NAME") ?? "com.todolnik.app";
const ALLOWED_PRODUCT_ID =
  Deno.env.get("PLAY_PREMIUM_PRODUCT_ID") ?? "todolnik-premium-lifetime";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "method_not_allowed" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = (await req.json()) as Body;
    const purchaseToken = body.purchase_token?.trim();
    const productId = body.product_id?.trim();

    if (!purchaseToken || !productId) {
      return new Response(JSON.stringify({ error: "missing_fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (productId !== ALLOWED_PRODUCT_ID) {
      return new Response(JSON.stringify({ error: "invalid_product" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const saJson = Deno.env.get("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON");

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !saJson) {
      return new Response(JSON.stringify({ error: "server_misconfigured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "missing_auth" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: "unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userData.user.id;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: existing, error: existingErr } = await admin
      .from("play_purchase_entitlements")
      .select("user_id")
      .eq("purchase_token", purchaseToken)
      .maybeSingle();

    if (existingErr) {
      console.error("entitlement lookup", existingErr);
      return new Response(JSON.stringify({ error: "db_error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (existing) {
      if (existing.user_id !== userId) {
        return new Response(JSON.stringify({ error: "token_owned_by_other_user" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: grantData, error: grantErr } = await admin.rpc(
        "grant_premium_play_lifetime",
        { p_user_id: userId },
      );
      if (grantErr) {
        console.error("grant repeat", grantErr);
        return new Response(JSON.stringify({ error: "grant_failed" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true, already_bound: true, grant: grantData }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let sa: { client_email: string; private_key: string };
    try {
      sa = JSON.parse(saJson);
    } catch {
      return new Response(JSON.stringify({ error: "invalid_service_account_json" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const jwt = new JWT({
      email: sa.client_email,
      key: sa.private_key,
      scopes: ["https://www.googleapis.com/auth/androidpublisher"],
    });
    const access = await jwt.getAccessToken();
    const accessToken = typeof access === "string" ? access : access?.token;
    if (!accessToken) {
      console.error("no access token from google");
      return new Response(JSON.stringify({ error: "google_auth_failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const url =
      `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encodeURIComponent(PACKAGE_NAME)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;

    const gRes = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!gRes.ok) {
      const t = await gRes.text();
      console.error("play api", gRes.status, t);
      return new Response(JSON.stringify({ error: "play_verify_failed", status: gRes.status }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const purchase = (await gRes.json()) as { purchaseState?: number };
    // 0 = purchased, 1 = canceled, 2 = pending
    if (purchase.purchaseState !== 0) {
      return new Response(JSON.stringify({ error: "purchase_not_active", state: purchase.purchaseState }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { error: insErr } = await admin.from("play_purchase_entitlements").insert({
      purchase_token: purchaseToken,
      user_id: userId,
      product_id: productId,
    });

    if (insErr) {
      if (insErr.code === "23505") {
        const { data: row2 } = await admin
          .from("play_purchase_entitlements")
          .select("user_id")
          .eq("purchase_token", purchaseToken)
          .maybeSingle();
        if (row2 && row2.user_id !== userId) {
          return new Response(JSON.stringify({ error: "token_owned_by_other_user" }), {
            status: 403,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      } else {
        console.error("insert entitlement", insErr);
        return new Response(JSON.stringify({ error: "db_error" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const { data: grantData, error: grantErr } = await admin.rpc(
      "grant_premium_play_lifetime",
      { p_user_id: userId },
    );
    if (grantErr) {
      console.error("grant", grantErr);
      return new Response(JSON.stringify({ error: "grant_failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true, grant: grantData }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: "internal_error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
