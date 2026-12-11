import { adminClient, handleOptions, hashToken, jsonResponse } from "../_shared/http.ts";
import { declaredWeight, easyParcelRequest, easyParcelStateCode } from "../_shared/easyparcel.ts";

function splitAddress(address: string) {
  const characters = [...address.trim()];
  const chunks = Array.from({ length: Math.ceil(characters.length / 35) }, (_, index) =>
    characters.slice(index * 35, (index + 1) * 35).join("")
  );
  if (chunks.length > 4) throw new Error("Address is too long for the EasyParcel label.");
  return [chunks[0] || "", chunks[1] || "", chunks[2] || "", chunks[3] || ""];
}

function parcelResult(response: Record<string, unknown>) {
  const result = Array.isArray(response.result) ? response.result[0] as Record<string, unknown> : null;
  if (!result || result.status !== "Success") {
    throw new Error(String(result?.remarks || "EasyParcel could not book this shipment."));
  }
  return result;
}

async function bookWaybill(client: ReturnType<typeof adminClient>, listing: Record<string, any>, order: Record<string, any>) {
  if (!order.courier_service_id) throw new Error("The selected EasyParcel courier service is missing.");
  let easyParcelOrderNumber = order.easyparcel_order_id;
  if (!easyParcelOrderNumber) {
    const [pick1, pick2, pick3, pick4] = splitAddress(listing.pickup_address);
    const [send1, send2, send3, send4] = splitAddress(order.address_line_1 + (order.address_line_2 ? `, ${order.address_line_2}` : ""));
    if (listing.pickup_city.length > 35 || order.delivery_city.length > 35) {
      throw new Error("The city name is too long for the EasyParcel label.");
    }
    const submitted = await easyParcelRequest("EPSubmitOrderBulkV3", [{
      weight: String(declaredWeight(listing.weight_tier)),
      width: "0",
      length: "0",
      height: "0",
      content: `${listing.brand} ${listing.title}`.slice(0, 35),
      value: String(order.item_price),
      service_id: order.courier_service_id,
      pick_point: "",
      pick_name: listing.seller_name.slice(0, 35),
      pick_contact: listing.seller_phone.slice(0, 16),
      pick_mobile: listing.seller_phone.slice(0, 16),
      pick_addr1: pick1,
      pick_addr2: pick2,
      pick_addr3: pick3,
      pick_addr4: pick4,
      pick_city: listing.pickup_city,
      pick_state: easyParcelStateCode(listing.seller_state),
      pick_code: listing.seller_postcode,
      pick_country: "MY",
      send_name: order.buyer_name.slice(0, 35),
      send_contact: order.buyer_phone.slice(0, 16),
      send_mobile: order.buyer_phone.slice(0, 16),
      send_addr1: send1,
      send_addr2: send2,
      send_addr3: send3,
      send_addr4: send4,
      send_city: order.delivery_city,
      send_state: easyParcelStateCode(order.delivery_state),
      send_code: order.delivery_postcode,
      send_country: "MY",
      collect_date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(new Date()),
      sms: "0",
      send_email: order.buyer_email,
      REQ_ID: order.order_ref,
      reference: order.order_ref.slice(0, 25),
    }], { idempotency_key: order.id });
    const submittedOrder = parcelResult(submitted);
    if (typeof submittedOrder.order_number !== "string" || !submittedOrder.order_number) {
      throw new Error("EasyParcel did not return an order number.");
    }
    easyParcelOrderNumber = submittedOrder.order_number;
    const { error: saveOrderError } = await client
      .from("orders")
      .update({
        easyparcel_order_id: easyParcelOrderNumber,
        actual_postage: Number(submittedOrder.price) || null,
        courier_name: String(submittedOrder.courier || order.courier_name || ""),
      })
      .eq("id", order.id)
      .eq("status", "paid_held");
    if (saveOrderError) throw saveOrderError;
  }

  const paid = await easyParcelRequest("EPPayOrderBulk", [{ order_no: easyParcelOrderNumber }]);
  const paidOrder = Array.isArray(paid.result) ? paid.result[0] as Record<string, any> : null;
  if (!paidOrder || !String(paidOrder.messagenow || "").toLowerCase().includes("fully paid")) {
    throw new Error(String(paidOrder?.messagenow || "EasyParcel wallet payment was not confirmed."));
  }
  const parcel = Array.isArray(paidOrder.parcel) ? paidOrder.parcel[0] as Record<string, unknown> : null;
  const trackingNumber = typeof parcel?.awb === "string" ? parcel.awb : "";
  const awbPdfUrl = typeof parcel?.awb_id_link === "string" ? parcel.awb_id_link : "";
  if (!trackingNumber || !awbPdfUrl) throw new Error("EasyParcel payment succeeded but no AWB was returned.");
  const awbUrl = new URL(awbPdfUrl);
  if (awbUrl.hostname !== "demo.connect.easyparcel.my") {
    throw new Error("EasyParcel returned an unexpected AWB link.");
  }

  const { data: updated, error: updateError } = await client
    .from("orders")
    .update({
      status: "shipped",
      tracking_number: trackingNumber,
      tracking_url: typeof parcel?.tracking_url === "string" ? parcel.tracking_url : null,
      tracking_status: "Shipment booked",
      awb_pdf_url: awbPdfUrl,
      shipped_at: new Date().toISOString(),
    })
    .eq("id", order.id)
    .eq("status", "paid_held")
    .select("order_ref,status,tracking_number,tracking_url,tracking_status,awb_pdf_url,shipped_at")
    .maybeSingle();
  if (updateError) throw updateError;
  if (!updated) throw new Error("The order changed while EasyParcel was booking the shipment.");
  return updated;
}

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const { action, token } = await request.json();
    if (typeof token !== "string" || token.length > 100) {
      return jsonResponse({ error: "This seller link is invalid or expired." }, 400);
    }

    const client = adminClient();
    const { data: listing, error } = await client
      .from("listings")
      .select("id,title,brand,price,status,created_at,reviewed_at,shipping_payer,seller_name,seller_phone,seller_state,pickup_address,pickup_city,seller_postcode,weight_tier")
      .eq("seller_token_hash", await hashToken(token))
      .maybeSingle();
    if (error) throw error;
    if (!listing) return jsonResponse({ error: "This seller link is invalid or expired." }, 404);

    const { data: order, error: orderError } = await client
      .from("orders")
      .select("id,order_ref,status,tracking_number,tracking_url,tracking_status,awb_pdf_url,delivered_at,completed_at,item_price,commission_fee,shipping_payer,shipping_fee,actual_postage,courier_weight_adjustment,final_payout,created_at,easyparcel_order_id,courier_service_id,courier_name,buyer_name,buyer_email,buyer_phone,address_line_1,address_line_2,delivery_city,delivery_postcode,delivery_state")
      .eq("listing_id", listing.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (orderError) throw orderError;

    if (action === "generate-waybill") {
      if (!order || !["paid_held", "shipped"].includes(order.status)) {
        return jsonResponse({ error: "A paid order ready to ship was not found." }, 409);
      }
      if (order.status === "shipped") {
        return jsonResponse({ tracking_number: order.tracking_number, awb_pdf_url: order.awb_pdf_url });
      }
      if (Date.now() - new Date(order.created_at).getTime() > 48 * 60 * 60 * 1000) {
        return jsonResponse({ error: "The 48-hour shipping window has passed. Please contact support." }, 409);
      }
      try {
        const updatedOrder = await bookWaybill(client, listing, order);
        return jsonResponse({ order: updatedOrder });
      } catch (bookingError) {
        console.error("EasyParcel waybill booking failed:", bookingError instanceof Error ? bookingError.message : "Unknown error");
        const message = bookingError instanceof Error ? bookingError.message : "Could not book the shipment.";
        return jsonResponse({ error: message }, message.includes("not configured") ? 503 : 502);
      }
    }

    if (action !== "status") return jsonResponse({ error: "Unsupported seller action." }, 400);
    const safeListing = {
      id: listing.id,
      title: listing.title,
      brand: listing.brand,
      price: listing.price,
      status: listing.status,
      created_at: listing.created_at,
      reviewed_at: listing.reviewed_at,
      shipping_payer: listing.shipping_payer,
    };
    const safeOrder = order && {
      order_ref: order.order_ref,
      status: order.status,
      tracking_number: order.tracking_number,
      tracking_url: order.tracking_url,
      tracking_status: order.tracking_status,
      awb_pdf_url: order.awb_pdf_url,
      delivered_at: order.delivered_at,
      completed_at: order.completed_at,
      item_price: order.item_price,
      commission_fee: order.commission_fee,
      shipping_payer: order.shipping_payer,
      shipping_fee: order.shipping_fee,
      actual_postage: order.actual_postage,
      courier_weight_adjustment: order.courier_weight_adjustment,
      final_payout: order.final_payout,
      created_at: order.created_at,
    };
    return jsonResponse({ listing: safeListing, order: safeOrder });
  } catch (error) {
    console.error("Seller order request failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not load this seller order." }, 500);
  }
});
