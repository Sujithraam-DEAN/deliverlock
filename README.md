# DeliverLock

A payment-gated file delivery platform for freelancers. Upload raw client deliverables, automatically generate watermarked 720p previews with native FFmpeg, and lock full-resolution master files behind secure paywall links.

**Live Demo:** [https://deliverlock.onrender.com](https://deliverlock.onrender.com)

> [!NOTE]
> **Live Demo Startup Time:** This application runs on Render's free tier, which enters sleep mode after 15 minutes of inactivity. Please allow **1–2 minutes** for the server to wake up on your first visit—subsequent requests and uploads will respond normally.

---

## Key Features

* **Automatic 720p FFmpeg Watermarking:** Processes uploaded raw video deliverables on the server to produce protected 720p watermarked previews while keeping original master files locked in vault storage.
* **Payment-Gated Delivery Links:** Generate shareable paywall links with custom deliverable titles, pricing (INR), and optional client email addresses.
* **Instant Unlock & Automated Email Delivery:** Releases master files via an instant on-screen download button and optional Gmail SMTP email delivery powered by Nodemailer.
* **Freelancer Authentication & Vault Security:** Secured with Supabase Auth (Magic Link and Fast-Login support) and Row Level Security (RLS).
* **Production Docker Architecture:** Containerized with native Linux FFmpeg and low-memory encoding presets to handle large raw video uploads reliably without serverless payload caps.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Framework** | Next.js (App Router), React, TypeScript |
| **Database & Auth** | Supabase (PostgreSQL, Supabase Auth, Storage, RLS) |
| **Media Processing** | Native FFmpeg (server-side 720p watermarking) |
| **Payments & Email** | Razorpay (Checkout & Webhooks), Nodemailer (Gmail SMTP) |
| **Deployment** | Docker, Render Web Service |

---

## Project Structure

```text
deliverlock/
├── app/                  # Next.js App Router pages and API routes
├── components/           # Reusable UI components (dashboard, upload modal, paywall)
├── lib/                  # Supabase clients, FFmpeg processing, email & utility helpers
├── public/               # Static assets
├── scripts/              # Utility and setup scripts
├── supabase/migrations/  # Database schema and RLS migrations
├── Dockerfile            # Production Node.js + native FFmpeg container config
└── .dockerignore
```

---

## Getting Started (Local Development)

### Prerequisites

* **Node.js** (v18 or higher)
* **FFmpeg** installed and available in your system `PATH`
* A **Supabase** project (with migrations from `supabase/migrations/` applied)

### Setup

1. **Clone the repository**
   ```bash
   git clone [https://github.com/Sujithraam-DEAN/deliverlock.git](https://github.com/Sujithraam-DEAN/deliverlock.git)
   cd deliverlock
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   Create a `.env.local` file in the root directory:
   ```env
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
   SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

   # Optional: Automated client email delivery via Gmail SMTP
   SMTP_USER=your_gmail_address
   SMTP_PASS=your_16_char_google_app_password

   # Optional: Payment checkout & webhooks
   # Add your Razorpay API keys and webhook secret here
   ```

4. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Deployment (Render + Docker)

DeliverLock is deployed as a Dockerized Web Service on [Render](https://render.com) instead of a serverless host so it can handle large raw video uploads (bypassing typical 4.5 MB serverless body limits) and execute native server-side **FFmpeg** watermarking reliably.

1. Fork or push this repository to GitHub (the root `Dockerfile` installs Node.js and native `ffmpeg`).
2. In the [Render Dashboard](https://dashboard.render.com), create a new **Web Service**, connect your repository, and select **Docker** as the runtime.
3. Add the required environment variables under **Environment** (`NEXT_PUBLIC_APP_URL`, Supabase keys, optional `SMTP_USER`/`SMTP_PASS`, and Razorpay keys).
4. Click **Deploy Web Service**. Once Render assigns your live `.onrender.com` URL:
   * Update `NEXT_PUBLIC_APP_URL` to match your live Render URL and trigger a rebuild.
   * Add your Render URL under **Supabase → Authentication → URL Configuration** (`Site URL` and `Redirect URLs`).
   * Point your Razorpay webhook URL (if enabled) to your Render domain.

---

## Author

Built by **Sujith Raam M** — [GitHub](https://github.com/Sujithraam-DEAN)
