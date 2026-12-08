# ReLoved storefront

Static storefront for curated pre-loved goods.

## Seller submissions

Before enabling seller submissions, run [`supabase/seller-submissions.sql`](./supabase/seller-submissions.sql) in the Supabase SQL Editor. In Supabase Auth, enable Email OTP, set the Site URL to the deployed storefront admin URL (including `/#/admin`), and add that same URL to the allowed redirect URLs. Sign-in emails use the configured Site URL so links opened from local development do not point to `localhost`. Admin review is restricted to `justcuties.jc@gmail.com`; rerun the SQL if changing the owner email.

Seller listing details and photos remain private until approval. Approved photos are copied to the public `product-images` bucket and the listing is then published to the catalog.
