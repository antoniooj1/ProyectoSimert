import { DatabaseSync } from 'node:sqlite';
import {
  BLOQUE_MIN, DEMO_HORARIO, ESPACIOS_POR_CALLE, GRACIA_MIN, MAX_MIN, MODO_PAGO, SANCIONES, TARIFA_30_MIN, ZONAS
} from './config.mjs';
import {
  cotizar, estadoZona, evaluarVehiculo, horaLocal, inicioDelDia, round2, sancion
} from './reglas.mjs';

export class ErrorSimert extends Error {
  constructor(mensaje, status = 400) {
    super(mensaje);
    this.status = status;
  }
}

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS sesiones (
  id TEXT PRIMARY KEY,
  recibo TEXT NOT NULL,
  placa TEXT NOT NULL,
  zona TEXT NOT NULL,
  calle TEXT NOT NULL,
  minutos INTEGER NOT NULL,
  monto REAL NOT NULL,
  estado TEXT NOT NULL,          -- pendiente | pagado | fallido
  metodo TEXT,
  extension_de TEXT,             -- id de la sesión que amplía
  inicio TEXT,                   -- inicio de la cadena continua (máx. 3 h)
  vence TEXT,
  creado TEXT NOT NULL,
  pagado TEXT
);
CREATE INDEX IF NOT EXISTS sesiones_placa ON sesiones(placa);
CREATE TABLE IF NOT EXISTS infracciones (
  id TEXT PRIMARY KEY,
  numero TEXT NOT NULL,
  placa TEXT NOT NULL,
  zona TEXT NOT NULL,
  calle TEXT NOT NULL,
  codigo TEXT NOT NULL,
  motivo TEXT NOT NULL,
  multa REAL NOT NULL,
  medida TEXT,
  minutos_retraso INTEGER,
  agente TEXT NOT NULL,
  observacion TEXT,
  estado TEXT NOT NULL,          -- pendiente | pagada | anulada
  metodo TEXT,
  creado TEXT NOT NULL,
  pagado TEXT
);
CREATE INDEX IF NOT EXISTS infracciones_placa ON infracciones(placa);
`;

const iso = (d) => d.toISOString();
const id = (prefijo) =>
  `${prefijo}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

export class Simert {
  /** @param {string} archivo ruta del .db o ':memory:' */
  constructor(archivo, { ahora = () => new Date(), semilla = true } = {}) {
    this.db = new DatabaseSync(archivo);
    this.db.exec(ESQUEMA);
    this.ahora = ahora;
    if (semilla && this.contar('sesiones') === 0) this.sembrar();
  }

  contar(tabla) {
    return this.db.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n;
  }

  // ---------- Configuración pública ----------
  config() {
    const now = this.ahora();
    return {
      tarifa30: TARIFA_30_MIN,
      bloqueMin: BLOQUE_MIN,
      maxMin: MAX_MIN,
      graciaMin: GRACIA_MIN,
      modoPago: MODO_PAGO,
      demo: DEMO_HORARIO,
      sanciones: SANCIONES.map(({ hasta, ...s }) => ({ ...s, hasta: Number.isFinite(hasta) ? hasta : null })),
      zonas: ZONAS.map((z) => ({ ...z, estado: estadoZona(z, now) }))
    };
  }

  // ---------- Conductor ----------
  ultimaSesion(placa) {
    return (
      this.db
        .prepare(
          `SELECT * FROM sesiones WHERE placa = ? AND estado = 'pagado' AND extension_de IS NULL
           ORDER BY vence DESC LIMIT 1`
        )
        .get(placa) || null
    );
  }

  /** Compra de tiempo o ampliación de una sesión vigente / en gracia. */
  estacionar({ placa, zona, calle, minutos }) {
    const now = this.ahora();
    const z = ZONAS.find((x) => x.id === zona);
    if (!z) throw new ErrorSimert('Zona no válida.');
    if (minutos % BLOQUE_MIN !== 0 || minutos < BLOQUE_MIN || minutos > MAX_MIN) {
      throw new ErrorSimert(`Elige entre ${BLOQUE_MIN} y ${MAX_MIN} minutos, en bloques de ${BLOQUE_MIN}.`);
    }
    const ez = estadoZona(z, now);
    if (!ez.abierta) {
      throw new ErrorSimert(`La ${z.nombre} no está en horario de cobro (${z.horarioTexto}). Puedes estacionar sin pagar.`);
    }

    const previa = this.ultimaSesion(placa);
    const ev = evaluarVehiculo(previa, now);
    const amplia = previa && (ev.estado === 'vigente' || ev.estado === 'gracia');
    if (amplia && previa.zona !== zona) {
      throw new ErrorSimert(`Este vehículo ya tiene tiempo vigente en la Zona ${previa.zona}.`);
    }

    const inicio = amplia ? new Date(previa.inicio) : now;
    const desde = amplia ? new Date(previa.vence) : now;
    const usados = amplia ? Math.round((desde - inicio) / 60000) : 0;
    if (usados + minutos > MAX_MIN) {
      const libre = Math.max(0, MAX_MIN - usados);
      throw new ErrorSimert(
        libre
          ? `El máximo continuo es de 3 horas: solo puedes añadir ${libre} min más.`
          : 'Ya usaste las 3 horas continuas permitidas. Debes mover el vehículo.'
      );
    }
    const quedanServicio = ez.minutosParaCierre - Math.max(0, Math.round((desde - now) / 60000));
    if (minutos - BLOQUE_MIN >= quedanServicio) {
      const max = Math.ceil(quedanServicio / BLOQUE_MIN) * BLOQUE_MIN;
      throw new ErrorSimert(`El cobro termina a las ${ez.cierra}: no necesitas más de ${max} min.`);
    }

    const sesion = {
      id: id('S'),
      recibo: this.siguienteNumero('SIM', 'sesiones', 'recibo'),
      placa,
      zona,
      calle: calle.trim(),
      minutos,
      monto: cotizar(minutos),
      estado: 'pendiente',
      extension_de: amplia ? previa.id : null,
      inicio: iso(inicio),
      vence: null,
      creado: iso(now)
    };
    this.db
      .prepare(
        `INSERT INTO sesiones (id, recibo, placa, zona, calle, minutos, monto, estado, extension_de, inicio, vence, creado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(...Object.values(sesion));
    return { sesion, ampliacion: Boolean(amplia), checkoutUrl: `/pago/${sesion.id}` };
  }

  vehiculo(placa) {
    const now = this.ahora();
    const ultima = this.ultimaSesion(placa);
    const ev = evaluarVehiculo(ultima, now);
    const historial = this.db
      .prepare(`SELECT * FROM sesiones WHERE placa = ? AND estado = 'pagado' ORDER BY pagado DESC LIMIT 10`)
      .all(placa);
    const multas = this.db
      .prepare(`SELECT * FROM infracciones WHERE placa = ? AND estado != 'anulada' ORDER BY creado DESC`)
      .all(placa);
    const usados = ultima && ev.estado !== 'sin_pago' && ev.estado !== 'infraccion'
      ? Math.round((Date.parse(ultima.vence) - Date.parse(ultima.inicio)) / 60000)
      : 0;
    return {
      placa,
      ...ev,
      sesion: ev.estado === 'sin_pago' ? null : ultima,
      minutosDisponibles: Math.max(0, MAX_MIN - usados),
      historial,
      multas
    };
  }

  recibo(ident) {
    const s = this.db.prepare(`SELECT * FROM sesiones WHERE id = ? OR recibo = ?`).get(ident, ident);
    if (s) return { tipo: 'sesion', datos: s };
    const m = this.db.prepare(`SELECT * FROM infracciones WHERE id = ? OR numero = ?`).get(ident, ident);
    if (m) return { tipo: 'multa', datos: m };
    throw new ErrorSimert('Recibo no encontrado.', 404);
  }

  /**
   * Espacios libres estimados por calle = capacidad − vehículos con pago vigente.
   * En modo demo se suma una ocupación simulada (estable durante 10 min) para que el mapa se vea realista.
   */
  disponibilidad() {
    const now = this.ahora();
    const activos = this.db
      .prepare(`SELECT zona, calle FROM sesiones WHERE estado = 'pagado' AND extension_de IS NULL AND vence > ?`)
      .all(iso(now));
    const franja = Math.floor(now.getTime() / 600000);
    const zonas = ZONAS.map((z) => {
      const ez = estadoZona(z, now);
      // Cada vehículo cuenta en la primera calle que aparece en lo que escribió el conductor.
      const conteo = new Map();
      for (const a of activos.filter((x) => x.zona === z.id)) {
        const texto = normalizar(a.calle);
        let mejor = null;
        for (const nombre of z.calles) {
          const i = texto.indexOf(normalizar(nombre));
          if (i >= 0 && (!mejor || i < mejor.i)) mejor = { nombre, i };
        }
        if (mejor) conteo.set(mejor.nombre, (conteo.get(mejor.nombre) ?? 0) + 1);
      }
      const calles = z.calles.map((nombre) => {
        const espacios = ESPACIOS_POR_CALLE[nombre] ?? 25;
        const pagados = conteo.get(nombre) ?? 0;
        const simulados = DEMO_HORARIO && ez.abierta ? Math.round(espacios * (0.35 + 0.6 * azar(`${nombre}-${franja}`))) : 0;
        const ocupados = Math.min(espacios, pagados + simulados);
        return { calle: nombre, espacios, ocupados, libres: espacios - ocupados };
      });
      const espacios = calles.reduce((a, c) => a + c.espacios, 0);
      const libres = calles.reduce((a, c) => a + c.libres, 0);
      return { id: z.id, nombre: z.nombre, estado: ez, espacios, libres, calles };
    });
    return { actualizado: iso(now), simulado: DEMO_HORARIO, zonas };
  }

  // ---------- Pasarela (simulada) ----------
  orden(ref) {
    const r = this.recibo(ref);
    const d = r.datos;
    const pagado = r.tipo === 'sesion' ? d.estado === 'pagado' : d.estado === 'pagada';
    return {
      ref: d.id,
      tipo: r.tipo,
      placa: d.placa,
      monto: r.tipo === 'sesion' ? d.monto : d.multa,
      concepto:
        r.tipo === 'sesion'
          ? `${d.extension_de ? 'Ampliación' : 'Estacionamiento'} ${d.minutos} min · Zona ${d.zona} · ${d.calle}`
          : `Multa ${d.numero} · ${d.motivo}`,
      estado: d.estado,
      pagado
    };
  }

  confirmarPago(ref, metodo = 'tarjeta') {
    const now = this.ahora();
    const r = this.recibo(ref);
    if (r.tipo === 'multa') {
      if (r.datos.estado !== 'pendiente') return this.recibo(ref);
      this.db
        .prepare(`UPDATE infracciones SET estado = 'pagada', metodo = ?, pagado = ? WHERE id = ?`)
        .run(metodo, iso(now), r.datos.id);
      return this.recibo(ref);
    }
    const s = r.datos;
    if (s.estado !== 'pendiente') return r;
    if (s.extension_de) {
      const base = this.db.prepare(`SELECT * FROM sesiones WHERE id = ?`).get(s.extension_de);
      const vence = new Date(Date.parse(base.vence) + s.minutos * 60000);
      this.db.prepare(`UPDATE sesiones SET vence = ?, minutos = minutos + ? WHERE id = ?`)
        .run(iso(vence), s.minutos, base.id);
      this.db.prepare(`UPDATE sesiones SET estado = 'pagado', metodo = ?, pagado = ?, vence = ? WHERE id = ?`)
        .run(metodo, iso(now), iso(vence), s.id);
    } else {
      const vence = new Date(now.getTime() + s.minutos * 60000);
      this.db.prepare(`UPDATE sesiones SET estado = 'pagado', metodo = ?, pagado = ?, inicio = ?, vence = ? WHERE id = ?`)
        .run(metodo, iso(now), iso(now), iso(vence), s.id);
    }
    return this.recibo(ref);
  }

  cancelarPago(ref) {
    this.db.prepare(`UPDATE sesiones SET estado = 'fallido' WHERE id = ? AND estado = 'pendiente'`).run(ref);
    return this.orden(ref);
  }

  // ---------- Agente de control ----------
  registrarInfraccion({ placa, zona, calle, codigo, observacion, agente }) {
    const now = this.ahora();
    const s = sancion(codigo);
    if (!s) throw new ErrorSimert('Tipo de infracción no válido.');
    if (!ZONAS.some((z) => z.id === zona)) throw new ErrorSimert('Zona no válida.');
    const ev = evaluarVehiculo(this.ultimaSesion(placa), now);
    if (ev.estado === 'vigente' && codigo !== 'ALTERACION') {
      throw new ErrorSimert('Este vehículo tiene tiempo vigente pagado.');
    }
    if (ev.estado === 'gracia') {
      throw new ErrorSimert(`El vehículo está dentro de los ${GRACIA_MIN} min de gracia.`);
    }
    const yaHoy = this.db
      .prepare(`SELECT id FROM infracciones WHERE placa = ? AND estado != 'anulada' AND creado >= ?`)
      .get(placa, iso(new Date(now.getTime() - 60 * 60000)));
    if (yaHoy) throw new ErrorSimert('Ya se registró una infracción a esta placa en la última hora.');

    const multa = {
      id: id('M'),
      numero: this.siguienteNumero('INF', 'infracciones', 'numero'),
      placa,
      zona,
      calle: calle.trim(),
      codigo,
      motivo: s.motivo,
      multa: s.multa,
      medida: s.medida,
      minutos_retraso: ev.minutosRetraso,
      agente: agente.trim(),
      observacion: (observacion || '').trim() || null,
      estado: 'pendiente',
      creado: iso(now)
    };
    this.db
      .prepare(
        `INSERT INTO infracciones (id, numero, placa, zona, calle, codigo, motivo, multa, medida, minutos_retraso,
          agente, observacion, estado, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(...Object.values(multa));
    return multa;
  }

  infraccionesDelDia() {
    return this.db
      .prepare(`SELECT * FROM infracciones WHERE creado >= ? ORDER BY creado DESC`)
      .all(iso(inicioDelDia(this.ahora())));
  }

  // ---------- Municipio ----------
  resumen() {
    const now = this.ahora();
    const hoy = iso(inicioDelDia(now));
    const pagadas = this.db.prepare(`SELECT * FROM sesiones WHERE estado = 'pagado' AND pagado >= ?`).all(hoy);
    const multasHoy = this.db.prepare(`SELECT * FROM infracciones WHERE creado >= ?`).all(hoy);
    const multasPagadasHoy = this.db
      .prepare(`SELECT multa FROM infracciones WHERE estado = 'pagada' AND pagado >= ?`).all(hoy);
    const pendientes = this.db
      .prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(multa), 0) AS total FROM infracciones WHERE estado = 'pendiente'`)
      .get();
    const bases = this.db
      .prepare(`SELECT * FROM sesiones WHERE estado = 'pagado' AND extension_de IS NULL AND vence >= ?`)
      .all(iso(new Date(now.getTime() - GRACIA_MIN * 60000)));

    const porHora = Array.from({ length: 24 }, (_, h) => ({ hora: h, tiempo: 0, multas: 0 }));
    for (const s of pagadas) porHora[horaLocal(new Date(s.pagado))].tiempo += s.monto;
    for (const m of this.db.prepare(`SELECT * FROM infracciones WHERE estado = 'pagada' AND pagado >= ?`).all(hoy)) {
      porHora[horaLocal(new Date(m.pagado))].multas += m.multa;
    }

    const activos = bases.filter((s) => Date.parse(s.vence) > now.getTime());
    return {
      recaudadoTiempo: round2(pagadas.reduce((a, s) => a + s.monto, 0)),
      recaudadoMultas: round2(multasPagadasHoy.reduce((a, m) => a + m.multa, 0)),
      transacciones: pagadas.length,
      activos: activos.length,
      porVencer: activos.filter((s) => Date.parse(s.vence) - now.getTime() <= 15 * 60000).length,
      enGracia: bases.length - activos.length,
      infraccionesHoy: multasHoy.filter((m) => m.estado !== 'anulada').length,
      multasPendientes: pendientes.n,
      montoPendiente: round2(pendientes.total),
      zonas: ZONAS.map((z) => ({
        id: z.id,
        nombre: z.nombre,
        estado: estadoZona(z, now),
        activos: activos.filter((s) => s.zona === z.id).length,
        recaudado: round2(pagadas.filter((s) => s.zona === z.id).reduce((a, s) => a + s.monto, 0))
      })),
      porHora: porHora.filter((h) => h.hora >= 7).map((h) => ({ ...h, tiempo: round2(h.tiempo), multas: round2(h.multas) }))
    };
  }

  sesiones({ q = '', zona = '', estado = '' } = {}) {
    const now = this.ahora().getTime();
    const filas = this.db
      .prepare(`SELECT * FROM sesiones WHERE extension_de IS NULL AND estado != 'pendiente' ORDER BY creado DESC LIMIT 300`)
      .all();
    return filas
      .map((s) => ({ ...s, situacion: situacion(s, now) }))
      .filter((s) => !q || s.placa.includes(q.toUpperCase()) || s.recibo.includes(q.toUpperCase()))
      .filter((s) => !zona || s.zona === zona)
      .filter((s) => !estado || s.situacion === estado);
  }

  infracciones({ q = '', estado = '' } = {}) {
    return this.db
      .prepare(`SELECT * FROM infracciones ORDER BY creado DESC LIMIT 300`)
      .all()
      .filter((m) => !q || m.placa.includes(q.toUpperCase()) || m.numero.includes(q.toUpperCase()))
      .filter((m) => !estado || m.estado === estado);
  }

  anularInfraccion(ident) {
    const r = this.db.prepare(`UPDATE infracciones SET estado = 'anulada' WHERE id = ? AND estado = 'pendiente'`).run(ident);
    if (!r.changes) throw new ErrorSimert('Solo se pueden anular multas pendientes.');
    return this.recibo(ident).datos;
  }

  // ---------- Utilidades ----------
  siguienteNumero(prefijo, tabla, campo) {
    const now = this.ahora();
    const local = new Date(now.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
    const base = `${prefijo}-${local}-`;
    const n = this.db.prepare(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${campo} LIKE ?`).get(`${base}%`).n;
    return `${base}${String(n + 1).padStart(4, '0')}`;
  }

  /** Datos de ejemplo para que la demo no arranque vacía. */
  sembrar() {
    const real = this.ahora;
    const t0 = real().getTime();
    const en = (minAtras) => () => new Date(t0 - minAtras * 60000);
    const ejemplos = [
      ['LBA-1234', 'A', 'Bolívar', 60, 20],
      ['LBC-5521', 'A', '10 de Agosto', 90, 45],
      ['PCQ-0912', 'A', 'Sucre', 30, 38],
      ['LAD-7730', 'A', 'Azuay', 120, 170],
      ['GSL-4410', 'B', 'Av. Salvador Bustamante Celi', 60, 50],
      ['LBB-3008', 'A', 'Rocafuerte', 30, 15],
      ['LCE-2290', 'A', 'Colón', 60, 95]
    ];
    try {
      for (const [placa, zona, calle, minutos, hace] of ejemplos) {
        this.ahora = en(hace);
        // Se ignoran las reglas de horario al sembrar.
        const sesion = {
          id: id('S'), recibo: this.siguienteNumero('SIM', 'sesiones', 'recibo'), placa, zona, calle, minutos,
          monto: cotizar(minutos), estado: 'pendiente', extension_de: null, inicio: iso(this.ahora()), vence: null,
          creado: iso(this.ahora())
        };
        this.db.prepare(
          `INSERT INTO sesiones (id, recibo, placa, zona, calle, minutos, monto, estado, extension_de, inicio, vence, creado)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(...Object.values(sesion));
        this.confirmarPago(sesion.id, hace % 2 ? 'deuna' : 'tarjeta');
      }
      this.ahora = en(10);
      const m = this.registrarInfraccion({
        placa: 'LAD-7730', zona: 'A', calle: 'Azuay', codigo: 'RETRASO_31_60',
        observacion: 'Vehículo con tiempo vencido', agente: 'Agente 07'
      });
      this.ahora = en(5);
      this.registrarInfraccion({
        placa: 'PBX-6612', zona: 'A', calle: 'Mercadillo', codigo: 'SIN_TARJETA', observacion: null, agente: 'Agente 03'
      });
      this.ahora = en(2);
      this.confirmarPago(m.id, 'tarjeta');
    } finally {
      this.ahora = real;
    }
  }
}

function normalizar(texto) {
  return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^av\.?\s+/, '');
}

/** Número pseudoaleatorio estable entre 0 y 1 a partir de un texto. */
function azar(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

function situacion(s, now) {
  if (s.estado === 'fallido') return 'fallido';
  const restante = Date.parse(s.vence) - now;
  if (restante > 0) return 'vigente';
  if (restante > -GRACIA_MIN * 60000) return 'gracia';
  return 'vencido';
}
