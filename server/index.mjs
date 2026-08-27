import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const express = require('express');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_FILE = path.join(__dirname, 'data.json');
const DIST = path.join(ROOT, 'dist', 'city-parking', 'browser');

const CLICKNPAY_ORDERS = 'https://backendservices.clicknpay.africa:2081/payme/orders';
const PUBLIC_UNIQUE_ID = process.env.CLICKNPAY_PUBLIC_ID || 'HQGVaTYJihldpvzsw';
const USD_PER_HOUR = 1;
const ZWG_PER_USD = 26.57;
const PORT = Number(process.env.PORT || 3000);

/** @typedef {'USD' | 'ZWG'} PayCurrency */

const store = loadStore();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'harare-city-parking' });
});

app.get('/api/rates', (_req, res) => {
  res.json({
    usdPerHour: USD_PER_HOUR,
    zwgPerUsd: ZWG_PER_USD,
    zwgPerHour: hourlyRate('ZWG')
  });
});

app.post('/api/orders', async (req, res) => {
  try {
    const vehicleReg = normalizePlate(req.body?.vehicleReg);
    const hours = Number(req.body?.hours);
    const currency = req.body?.currency === 'ZWG' ? 'ZWG' : 'USD';
    const returnBase = String(req.body?.returnBase || '').trim();

    if (!isValidPlate(vehicleReg)) {
      res.status(400).json({ error: 'Enter a valid vehicle registration.' });
      return;
    }
    if (!Number.isInteger(hours) || hours < 1 || hours > 12) {
      res.status(400).json({ error: 'Choose between 1 and 12 prepaid hours.' });
      return;
    }

    const origin = sanitizeOrigin(returnBase) || defaultOrigin(req);
    const clientReference = `HRE-${vehicleReg.replace(/[^A-Z0-9]/g, '')}-${Date.now()}`;
    const rate = hourlyRate(currency);
    const amount = round2(rate * hours);
    const returnUrl = `${origin}/pay/return/${encodeURIComponent(clientReference)}`;

    const payload = {
      channel: 'AUTOMATED',
      clientReference,
      currency,
      customerCharged: false,
      customerPhoneNumber: '263771000000',
      description: `Harare City Parking · ${vehicleReg} · ${hours} hour${hours === 1 ? '' : 's'}`,
      multiplePayments: false,
      orderYpe: 'DYNAMIC',
      productsList: [
        {
          id: 1,
          productName: 'Prepaid Parking Hour',
          description: `On-street parking, City of Harare (${vehicleReg})`,
          price: rate,
          quantity: hours
        }
      ],
      publicUniqueId: PUBLIC_UNIQUE_ID,
      returnUrl
    };

    const gateway = await clicknPay('POST', CLICKNPAY_ORDERS, payload);
    if (!gateway.paymeURL) {
      res.status(502).json({ error: 'Payment gateway did not return a checkout link.', gateway });
      return;
    }

    const session = {
      id: clientReference,
      receiptNumber: receiptNumberFor(clientReference, gateway.id),
      vehicleReg,
      hours,
      currency,
      amount,
      hourlyRate: rate,
      status: 'pending',
      clientReference,
      correlator: gateway.correlator || gateway.openapiGatewayReference,
      paymeURL: gateway.paymeURL,
      paymentGatewayReference: gateway.paymentGatewayReference,
      createdAt: new Date().toISOString(),
      demo: false
    };

    store.sessions[session.id] = session;
    persist();

    res.json({ session, paymeURL: gateway.paymeURL });
  } catch (err) {
    res.status(502).json({ error: err.message || 'Could not create payment order.' });
  }
});

app.get('/api/orders/:ref/status', async (req, res) => {
  try {
    const ref = decodeURIComponent(req.params.ref);
    const session = store.sessions[ref];
    if (!session) {
      res.status(404).json({ error: 'Parking order not found.' });
      return;
    }

    const gateway = await clicknPay(
      'GET',
      `${CLICKNPAY_ORDERS}/top-paid/${encodeURIComponent(ref)}`
    );
    const gatewayStatus = String(gateway.status || '').toUpperCase();

    if (isPaidStatus(gatewayStatus) && session.status !== 'paid') {
      const paidAt = new Date();
      session.status = 'paid';
      session.paidAt = paidAt.toISOString();
      session.expiresAt = new Date(paidAt.getTime() + session.hours * 3600 * 1000).toISOString();
      session.paymentGatewayReference =
        gateway.paymentGatewayReference || session.paymentGatewayReference;
      session.correlator = gateway.correlator || session.correlator;
      persist();
    } else if (isFailedStatus(gatewayStatus) && session.status === 'pending') {
      session.status = 'failed';
      persist();
    }

    refreshExpired(session);
    res.json({ session, gatewayStatus: gateway.status || session.status });
  } catch (err) {
    const session = store.sessions[decodeURIComponent(req.params.ref)];
    if (session) {
      refreshExpired(session);
      res.json({ session, gatewayStatus: session.status, warning: err.message });
      return;
    }
    res.status(502).json({ error: err.message || 'Could not verify payment.' });
  }
});

app.get('/api/sessions', (req, res) => {
  const q = String(req.query.q || '').toUpperCase();
  const currency = String(req.query.currency || '').toUpperCase();
  const timeLeft = String(req.query.timeLeft || '');
  const minAmount = req.query.minAmount ? Number(req.query.minAmount) : null;
  const maxAmount = req.query.maxAmount ? Number(req.query.maxAmount) : null;

  const sessions = Object.values(store.sessions)
    .map(refreshExpired)
    .filter((s) => s.status !== 'pending')
    .filter((s) => !q || s.vehicleReg.includes(q) || s.receiptNumber.includes(q) || s.id.includes(q))
    .filter((s) => !currency || s.currency === currency)
    .filter((s) => minAmount == null || Number.isNaN(minAmount) || s.amount >= minAmount)
    .filter((s) => maxAmount == null || Number.isNaN(maxAmount) || s.amount <= maxAmount)
    .filter((s) => matchesTimeLeft(s, timeLeft))
    .sort((a, b) => {
      const aExp = a.expiresAt ? Date.parse(a.expiresAt) : 0;
      const bExp = b.expiresAt ? Date.parse(b.expiresAt) : 0;
      return bExp - aExp;
    });

  res.json({ sessions, stats: statsFor(Object.values(store.sessions).map(refreshExpired)) });
});

app.get('/api/sessions/:id', (req, res) => {
  const id = decodeURIComponent(req.params.id).toUpperCase();
  const byId = store.sessions[req.params.id] || store.sessions[id];
  if (byId) {
    res.json({ session: refreshExpired(byId) });
    return;
  }

  const plate = normalizePlate(req.params.id);
  const matches = Object.values(store.sessions)
    .map(refreshExpired)
    .filter((s) => s.vehicleReg === plate || s.vehicleReg.replace(/\s/g, '') === plate.replace(/\s/g, ''))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  if (!matches.length) {
    res.status(404).json({ error: 'No parking record found for that vehicle.' });
    return;
  }
  const active = matches.find((s) => s.status === 'paid' && s.expiresAt && Date.parse(s.expiresAt) > Date.now());
  res.json({ session: active || matches[0], sessions: matches });
});

if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { maxAge: 0, index: false }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(DIST, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Harare City Parking listening on ${PORT}`);
});

function hourlyRate(currency) {
  return currency === 'ZWG' ? round2(USD_PER_HOUR * ZWG_PER_USD) : USD_PER_HOUR;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function normalizePlate(value) {
  return String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^([A-Z]{2,3})(\d{3,4}[A-Z]?)$/, '$1 $2');
}

function isValidPlate(plate) {
  const compact = plate.replace(/\s/g, '');
  return /^[A-Z]{2,3}\d{3,4}[A-Z]?$/.test(compact) || /^[A-Z0-9]{5,10}$/.test(compact);
}

function receiptNumberFor(clientReference, gatewayId) {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `HRE-${day}-${gatewayId || clientReference.slice(-6)}`;
}

function isPaidStatus(status) {
  return ['SUCCESS', 'SUCCESSFUL', 'PAID', 'COMPLETED', 'COMPLETE'].includes(status);
}

function isFailedStatus(status) {
  return ['FAILED', 'FAILURE', 'CANCELLED', 'CANCELED', 'EXPIRED'].includes(status);
}

function refreshExpired(session) {
  if (session?.status === 'paid' && session.expiresAt && Date.parse(session.expiresAt) <= Date.now()) {
    session.status = 'expired';
  }
  return session;
}

function matchesTimeLeft(session, filter) {
  const remaining = session.expiresAt ? Date.parse(session.expiresAt) - Date.now() : 0;
  switch (filter) {
    case 'active':
      return session.status === 'paid' && remaining > 0;
    case 'expiring':
      return session.status === 'paid' && remaining > 0 && remaining <= 15 * 60 * 1000;
    case 'expired':
      return session.status === 'expired' || remaining <= 0 && session.status !== 'failed';
    case 'failed':
      return session.status === 'failed';
    default:
      return true;
  }
}

function statsFor(sessions) {
  const now = Date.now();
  const paid = sessions.filter((s) => s.paidAt);
  const active = paid.filter((s) => s.expiresAt && Date.parse(s.expiresAt) > now);
  const expiring = active.filter((s) => Date.parse(s.expiresAt) - now <= 15 * 60 * 1000);
  const usd = paid.filter((s) => s.currency === 'USD').reduce((sum, s) => sum + s.amount, 0);
  const zwg = paid.filter((s) => s.currency === 'ZWG').reduce((sum, s) => sum + s.amount, 0);
  return {
    vehicles: paid.length,
    active: active.length,
    expiring: expiring.length,
    usd: round2(usd),
    zwg: round2(zwg)
  };
}

function sanitizeOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return url.origin;
    }
  } catch {
    /* ignore */
  }
  return '';
}

function defaultOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${proto}://${host}`;
}

async function clicknPay(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(text || `Gateway returned HTTP ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(data.message || data.error || `Gateway returned HTTP ${response.status}`);
  }
  return data;
}

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch {
    /* start fresh */
  }
  const seeded = { sessions: seedSessions() };
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(seeded, null, 2));
  } catch {
    /* read-only fs */
  }
  return seeded;
}

function persist() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
  } catch {
    /* ignore on read-only hosts */
  }
}

function seedSessions() {
  const now = Date.now();
  const make = (partial, paidAgoMin, hours) => {
    const paidAt = new Date(now - paidAgoMin * 60 * 1000);
    const expiresAt = new Date(paidAt.getTime() + hours * 3600 * 1000);
    const status = expiresAt.getTime() > now ? 'paid' : 'expired';
    return {
      demo: true,
      status,
      hours,
      paidAt: paidAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      createdAt: paidAt.toISOString(),
      hourlyRate: partial.currency === 'ZWG' ? hourlyRate('ZWG') : 1,
      amount: round2((partial.currency === 'ZWG' ? hourlyRate('ZWG') : 1) * hours),
      ...partial
    };
  };

  return {
    'HRE-AEF1234-demo1': make(
      {
        id: 'HRE-AEF1234-demo1',
        receiptNumber: 'HRE-20260821-1001',
        vehicleReg: 'AEF 1234',
        currency: 'USD',
        clientReference: 'HRE-AEF1234-demo1',
        correlator: 'DEMO-AEF1234',
        paymentGatewayReference: 'DEMO-AEF1234'
      },
      35,
      2
    ),
    'HRE-ABD8821-demo2': make(
      {
        id: 'HRE-ABD8821-demo2',
        receiptNumber: 'HRE-20260821-1002',
        vehicleReg: 'ABD 8821',
        currency: 'ZWG',
        clientReference: 'HRE-ABD8821-demo2',
        correlator: 'DEMO-ABD8821',
        paymentGatewayReference: 'DEMO-ABD8821'
      },
      10,
      1
    ),
    'HRE-AFC4410-demo3': make(
      {
        id: 'HRE-AFC4410-demo3',
        receiptNumber: 'HRE-20260821-1003',
        vehicleReg: 'AFC 4410',
        currency: 'USD',
        clientReference: 'HRE-AFC4410-demo3',
        correlator: 'DEMO-AFC4410',
        paymentGatewayReference: 'DEMO-AFC4410'
      },
      200,
      3
    )
  };
}
