import { adminClient, handleOptions, jsonResponse, hashToken } from "../_shared/http.ts";

const weightTiers = new Set(["small", "medium", "large", "extra_large"]);
const couriers = new Set(["auto", "J&T Express", "Pos Laju", "Ninja Van", "DHL eCommerce"]);

Deno.serve(async (request) => {
  const options = handleOptions(request);
  if (options) return options;
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  try {
    const body = await request.json();
    const { seller, listing, shipping, imagePaths } = body;
    const price = Number(listing?.price);
    if (
      !seller || !listing || !shipping ||
      typeof seller.name !== "string" || !seller.name.trim() ||
      typeof seller.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(seller.email) ||
      typeof seller.phone !== "string" || !seller.phone.trim() ||
      typeof seller.bankName !== "string" || !seller.bankName.trim() ||
      typeof seller.bankAccountHolder !== "string" || !seller.bankAccountHolder.trim() ||
      typeof seller.bankAccountNumber !== "string" || !seller.bankAccountNumber.trim() ||
      !Number.isFinite(price) || price < 100 || price > 1000 ||
      typeof shipping.pickupAddress !== "string" || !shipping.pickupAddress.trim() ||
      typeof shipping.pickupCity !== "string" || !shipping.pickupCity.trim() ||
      typeof shipping.pickupPostcode !== "string" || !/^\d{5}$/.test(shipping.pickupPostcode) ||
      !weightTiers.has(shipping.weightTier) ||
      !couriers.has(shipping.preferredCourier) ||
      !["buyer", "seller"].includes(shipping.payer) ||
      shipping.weightAgreement !== true ||
      !Array.isArray(imagePaths) || imagePaths.length < 1 || imagePaths.length > 10 ||
      imagePaths.some((path) => typeof path !== "string" || !path.startsWith("incoming/"))
    ) {
      return jsonResponse({ error: "Please check the listing, payout, and shipping details." }, 400);
    }

    const sellerToken = crypto.randomUUID();
    const { error } = await adminClient().from("listings").insert({
      seller_name: seller.name.trim(),
      seller_email: seller.email.trim().toLowerCase(),
      seller_phone: seller.phone.trim(),
      bank_name: seller.bankName.trim(),
      bank_account_holder: seller.bankAccountHolder.trim(),
      bank_account_number: seller.bankAccountNumber.trim(),
      seller_token_hash: await hashToken(sellerToken),
      category: listing.category,
      condition: listing.condition,
      seller_state: listing.state,
      pickup_address: shipping.pickupAddress.trim(),
      pickup_city: shipping.pickupCity.trim(),
      seller_postcode: shipping.pickupPostcode,
      brand: listing.brand,
      model: listing.model || "",
      title: listing.title,
      estimated_age: listing.estimatedAge || "",
      price,
      original_retail_price: Number(listing.originalRetailPrice) || 0,
      original_box: listing.originalBox || "No",
      receipt_available: listing.receiptAvailable || "No",
      flaw_disclosure: listing.flawDisclosure || "No visible flaws reported",
      listing,
      image_paths: imagePaths,
      weight_tier: shipping.weightTier,
      preferred_courier: shipping.preferredCourier,
      shipping_payer: shipping.payer,
      east_malaysia_surcharge: shipping.eastMalaysiaSurcharge === true,
      shipping_weight_agreed: true,
      status: "pending_review",
    });
    if (error) {
      console.error("Listing submission failed:", error.message);
      return jsonResponse({ error: "Could not save your listing. Please try again." }, 500);
    }

    return jsonResponse({ sellerToken });
  } catch (error) {
    console.error("Listing submission request failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not process this submission." }, 500);
  }
});
