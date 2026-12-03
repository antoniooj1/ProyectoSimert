import { DatabaseSync } from 'node:sqlite';
import {
  COMISION_PUNTO, DEMO_HORARIO, ESPACIOS_POR_CALLE, FRACCION_MIN, GRACIA_MIN, METODOS_PAGO, MODO_PAGO, ROTACION_MIN, SANCIONES, SBU, ZONAS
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
    // Columna agregada después: vendedor del punto SIMERT que cobró en efectivo.
    try {
      this.db.exec('ALTER TABLE sesiones ADD COLUMN vendedor TEXT');
    } catch {
      /* ya existe */
    }
    this.ahora = ahora;
    if (semilla && this.contar('sesiones') === 0) {
      this.sembrar();
      if (DEMO_HORARIO) this.sembrarDia();
    }
  }

  contar(tabla) {
    return this.db.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n;
  }

  // ---------- Configuración pública ----------
  config() {
    const now = this.ahora();
    return {
      fraccionMin: FRACCION_MIN,
      maxMin: Math.max(...ZONAS.map((z) => z.maxMin)),
      graciaMin: GRACIA_MIN,
      rotacionMin: ROTACION_MIN,
      sbu: SBU,
      metodosPago: METODOS_PAGO,
      comisionPunto: COMISION_PUNTO,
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

  /**
   * Tiempo que la placa lleva ocupando la zona sin haberse retirado.
   * Si volvió a pagar en la misma zona antes de que pasen ROTACION_MIN desde que terminó su tiempo,
   * se considera que nunca se fue: el tiempo se suma al máximo de la zona.
   */
  cadena(placa, zona, now = this.ahora()) {
    const previa = this.ultimaSesion(placa);
    if (!previa || previa.zona !== zona) return null;
    const vence = Date.parse(previa.vence);
    if (now.getTime() - vence > ROTACION_MIN * 60000) return null;
    const inicio = Date.parse(previa.inicio);
    const hasta = Math.max(vence, now.getTime());
    return { previa, inicio, vence, usados: Math.round((hasta - inicio) / 60000) };
  }

  /** Compra de tiempo o ampliación de una sesión vigente / en gracia. */
  estacionar({ placa, zona, calle, minutos }) {
    const now = this.ahora();
    const z = ZONAS.find((x) => x.id === zona);
    if (!z) throw new ErrorSimert('Zona no válida.');
    if (minutos % FRACCION_MIN !== 0 || minutos < FRACCION_MIN || minutos > z.maxMin) {
      throw new ErrorSimert(`En la Zona ${z.id} puedes pagar de ${FRACCION_MIN} a ${z.maxMin} minutos, en fracciones de ${FRACCION_MIN}.`);
    }
    const ez = estadoZona(z, now);
    if (!ez.abierta) {
      throw new ErrorSimert(`La ${z.nombre} no está en horario de cobro (${z.horarioTexto}). Puedes estacionar sin pagar.`);
    }

    const previa = this.ultimaSesion(placa);
    const ev = evaluarVehiculo(previa, now);
    const vigenteOGracia = previa && (ev.estado === 'vigente' || ev.estado === 'gracia');
    if (vigenteOGracia && previa.zona !== zona) {
      throw new ErrorSimert(`Este vehículo ya tiene tiempo vigente en la Zona ${previa.zona}.`);
    }

    // Rotación: el tiempo máximo cuenta desde que llegó, aunque haya pagado varias veces.
    const c = this.cadena(placa, zona, now);
    const usados = c ? c.usados : 0;
    if (usados + minutos > z.maxMin) {
      const libre = Math.max(0, z.maxMin - usados);
      if (libre >= FRACCION_MIN) {
        throw new ErrorSimert(`El máximo en la Zona ${z.id} es de ${horas(z.maxMin)}: solo puedes añadir ${libre} min más.`);
      }
      const vuelve = new Date((c ? c.vence : now.getTime()) + ROTACION_MIN * 60000);
      throw new ErrorSimert(
        `Ya usaste las ${horas(z.maxMin)} permitidas en la Zona ${z.id}. Debes mover el vehículo para que otros puedan estacionar. ` +
          `Esta placa podrá volver a pagar en esta zona desde las ${horaTexto(vuelve)}.`
      );
    }

    const amplia = Boolean(vigenteOGracia);
    const desde = amplia ? new Date(previa.vence) : now;
    const quedanServicio = ez.minutosParaCierre - Math.max(0, Math.round((desde - now) / 60000));
    if (minutos - FRACCION_MIN >= quedanServicio) {
      const max = Math.ceil(quedanServicio / FRACCION_MIN) * FRACCION_MIN;
      throw new ErrorSimert(`El cobro termina a las ${ez.cierra}: no necesitas más de ${max} min.`);
    }

    const sesion = {
      id: id('S'),
      recibo: this.siguienteNumero('SIM', 'sesiones', 'recibo'),
      placa,
      zona,
      calle: calle.trim(),
      minutos,
      monto: cotizar(minutos, z.tarifaHora),
      estado: 'pendiente',
      extension_de: amplia ? previa.id : null,
      inicio: iso(c ? new Date(c.inicio) : now),
      vence: null,
      creado: iso(now)
    };
    this.db
      .prepare(
        `INSERT INTO sesiones (id, recibo, placa, zona, calle, minutos, monto, estado, extension_de, inicio, vence, creado)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(...Object.values(sesion));
    return { sesion, ampliacion: amplia, checkoutUrl: `/pago/${sesion.id}` };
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
    const z = ultima ? ZONAS.find((x) => x.id === ultima.zona) : null;
    const c = ultima ? this.cadena(placa, ultima.zona, now) : null;
    const usados = c ? c.usados : 0;
    const maxZona = z?.maxMin ?? 0;
    return {
      placa,
      ...ev,
      sesion: ev.estado === 'sin_pago' ? null : ultima,
      maxMinZona: maxZona,
      minutosEnZona: usados,
      // Solo se puede ampliar en fracciones completas dentro del máximo de la zona.
      minutosDisponibles: ev.estado === 'vigente' || ev.estado === 'gracia' ? Math.max(0, maxZona - usados) : 0,
      vuelveDesde: c && usados >= maxZona ? new Date(c.vence + ROTACION_MIN * 60000).toISOString() : null,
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
        const ocupados = Math.min(espacios, Math.max(pagados, simulados));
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
      // Si es continuación (volvió a pagar sin retirarse), se conserva la hora en que llegó.
      const inicio = s.inicio && Date.parse(s.inicio) < Date.parse(s.creado) ? s.inicio : iso(now);
      this.db.prepare(`UPDATE sesiones SET estado = 'pagado', metodo = ?, pagado = ?, inicio = ?, vence = ? WHERE id = ?`)
        .run(metodo, iso(now), inicio, iso(vence), s.id);
    }
    return this.recibo(ref);
  }

  cancelarPago(ref) {
    this.db.prepare(`UPDATE sesiones SET estado = 'fallido' WHERE id = ? AND estado = 'pendiente'`).run(ref);
    return this.orden(ref);
  }

  // ---------- Punto SIMERT (cobro en efectivo) ----------
  ventaPunto({ placa, zona, calle, minutos, vendedor }) {
    const { sesion } = this.estacionar({ placa, zona, calle, minutos });
    this.db.prepare(`UPDATE sesiones SET vendedor = ? WHERE id = ?`).run(vendedor.trim(), sesion.id);
    return this.confirmarPago(sesion.id, 'efectivo');
  }

  ventasPunto(vendedor) {
    const hoy = iso(inicioDelDia(this.ahora()));
    const ventas = this.db
      .prepare(`SELECT * FROM sesiones WHERE estado = 'pagado' AND metodo = 'efectivo' AND vendedor = ? AND pagado >= ? ORDER BY pagado DESC`)
      .all(vendedor.trim(), hoy);
    const total = round2(ventas.reduce((a, v) => a + v.monto, 0));
    return { vendedor: vendedor.trim(), ventas, total, comision: round2(total * COMISION_PUNTO), porcentaje: COMISION_PUNTO };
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
    const porMetodo = {};
    for (const p of pagadas) porMetodo[p.metodo || 'otro'] = round2((porMetodo[p.metodo || 'otro'] ?? 0) + p.monto);
    return {
      porMetodo,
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

  /**
   * Modo demo: simula un día de operación desde las 08:00 (pagos, métodos de pago e infracciones)
   * para que el panel municipal muestre cifras realistas. Todo queda marcado como demostración.
   */
  sembrarDia() {
    const now = this.ahora();
    const r = generador(20261203);
    let desde = new Date(inicioDelDia(now).getTime() + 8 * 3600000);
    if (desde > now - 2 * 3600000) desde = new Date(now.getTime() - 6 * 3600000);
    const fechaNum = new Date(now.getTime() - 5 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
    let nSes = this.contar('sesiones');
    let nInf = this.contar('infracciones');
    const insS = this.db.prepare(
      `INSERT INTO sesiones (id, recibo, placa, zona, calle, minutos, monto, estado, metodo, extension_de, inicio, vence, creado, pagado, vendedor)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pagado', ?, NULL, ?, ?, ?, ?, ?)`
    );
    const insI = this.db.prepare(
      `INSERT INTO infracciones (id, numero, placa, zona, calle, codigo, motivo, multa, medida, minutos_retraso, agente, observacion, estado, metodo, creado, pagado)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`
    );
    const puntos = ['Punto Plaza San Sebastián', 'Tienda Don Lucho', 'Punto Mercado Centro Comercial', 'Bazar La Esquina'];
    this.db.exec('BEGIN');
    try {
      for (let t = desde.getTime(); t < now.getTime(); t += 60000) {
        const h = (new Date(t).getUTCHours() + 24 - 5) % 24;
        const pico = h >= 10 && h < 13 ? 1.5 : h >= 15 && h < 18 ? 1.3 : h >= 13 && h < 15 ? 0.8 : 1;
        const porMinuto = 2.6 * pico; // unas 160 transacciones por hora en la ciudad
        let k = Math.floor(porMinuto) + (r() < porMinuto % 1 ? 1 : 0);
        while (k-- > 0) {
          const z = r() < 0.82 ? ZONAS[0] : ZONAS[1];
          const minutos = elegir(r, z.id === 'A' ? [[30, 3], [45, 2], [60, 4], [90, 2], [120, 1]] : [[60, 3], [120, 3], [180, 2]]);
          const metodo = elegir(r, [['ahorita', 45], ['efectivo', 24], ['deuna', 16], ['tarjeta', 10], ['transferencia', 5]]);
          const pagado = new Date(t + Math.floor(r() * 60000));
          const calle = z.calles[Math.floor(r() * z.calles.length)];
          nSes += 1;
          insS.run(
            id('S'), `SIM-${fechaNum}-${String(nSes).padStart(4, '0')}`, placaAzar(r), z.id, calle, minutos,
            cotizar(minutos, z.tarifaHora), metodo, iso(pagado), iso(new Date(pagado.getTime() + minutos * 60000)),
            iso(pagado), iso(pagado), metodo === 'efectivo' ? puntos[Math.floor(r() * puntos.length)] : null
          );
          if (r() < 0.035 && pagado < now - 90 * 60000) {
            const s = elegir(r, [[SANCIONES[2], 5], [SANCIONES[3], 3], [SANCIONES[4], 2], [SANCIONES[0], 3], [SANCIONES[5], 1]]);
            const creado = new Date(pagado.getTime() + (minutos + (s.desde ?? 30) + 5) * 60000);
            if (creado > now) continue;
            const pagada = r() < 0.45;
            nInf += 1;
            insI.run(
              id('M'), `INF-${fechaNum}-${String(nInf).padStart(4, '0')}`, placaAzar(r), z.id, calle, s.codigo, s.motivo,
              s.multa, s.medida, s.desde ?? null, `Agente ${String(1 + Math.floor(r() * 20)).padStart(2, '0')}`,
              pagada ? 'pagada' : 'pendiente', pagada ? 'ahorita' : null, iso(creado),
              pagada ? iso(new Date(Math.min(now.getTime(), creado.getTime() + 40 * 60000))) : null
            );
          }
        }
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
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
          monto: cotizar(minutos, ZONAS.find((x) => x.id === zona).tarifaHora), estado: 'pendiente', extension_de: null, inicio: iso(this.ahora()), vence: null,
          creado: iso(this.ahora())
        };
        this.db.prepare(
          `INSERT INTO sesiones (id, recibo, placa, zona, calle, minutos, monto, estado, extension_de, inicio, vence, creado)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(...Object.values(sesion));
        const metodo = ['ahorita', 'ahorita', 'deuna', 'tarjeta', 'efectivo'][hace % 5];
        if (metodo === 'efectivo') this.db.prepare(`UPDATE sesiones SET vendedor = 'Punto Plaza San Sebastián' WHERE id = ?`).run(sesion.id);
        this.confirmarPago(sesion.id, metodo);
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

function horas(min) {
  return min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} horas`;
}

function horaTexto(fecha) {
  return new Intl.DateTimeFormat('es-EC', { timeZone: 'America/Guayaquil', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(fecha);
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

const LETRAS = 'ABCDEFGHJKLMNPRSTUVWXYZ';

function placaAzar(r) {
  const l = () => LETRAS[Math.floor(r() * LETRAS.length)];
  return `L${l()}${l()}-${String(Math.floor(r() * 9000) + 1000)}`;
}

/** Generador pseudoaleatorio con semilla, para que la demo sea igual cada vez. */
function generador(semilla) {
  let x = semilla >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

function elegir(r, pares) {
  const t = r() * pares.reduce((a, [, p]) => a + p, 0);
  let acc = 0;
  for (const [v, p] of pares) if ((acc += p) >= t) return v;
  return pares[pares.length - 1][0];
}

function situacion(s, now) {
  if (s.estado === 'fallido') return 'fallido';
  const restante = Date.parse(s.vence) - now;
  if (restante > 0) return 'vigente';
  if (restante > -GRACIA_MIN * 60000) return 'gracia';
  return 'vencido';
}
