# City Parking · Harare

Prepaid on-street parking for the City of Harare. Motorists enter a vehicle registration, choose hours, and pay in **USD** or **ZiG (ZWG)** through ClicknPay. After payment they get a downloadable / shareable receipt and a live countdown. Marshals use the dashboard to see paid vehicles, time left, and amounts.

## Local development

Terminal 1 — API:

```bash
npm start
```

Terminal 2 — Angular UI (proxies `/api` to port 3000):

```bash
npm run dev
```

Open http://localhost:4200/

Admin dashboard PIN: `citypark`

## Production

```bash
npm run build
npm start
```

The Express server serves the Angular build and the ClicknPay proxy on `PORT` (default 3000).
