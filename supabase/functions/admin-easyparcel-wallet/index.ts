import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient, handleOptions, jsonResponse } from "../_shared/http.ts";
import { easyParcelRequest } from "../_shared/easyparcel.ts";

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
    const { data, error } = await userClient.auth.getUser(token);
    if (error || data.user?.email?.toLowerCase() !== "justcuties.jc@gmail.com") {
      return jsonResponse({ error: "Admin access is required." }, 403);
    }
    const response = await easyParcelRequest("EPCheckCreditBalance", []);
    const balance = Number(response.result);
    if (!Number.isFinite(balance)) throw new Error("EasyParcel returned an invalid wallet balance.");
    return jsonResponse({ balance });
  } catch (error) {
    console.error("EasyParcel wallet lookup failed:", error instanceof Error ? error.message : "Unknown error");
    const message = error instanceof Error ? error.message : "Could not retrieve EasyParcel wallet balance.";
    return jsonResponse({ error: message }, message.includes("not configured") ? 503 : 502);
  }
});
