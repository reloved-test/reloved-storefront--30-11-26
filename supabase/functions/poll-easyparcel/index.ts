import { adminClient, handleOptions, jsonResponse } from "../_shared/http.ts";
import { easyParcelRequest } from "../_shared/easyparcel.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret || request.headers.get("Authorization") !== `Bearer ${cronSecret}`) {
    return jsonResponse({ error: "Not authorized." }, 401);
  }

  try {
    const client = adminClient();
    const { data: orders, error } = await client
      .from("orders")
      .select("id,easyparcel_order_id")
      .eq("status", "shipped")
      .not("easyparcel_order_id", "is", null);
    if (error) throw error;

    if (orders?.length) {
      const response = await easyParcelRequest(
        "EPParcelStatusBulk",
        orders.map((order) => ({ order_no: order.easyparcel_order_id })),
      );
      const results = Array.isArray(response.result) ? response.result : [];
      for (const result of results) {
        const orderNo = result?.order_no;
        const parcel = Array.isArray(result?.parcel) ? result.parcel[0] : null;
        if (result?.status !== "Success" || !parcel || typeof orderNo !== "string") continue;
        const matchingOrder = orders.find((order) => order.easyparcel_order_id === orderNo);
        if (!matchingOrder) continue;
        const trackingStatus = String(parcel.ship_status || "Shipment status unavailable");
        const update: Record<string, unknown> = {
          tracking_status: trackingStatus,
          last_tracking_check_at: new Date().toISOString(),
        };
        if (typeof parcel.awb === "string" && parcel.awb) update.tracking_number = parcel.awb;
        if (["delivered", "successfully delivered"].includes(trackingStatus.toLowerCase())) {
          update.status = "delivered";
          update.delivered_at = new Date().toISOString();
        }
        const { error: updateError } = await client
          .from("orders")
          .update(update)
          .eq("id", matchingOrder.id)
          .eq("status", "shipped");
        if (updateError) throw updateError;
      }
    }

    const { data: autoCompleted, error: completionError } = await client.rpc("complete_expired_deliveries");
    if (completionError) throw completionError;
    return jsonResponse({ checked: orders?.length || 0, autoCompleted: autoCompleted || 0 });
  } catch (error) {
    console.error("EasyParcel tracking poll failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not synchronize EasyParcel tracking." }, 502);
  }
});
