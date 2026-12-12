This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open https://deliverlock.onrender.com with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!


## Live Demo & Deployment (Render)

**Live App:** [DeliverLock on Render](https://deliverlock.onrender.com)

DeliverLock is deployed as a Dockerized Web Service on [Render](https://render.com) rather than a serverless host so it can process large raw video uploads and run native server-side **FFmpeg** 720p watermarking reliably.

### Deploy Your Own Instance

1. Push or fork this repository to GitHub (the root `Dockerfile` installs Node.js and native `ffmpeg`).
2. In the [Render Dashboard](https://dashboard.render.com), create a new **Web Service**, connect your repository, and select **Docker** as the runtime.
3. Configure the required environment variables under **Environment**:
   - `NEXT_PUBLIC_APP_URL` — Your live Render URL (e.g., `https://deliverlock.onrender.com`)
   - `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase project credentials
   - `SUPABASE_SERVICE_ROLE_KEY` — Supabase service role key for server-side uploads and database writes
   - `SMTP_USER` and `SMTP_PASS` *(Optional)* — Gmail address and Google App Password for automated client emails
   - Razorpay keys *(if payment checkout/webhooks are enabled)*
4. Click **Deploy Web Service**. Once Render assigns your live URL, update `NEXT_PUBLIC_APP_URL`, add the URL under **Supabase → Authentication → URL Configuration**, and trigger a rebuild.
