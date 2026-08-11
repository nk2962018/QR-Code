# PackSight

PackSight captures items while packing a box, stores the inventory and photos in Supabase, and generates a QR label that opens the box inventory from any phone.

## 1. Open in VS Code

Open the `packsight-app` folder.

## 2. Install dependencies

```bash
npm install
```

## 3. Run locally

```bash
npm run dev
```

Open the URL shown by Vite, normally:

```text
http://localhost:5173
```

You can also run a production build:

```bash
npm run build
npm run preview
```

## 4. Supabase

Open the Supabase SQL Editor and run:

```text
supabase/schema.sql
```

Then open PackSight and click **Cloud setup**. Paste:

- Supabase project URL
- Supabase anon/public key
- Public app URL for QR

If Supabase fields are blank, the app automatically uses browser local storage as demo mode.

## 5. QR labels

Do not use localhost as the public QR destination.

After deployment, set:

```text
https://your-public-domain.com
```

as the **Public app URL for QR**.

A generated QR will point to:

```text
https://your-public-domain.com/?box=<BOX_UUID>
```

## 6. Deployment

This is a Vite static frontend and can be deployed to Vercel, Netlify, Cloudflare Pages, or another static host.

Build command:

```text
npm run build
```

Publish directory:

```text
dist
```

## Important production security note

The included SQL policies are intentionally open for prototype/testing use. They allow anonymous reads and writes.

Before production, add authentication and authorization, private storage policies, signed upload URLs, rate limiting, audit logging, and unguessable/non-sequential public box identifiers.
