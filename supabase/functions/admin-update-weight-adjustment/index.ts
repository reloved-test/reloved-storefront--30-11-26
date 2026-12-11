import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient, handleOptions, jsonResponse } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!token || !url || !anonKey) return jsonResponse({ error: "Admin authentication is required." }, 401);
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: authError } = await userClient.auth.getUser(token);
    if (authError || userData.user?.email?.toLowerCase() !== "justcuties.jc@gmail.com") {
      return jsonResponse({ error: "Admin access is required." }, 403);
    }

    const { orderId, adjustment } = await request.json();
    const amount = Number(adjustment);
    if (typeof orderId !== "string" || !Number.isFinite(amount) || amount < 0 || amount > 10000) {
      return jsonResponse({ error: "Enter a valid non-negative courier adjustment." }, 400);
    }
    const client = adminClient();
    const { data: updated, error } = await client
      .from("orders")
      .update({ courier_weight_adjustment: Math.round(amount * 100) / 100 })
      .eq("id", orderId)
      .in("status", ["shipped", "delivered", "completed"])
      .select("id,courier_weight_adjustment,status")
      .maybeSingle();
    if (error) throw error;
    if (!updated) return jsonResponse({ error: "Only unpaid shipped, delivered, or completed orders can be adjusted." }, 409);
    return jsonResponse({ order: updated });
  } catch (error) {
    console.error("Courier weight adjustment update failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not record this courier adjustment." }, 500);
  }
});
