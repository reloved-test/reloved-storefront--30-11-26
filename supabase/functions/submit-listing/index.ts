import { adminClient, handleOptions, jsonResponse, hashToken } from "../_shared/http.ts";

const weightTiers = new Set(["small", "medium", "large", "extra_large"]);
const couriers = new Set(["auto", "J&T Express", "Pos Laju", "Ninja Van", "DHL eCommerce"]);
const adminEmail = "justcuties.jc@gmail.com";

async function sendAdminNotification(listing: Record<string, unknown>, seller: Record<string, unknown>, shipping: Record<string, unknown>) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");
  if (!apiKey || !fromEmail) {
    console.error("Admin listing notification is not configured.");
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [adminEmail],
        subject: `New listing pending review: ${String(listing.title || "Untitled listing").slice(0, 120)}`,
        text: [
          "A new listing is waiting for review.",
          `Item: ${String(listing.title || "")}`,
          `Seller: ${String(seller.name || "")}`,
          `Seller email: ${String(seller.email || "")}`,
          `Seller phone: ${String(seller.phone || "")}`,
          `Price: RM ${String(listing.price || "")}`,
          `Seller location: ${String(listing.state || "")}, ${String(shipping.sellerCity || "")}`,
          "Open the ReLoved admin page to review this listing.",
        ].join("\n"),
      }),
    });
    if (!response.ok) {
      console.error("Admin listing notification failed:", response.status, await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error("Admin listing notification failed:", error instanceof Error ? error.message : "Unknown error");
    return false;
  }
}

async function sendSellerStatusLink(seller: Record<string, unknown>, listing: Record<string, unknown>, sellerToken: string) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("RESEND_FROM_EMAIL");
  const storefrontUrl = Deno.env.get("STOREFRONT_URL");
  if (!apiKey || !fromEmail || !storefrontUrl) {
    console.error("Seller status email is not configured.");
    return false;
  }

  try {
    const statusUrl = new URL("seller-order.html", storefrontUrl);
    if (statusUrl.protocol !== "https:") throw new Error("STOREFRONT_URL must use HTTPS.");
    statusUrl.searchParams.set("token", sellerToken);

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [String(seller.email)],
        subject: `Your ReLoved listing status link: ${String(listing.title || "Your listing").slice(0, 100)}`,
        text: [
          `Hi ${String(seller.name || "there")},`,
          "",
          `Thank you for submitting "${String(listing.title || "your item")}" to ReLoved.`,
          "You can check your listing status anytime using your private link:",
          statusUrl.toString(),
          "",
          "Keep this link private. Anyone with it can view your listing status.",
        ].join("\n"),
      }),
    });
    if (!response.ok) {
      console.error("Seller status email failed:", response.status, await response.text());
      return false;
    }
    return true;
  } catch (error) {
    console.error("Seller status email failed:", error instanceof Error ? error.message : "Unknown error");
    return false;
  }
}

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
      typeof shipping.sellerAddress !== "string" || !shipping.sellerAddress.trim() ||
      typeof shipping.sellerCity !== "string" || !shipping.sellerCity.trim() ||
      typeof shipping.sellerPostcode !== "string" || !/^\d{5}$/.test(shipping.sellerPostcode) ||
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
      pickup_address: shipping.sellerAddress.trim(),
      pickup_city: shipping.sellerCity.trim(),
      seller_postcode: shipping.sellerPostcode,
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
      console.error("Listing submission failed:", error.code, error.message);
      return jsonResponse({
        error: "Could not save your listing.",
        errorCode: error.code || "unknown",
      }, 500);
    }

    const notificationSent = await sendAdminNotification(listing, seller, shipping);
    const sellerStatusEmailSent = await sendSellerStatusLink(seller, listing, sellerToken);
    return jsonResponse({ sellerToken, notificationSent, sellerStatusEmailSent });
  } catch (error) {
    console.error("Listing submission request failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Could not process this submission." }, 500);
  }
});
