# ReLoved storefront

Static storefront for curated pre-loved goods.

## Seller submissions

Run [`supabase/seller-submissions.sql`](./supabase/seller-submissions.sql) in the Supabase SQL Editor before enabling seller submissions, and rerun it to apply the admin MFA policies. Enable email/password sign-in in Supabase Auth. Admin sign-in uses the owner email and password followed by a TOTP code from an authenticator app. On first sign-in, the admin page displays an authenticator setup QR code and key, then asks for a code to verify enrollment. If the owner account has no password yet, use **Forgot password?** on the admin page to set one. In Supabase Auth, set the Site URL to the deployed storefront admin URL (including `/#/admin`) and allow that URL for redirects so password recovery returns to the live site, not localhost. Admin review is restricted to `justcuties.jc@gmail.com`; rerun the SQL if changing the owner email.

Admin sign-in no longer sends an email on each attempt, so the email OTP send limit does not affect login. Password-reset emails remain subject to the Supabase project's email rate limits.

Seller listing details and photos remain private until approval. Approved photos are copied to the public `product-images` bucket and the listing is then published to the catalog.
