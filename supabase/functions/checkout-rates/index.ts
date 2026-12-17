import { adminClient, handleOptions, isUuid, jsonResponse } from "../_shared/http.ts";
import { declaredWeight, easyParcelRequest, easyParcelStateCode, isEastMalaysia } from "../_shared/easyparcel.ts";

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const { listingId, deliveryPostcode, deliveryState } = await request.json();
    if (
      !isUuid(listingId) ||
      typeof deliveryPostcode !== "string" || !/^\d{5}$/.test(deliveryPostcode) ||
      typeof deliveryState !== "string"
    ) {
      return jsonResponse({ error: "A listing and valid Malaysian delivery postcode/state are required." }, 400);
    }

    const { data: listing, error } = await adminClient()
      .from("listings")
      .select("id,status,price,seller_state,seller_postcode,weight_tier,preferred_courier,shipping_payer,east_malaysia_surcharge")
      .eq("id", listingId)
      .eq("status", "listed")
      .maybeSingle();
    if (error) throw error;
    if (!listing) return jsonResponse({ error: "This item is no longer available." }, 404);

    const response = await easyParcelRequest("EPRateCheckingBulk", [{
      pick_code: listing.seller_postcode,
      pick_state: easyParcelStateCode(listing.seller_state),
      pick_country: "MY",
      send_code: deliveryPostcode,
      send_state: easyParcelStateCode(deliveryState),
      send_country: "MY",
      weight: String(declaredWeight(listing.weight_tier)),
      width: "0",
      length: "0",
      height: "0",
      parcel_value: String(listing.price),
    }]);
    const result = Array.isArray(response.result) ? response.result[0] : null;
    if (result?.status !== "Success" || !Array.isArray(result.rates)) {
      return jsonResponse({ error: result?.remarks || "No EasyParcel rates are available for this route." }, 422);
    }
    const options = result.rates
      .filter((rate: Record<string, unknown>) => {
        if (!Array.isArray(rate.dropoff_point) || rate.dropoff_point.length === 0) return false;
        if (listing.preferred_courier === "auto") return true;
        const courier = String(rate.courier_name || "").toLowerCase();
        const preferred = String(listing.preferred_courier).toLowerCase();
        return courier.includes(preferred.replace(" e-commerce", "").replace(" ecommerce", ""));
      })
      .map((rate: Record<string, unknown>) => ({
        serviceId: String(rate.service_id || ""),
        courierName: String(rate.courier_name || rate.service_name || ""),
        serviceName: String(rate.service_name || ""),
        price: Number(rate.price),
        delivery: String(rate.delivery || ""),
      }))
      .filter((rate: { serviceId: string; price: number }) => rate.serviceId && Number.isFinite(rate.price) && rate.price >= 0)
      .sort((left: { price: number }, right: { price: number }) => left.price - right.price);
    if (options.length === 0) {
      return jsonResponse({ error: "No courier drop-off service is available for the preferred courier on this route." }, 422);
    }
    const selected = options[0];
    const sellerShippingFee = listing.east_malaysia_surcharge && isEastMalaysia(deliveryState) ? 12 : 0;
    return jsonResponse({
      shippingFee: listing.shipping_payer === "seller" ? sellerShippingFee : selected.price,
      courierName: selected.courierName,
      serviceId: selected.serviceId,
      options,
    });
  } catch (error) {
    console.error("EasyParcel rate check failed:", error instanceof Error ? error.message : "Unknown error");
    const message = error instanceof Error ? error.message : "Could not retrieve shipping rates.";
    return jsonResponse({ error: message }, message.includes("not configured") ? 503 : 502);
  }
});
