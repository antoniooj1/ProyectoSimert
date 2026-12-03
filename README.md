# SIMERT Loja · Estacionamiento digital

Prototipo para digitalizar el **Sistema Municipal de Estacionamiento Rotativo Tarifado (SIMERT)** de Loja: sin tarjetas de papel, con pago desde el celular y control por placa.

## Módulos

| Ruta | Para quién | Qué hace |
|---|---|---|
| `/` | Conductor | Estacionamiento activo con cuenta regresiva, pago en 3 pasos, vehículos guardados, calles con más espacio y mapa |
| `/mi-tiempo` | Conductor | Cuenta regresiva, **aviso 10 min antes**, **ampliar sin volver al carro**, cómo llegar al carro, historial |
| `/espacios` | Conductor | Espacios libres estimados por calle, con semáforo y enlace "Ir" a Google Maps |
| `/multas` | Conductor | Consulta y pago de multas por placa |
| `/recibo/:id` | Todos | Comprobante con **QR** verificable, compartir e imprimir/PDF |
| `/agente` | Agente de control | Verifica una placa (vigente / gracia / vencido / sin pago), sugiere la sanción y registra la boleta |
| `/municipio` | Municipio (UMTT-L) | Recaudación del día, ingresos por hora, ocupación por zona, calles más llenas, tablas, anular multas, CSV |
| `/proyecto` | Presentación | Problema, solución por actor, flujo, implementación por fases y requisitos |

La app se puede **instalar en el celular** (Agregar a pantalla de inicio): tiene manifest e íconos.

PIN de la demo: agente `agente2026`, Municipio `simert2026` (cámbialos con `SIMERT_PIN_AGENTE` y `SIMERT_PIN_ADMIN`).

## Reglas implementadas

Tomadas de [loja.gob.ec/contenido/simert](https://www.loja.gob.ec/contenido/simert):

- **Zona A** (Centro y Terminal Terrestre): lun a vie 08:00–19:00, sáb 09:00–13:00.
- **Zona B** (Complejo Ferial, temporal): todos los días 09:00–24:00.
- Máximo **3 horas continuas** y **15 minutos de gracia**.
- Sanciones: sin tarjeta/pago $10 · alteración $10 · retraso 16–30 min $3 · 31–60 min $5 + inmovilización · 61–120 min $10 + inmovilización · 121 min o más $40 + grúa.

**Por confirmar con la UMTT-L:**
- La tarifa por fracción no está publicada. Se usa **$0.50 cada 30 min** (90 min = $1.50 y 3 h = $3.00, igual que las tarjetas actuales); se cambia con `SIMERT_TARIFA_30MIN`.
- Los polígonos de las zonas en el mapa son **aproximados**; reemplazarlos en `server/config.mjs` por el GeoJSON oficial.
- Los espacios por calle (`ESPACIOS_POR_CALLE`) son **estimados**. En `npm run demo` la ocupación se simula; con `npm start` se calcula con los pagos activos.

## Tecnología

- **Front-end:** Angular 20 (componentes standalone y signals), Leaflet + OpenStreetMap para el mapa, `qrcode` para el comprobante.
- **Back-end:** Express 5, validación con Zod, base de datos SQLite integrada en Node 22 (`node:sqlite`, sin dependencias nativas).
- **Pagos:** pasarela **simulada** (`/pago/:ref`). Para producción se conecta una pasarela ecuatoriana (Payphone, Kushki o DeUna) en `confirmarPago` mediante webhook.

## Ejecutar en local

Requiere Node 22.13 o superior.

```bash
npm install
npm start          # API en http://localhost:3000 (crea server/simert.db con datos de ejemplo)
npm run demo       # igual, pero con las zonas siempre en horario de cobro (para presentar)
npm run dev        # en otra terminal: Angular en http://localhost:4200
npm run test:server
```

## Producción

```bash
npm run build && npm start   # Express sirve el Angular compilado y el API en PORT
```

`render.yaml` y `Dockerfile` están listos. En el plan gratuito de Render el disco se borra en cada despliegue: para datos reales, montar un disco persistente y apuntar `SIMERT_DB` a él, o migrar a PostgreSQL.

## Próximos pasos para producción

1. Pasarela de pago real y facturación electrónica del SRI.
2. Cuentas de usuario para agentes y funcionarios (en lugar del PIN).
3. Notificación por WhatsApp/SMS 10 minutos antes de que venza el tiempo.
4. Integración con la base de placas de la ANT y con el sistema de recaudación municipal.
