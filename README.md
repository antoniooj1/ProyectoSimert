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

| `/punto` | Tiendas y vendedores | **Punto SIMERT**: cobran en efectivo, registran el pago con la placa y ven su comisión (PIN `punto2026`) |
| `/letreros` | Municipio | Letreros imprimibles con **QR por cuadra**: el conductor escanea y paga sin descargar nada |

La app se puede **instalar en el celular** (Agregar a pantalla de inicio): tiene manifest e íconos.

PIN de la demo: agente `agente2026`, Municipio `simert2026` (cámbialos con `SIMERT_PIN_AGENTE` y `SIMERT_PIN_ADMIN`).

## Reglas implementadas

| | Zona A (alta rotación) | Zona B |
|---|---|---|
| Horario | Lun a vie 08:00–19:00 · Sáb 09:00–13:00 | Todos los días 09:00–24:00 |
| Tarifa | $0,50 la hora | $0,25 la hora |
| Tiempo máximo | 2 horas | 3 horas |

- Se paga por **fracciones de 15 minutos** y hay **15 minutos de gracia** al vencer.
- **Rotación:** al cumplir el máximo de la zona el vehículo debe retirarse. Si la misma placa vuelve a pagar en esa zona antes de 60 minutos (`SIMERT_ROTACION_MIN`), cuenta como el mismo estacionamiento y la app lo rechaza. Así nadie ocupa un espacio todo el día.
- **Sanciones en % del salario básico** (`SIMERT_SBU`, por defecto $482): sin pago 3%, alteración 3%, exceso 16–30 min 1%, 31–60 min 1,5%, 61–120 min 3%, 121–180 min 6%, más de 180 min 12% más inmovilización o grúa.
- **Pagos:** Ahorita (Banco de Loja), DeUna, tarjeta y transferencia.

Fuentes: loja.gob.ec/contenido/simert, Reforma 001-2014 (Art. 7 y 33) y lo informado sobre la Ordenanza 050-2022 y su reforma de 2026. **Confirmar con la UMTT-L**: el PDF publicado de la Ordenanza 050-2022 está escaneado.

**Por confirmar:**
- El trazado de las calles (`server/calles-geo.json`) viene de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL). Los límites de zona se trazaron con las calles que la ordenanza menciona como límites.
- Los espacios por calle (`ESPACIOS_POR_CALLE`) son **estimados**. En `npm run demo` la ocupación se simula; con `npm start` se calcula con los pagos activos.

## Tecnología

- **Front-end:** Angular 20 (componentes standalone y signals), Leaflet + OpenStreetMap para el mapa, `qrcode` para el comprobante.
- **Back-end:** Express 5, validación con Zod, base de datos SQLite integrada en Node 22 (`node:sqlite`, sin dependencias nativas).
- **Pagos:** pasarela **simulada** (`/pago/:ref`). Para producción: convenio de recaudación con Banco de Loja (Ahorita) y una pasarela para DeUna y tarjetas, conectados en `confirmarPago` mediante webhook.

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
