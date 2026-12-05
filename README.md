This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## 빌드 (중요)

```bash
npm run build   # = next build --webpack
```

Next 16 기본값인 **Turbopack 빌드는 `next/font/google`에서 실패**한다. Google Fonts가 내려주는 폰트 주소가
`fonts.gstatic.com/l/font?kit=…` 형태로 바뀌면서 Turbopack 리졸버가
`next/font/google queries have exactly one entry` 오류를 내기 때문이다(2026-12-05 Vercel 빌드 실패 원인).
그래서 빌드 스크립트를 webpack으로 고정했다. Turbopack 쪽이 고쳐지면 `--webpack`만 빼면 된다.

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
