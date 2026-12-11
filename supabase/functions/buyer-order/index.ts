import { adminClient, handleOptions, hashToken, jsonResponse } from "../_shared/http.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const { action, token } = await request.json();
    if (typeof token !== "string" || token.length > 100) {
      return jsonResponse({ error: "This buyer link is invalid or expired." }, 400);
    }
    const client = adminClient();
    const tokenHash = await hashToken(token);
    const { data: order, error } = await client
      .from("orders")
      .select("id,order_ref,status,tracking_number,tracking_url,tracking_status,awb_pdf_url,delivered_at,completed_at,item_price,commission_fee,shipping_fee,total_paid,created_at,dispute_flag,listing:listings(title,brand,shipping_payer)")
      .eq("buyer_token_hash", tokenHash)
      .maybeSingle();
    if (error) throw error;
    if (!order) return jsonResponse({ error: "This buyer link is invalid or expired." }, 404);

    if (action === "confirm-received") {
      if (order.status === "completed") return jsonResponse({ order });
      if (order.status !== "delivered" || order.dispute_flag) {
        return jsonResponse({ error: "The item cannot be confirmed while delivery is pending or a dispute is open." }, 409);
      }
      const { data: updated, error: updateError } = await client
        .from("orders")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", order.id)
        .eq("status", "delivered")
        .eq("dispute_flag", false)
        .select("id,order_ref,status,tracking_number,tracking_url,tracking_status,awb_pdf_url,delivered_at,completed_at,item_price,commission_fee,shipping_fee,total_paid,created_at")
        .single();
      if (updateError) throw updateError;
      return jsonResponse({ order: updated });
    }

    if (action !== "status") return jsonResponse({ error: "Unsupported buyer action." }, 400);
    const { dispute_flag: _privateDisputeFlag, ...safeOrder } = order;
    return jsonResponse({ order: safeOrder });
  } catch (error) {
    console.error("Buyer order request failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not load this buyer order." }, 500);
  }
});
