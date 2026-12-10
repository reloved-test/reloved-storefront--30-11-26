# ReLoved storefront

Static storefront for curated pre-loved goods.

## Seller submissions

Run [`supabase/seller-submissions.sql`](./supabase/seller-submissions.sql) in the Supabase SQL Editor before enabling seller submissions, and rerun it to apply the owner-only policies. Enable email/password sign-in in Supabase Auth. Admin sign-in uses the owner email and password; there is no authenticator setup step. If the owner account needs a password reset, use **Forgot password?** on the admin page. In Supabase Auth, allow the deployed storefront origin in the redirect URLs so password recovery returns to the live site instead of localhost. Admin review is restricted to `justcuties.jc@gmail.com`; rerun the SQL if changing the owner email.

Admin sign-in no longer sends an email on each attempt, so the email OTP send limit does not affect login. Password-reset emails remain subject to the Supabase project's email rate limits.

Seller listing details and photos remain private until approval. Approved photos are copied to the public `product-images` bucket and the listing is then published to the catalog.
