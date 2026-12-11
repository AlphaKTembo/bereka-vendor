This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

This app is a merchant-facing window onto Bereka Core. Menus, sections, prices,
orders, dashboard data, offers and promotions are governed by Core; team
registration belongs to the Bereka Modern backend. There are no sidecar
applications or app-owned business stores/engines.

The architecture rule, current integration gaps, merchant sign-in and read-only Core shared catalog are documented in
[the integration runbook](doc/core-catalog.md). The default mode requires a
separately owned synthetic Core sandbox; missing configuration fails closed.
Historical prototype inspection requires `BEREKA_PORTAL_MODE=practice`; this
is not an operational alternative to Core and must not gain new business logic.

Shared integration acceptance will target Bereka Modern cloud dev. The current
connection supports explicit local and guarded cloud-dev modes. Run
`python3 scripts/cloud-dev-preview.py` for a local cloud-dev readiness screen.
Sign-in remains paused until Core advertises the required catalog and
no-OTP-delivery contracts; rollout holds remain retained.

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

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
