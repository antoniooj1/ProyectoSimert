import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import { METODOS_PAGO, PIN_ADMIN, PIN_AGENTE, PIN_PUNTO, SANCIONES, ZONAS } from './config.mjs';
import { normalizarPlaca } from './reglas.mjs';
import { ErrorSimert, Simert } from './simert.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist', 'simert-loja', 'browser');
const DB_FILE = process.env.SIMERT_DB || path.join(__dirname, 'simert.db');
const PORT = Number(process.env.PORT || 3000);

const simert = new Simert(DB_FILE);
const app = express();
app.disable('x-powered-by');
// TEMPORAL: recibe el mapa base generado en el navegador (solo demo, se quita luego)
if (process.env.SIMERT_DEMO_HORARIO === '1') {
  app.post('/api/dev/mapa-base', express.text({ limit: '3mb' }), (req, res) => {
    fs.writeFileSync(path.join(__dirname, 'mapa-base.json'), req.body);
    res.json({ ok: true, bytes: req.body.length });
  });
}
app.use(express.json({ limit: '32kb' }));

// ---------- Validación ----------
const placa = z
  .string()
  .transform((v, ctx) => {
    const p = normalizarPlaca(v);
    if (!p) ctx.addIssue({ code: 'custom', message: 'Placa no válida. Ejemplo: LBC-1234 o moto AB-123C.' });
    return p ?? '';
  });
const zona = z.enum(ZONAS.map((x) => x.id), { message: 'Zona no válida.' });
const calle = z.string().trim().min(2, 'Indica la calle donde estacionaste.').max(80);
const codigos = SANCIONES.map((s) => s.codigo);

const esquemas = {
  estacionar: z.object({ placa, zona, calle, minutos: z.coerce.number().int() }),
  pagar: z.object({ metodo: z.enum(METODOS_PAGO).default('ahorita') }),
  venta: z.object({
    placa,
    zona,
    calle,
    minutos: z.coerce.number().int(),
    vendedor: z.string().trim().min(2, 'Indica el nombre del punto o vendedor.').max(60)
  }),
  infraccion: z.object({
    placa,
    zona,
    calle,
    codigo: z.enum(codigos, { message: 'Tipo de infracción no válido.' }),
    observacion: z.string().max(300).optional().nullable(),
    agente: z.string().trim().min(2, 'Indica el nombre o código del agente.').max(60)
  })
};

function validar(esquema, datos) {
  const r = esquema.safeParse(datos ?? {});
  if (!r.success) throw new ErrorSimert(r.error.issues[0]?.message || 'Datos no válidos.');
  return r.data;
}

function placaDeRuta(valor) {
  const p = normalizarPlaca(decodeURIComponent(valor));
  if (!p) throw new ErrorSimert('Placa no válida.');
  return p;
}

/** Acceso con PIN para agentes y Municipio (suficiente para la demo; en producción usar cuentas). */
const requierePin = (...pines) => (req, _res, next) => {
  if (pines.includes(String(req.get('x-simert-pin') || ''))) return next();
  next(new ErrorSimert('PIN incorrecto.', 401));
};
const agente = requierePin(PIN_AGENTE, PIN_ADMIN);
const admin = requierePin(PIN_ADMIN);
const punto = requierePin(PIN_PUNTO, PIN_ADMIN);

// ---------- Público / conductor ----------
app.get('/api/health', (_req, res) => res.json({ ok: true, servicio: 'simert-loja' }));
app.get('/api/config', (_req, res) => res.json(simert.config()));
app.get('/api/disponibilidad', (_req, res) => res.json(simert.disponibilidad()));

app.post('/api/estacionar', (req, res) => {
  res.status(201).json(simert.estacionar(validar(esquemas.estacionar, req.body)));
});

app.get('/api/vehiculos/:placa', (req, res) => {
  res.json(simert.vehiculo(placaDeRuta(req.params.placa)));
});

app.get('/api/recibos/:id', (req, res) => res.json(simert.recibo(req.params.id)));

app.get('/api/pagos/:ref', (req, res) => res.json(simert.orden(req.params.ref)));
app.post('/api/pagos/:ref/confirmar', (req, res) => {
  const { metodo } = validar(esquemas.pagar, req.body);
  res.json(simert.confirmarPago(req.params.ref, metodo));
});
app.post('/api/pagos/:ref/cancelar', (req, res) => res.json(simert.cancelarPago(req.params.ref)));

// ---------- Punto SIMERT (efectivo) ----------
app.post('/api/punto/login', punto, (_req, res) => res.json({ ok: true }));
app.post('/api/punto/ventas', punto, (req, res) => {
  res.status(201).json(simert.ventaPunto(validar(esquemas.venta, req.body)));
});
app.get('/api/punto/ventas', punto, (req, res) => {
  const vendedor = str(req.query.vendedor);
  if (vendedor.length < 2) throw new ErrorSimert('Indica el nombre del punto o vendedor.');
  res.json(simert.ventasPunto(vendedor));
});

// ---------- Agente de control ----------
app.post('/api/agente/login', agente, (_req, res) => res.json({ ok: true }));
app.get('/api/agente/verificar/:placa', agente, (req, res) => {
  res.json(simert.vehiculo(placaDeRuta(req.params.placa)));
});
app.post('/api/agente/infracciones', agente, (req, res) => {
  res.status(201).json(simert.registrarInfraccion(validar(esquemas.infraccion, req.body)));
});
app.get('/api/agente/infracciones', agente, (_req, res) => res.json(simert.infraccionesDelDia()));

// ---------- Municipio ----------
app.post('/api/admin/login', admin, (_req, res) => res.json({ ok: true }));
app.get('/api/admin/resumen', admin, (_req, res) => res.json(simert.resumen()));
app.get('/api/admin/sesiones', admin, (req, res) => {
  res.json(simert.sesiones({ q: str(req.query.q), zona: str(req.query.zona), estado: str(req.query.estado) }));
});
app.get('/api/admin/infracciones', admin, (req, res) => {
  res.json(simert.infracciones({ q: str(req.query.q), estado: str(req.query.estado) }));
});
app.post('/api/admin/infracciones/:id/anular', admin, (req, res) => {
  res.json(simert.anularInfraccion(req.params.id));
});

app.use('/api', (_req, _res, next) => next(new ErrorSimert('Ruta no encontrada.', 404)));

// ---------- Front-end compilado ----------
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

// Express 5 pasa aquí también los errores lanzados en las rutas.
app.use((err, _req, res, _next) => {
  const status = err instanceof ErrorSimert ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Error interno del servidor.' : err.message });
});

app.listen(PORT, () => console.log(`SIMERT Loja escuchando en el puerto ${PORT}`));

function str(v) {
  return typeof v === 'string' ? v.trim() : '';
}
