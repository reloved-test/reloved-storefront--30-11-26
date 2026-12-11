import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminClient, handleOptions, jsonResponse } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const authorization = request.headers.get("Authorization");
    const token = authorization?.replace(/^Bearer\s+/i, "");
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

    const { orderId, transferReference } = await request.json();
    if (typeof orderId !== "string" || typeof transferReference !== "string" || !transferReference.trim()) {
      return jsonResponse({ error: "Order and bank transfer reference are required." }, 400);
    }
    const client = adminClient();
    const { data: order, error: orderError } = await client
      .from("orders")
      .select("id,status,item_price,commission_fee,shipping_payer,actual_postage,courier_weight_adjustment,dispute_flag")
      .eq("id", orderId)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) return jsonResponse({ error: "Order not found." }, 404);
    if (order.status !== "completed" || order.dispute_flag) {
      return jsonResponse({ error: "Only undisputed completed orders can be paid out." }, 409);
    }
    if (order.shipping_payer === "seller" && order.actual_postage === null) {
      return jsonResponse({ error: "Actual EasyParcel postage must be recorded before payout." }, 409);
    }

    const postageDeduction = order.shipping_payer === "seller" ? Number(order.actual_postage) : 0;
    const finalPayout = Math.max(
      0,
      Math.round((Number(order.item_price) - Number(order.commission_fee) - postageDeduction - Number(order.courier_weight_adjustment)) * 100) / 100,
    );
    const { data: updated, error: updateError } = await client
      .from("orders")
      .update({
        status: "payout_released",
        final_payout: finalPayout,
        payout_transfer_reference: transferReference.trim(),
        payout_released_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .eq("status", "completed")
      .eq("dispute_flag", false)
      .select("id,order_ref,status,final_payout,payout_transfer_reference,payout_released_at")
      .maybeSingle();
    if (updateError) throw updateError;
    if (!updated) return jsonResponse({ error: "The payout state changed; refresh and try again." }, 409);
    return jsonResponse({ order: updated });
  } catch (error) {
    console.error("Payout release failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not record this payout." }, 500);
  }
});
