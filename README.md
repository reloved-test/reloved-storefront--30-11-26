# ReLoved storefront

Static storefront for curated pre-loved goods.

## Seller submissions

Run [`supabase/seller-submissions.sql`](./supabase/seller-submissions.sql), then [`supabase/checkout-escrow.sql`](./supabase/checkout-escrow.sql) in the Supabase SQL Editor before enabling the new seller workflow. Re-run the updated checkout SQL on existing installations to add the seller-selected courier drop-off point fields. The schema keeps buyer/seller access tokens hashed and makes listings, orders, buyer delivery details, and seller bank details private; public token pages must call the Edge Functions. Enable email/password sign-in in Supabase Auth. Admin sign-in uses the owner email and password; there is no authenticator setup step. If the owner account needs a password reset, use **Forgot password?** on the admin page. In Supabase Auth, allow the deployed storefront origin in the redirect URLs so password recovery returns to the live site instead of localhost. Admin review is restricted to `justcuties.jc@gmail.com`; rerun the SQL if changing the owner email.

Deploy the functions under `supabase/functions/` and set `SUPABASE_SERVICE_ROLE_KEY`, `EASYPARCEL_API_KEY`, and a random `CRON_SECRET` as Edge Function secrets. EasyParcel requests are pinned to `http://demo.connect.easyparcel.my/`; there is no environment variable that can switch requests to the live API, and generated AWB links are accepted only from the demo host. Never expose these values in the browser. The public listing/token/rate functions have JWT verification disabled in [`supabase/config.toml`](./supabase/config.toml); their operations require a one-time UUID magic-link token or server-side validation. Admin functions still require an authenticated admin session.

`checkout-rates` uses EasyParcel `EPRateCheckingBulk`; sellers use their private status link to choose an available route-specific drop-off point before `seller-order` submits `EPSubmitOrderBulkV3` and pays the resulting order from the platform wallet with `EPPayOrderBulk`; `admin-easyparcel-wallet` checks the prepaid balance. Schedule `poll-easyparcel` as a POST with `Authorization: Bearer <CRON_SECRET>` to sync `EPParcelStatusBulk` tracking and complete 48-hour deliveries. The official API base and request contract are documented in the [EasyParcel Malaysia Individual API docs](https://developers.easyparcel.com/my/individual/).

The checkout is deliberately disabled until Billplz hosted FPX checkout and its signed payment webhook are configured. The current storefront does not process a real payment or create a `paid_held` order. Do not manually mark an unpaid order as paid. A merchant account balance held pending delivery is not necessarily legally regulated escrow; verify the arrangement with the payment provider and appropriate counsel. Admin payout release records the transfer reference and calculates the final payout, but does not itself send a bank transfer.

Admin sign-in no longer sends an email on each attempt, so the email OTP send limit does not affect login. Password-reset emails remain subject to the Supabase project's email rate limits.

Seller listing details and photos remain private until approval. Approved photos are copied to the public `product-images` bucket and the listing is then published to the catalog.
