# ReLoved storefront

Static storefront for curated pre-loved goods.

## Seller submissions

Before enabling seller submissions, run [`supabase/seller-submissions.sql`](./supabase/seller-submissions.sql) in the Supabase SQL Editor. In Supabase Auth, enable Email OTP and add the deployed storefront URL to the allowed redirect URLs. Admin review is restricted to `justcuties.jc@gmail.com`; rerun the SQL if changing the owner email.

Seller listing details and photos remain private until approval. Approved photos are copied to the public `product-images` bucket and the listing is then published to the catalog.
