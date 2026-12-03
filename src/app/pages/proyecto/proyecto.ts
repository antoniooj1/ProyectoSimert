import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icono } from '../../components/icono';

/** Presentación de la propuesta para el GAD Municipal de Loja. */
@Component({
  selector: 'app-proyecto',
  imports: [RouterLink, Icono],
  templateUrl: './proyecto.html'
})
export class Proyecto {
  readonly problemas = [
    { icono: 'multa', titulo: 'Tarjetas de papel', texto: 'Hay que comprarlas en puntos de venta, llevar sencillo y llenarlas a mano. Se pierden, se mojan y se pueden alterar.' },
    { icono: 'reloj', titulo: 'Multas por olvido', texto: 'El conductor no tiene cómo saber cuándo vence su tiempo ni forma de ampliarlo sin volver al vehículo.' },
    { icono: 'carro', titulo: 'Espacios ocupados todo el día', texto: 'Con tarjetas es fácil seguir colocando una nueva: el mismo vehículo ocupa el espacio horas y no hay rotación.' },
    { icono: 'escudo', titulo: 'Control manual', texto: 'Los agentes revisan tarjeta por tarjeta en el parabrisas y registran las infracciones en papel.' },
    { icono: 'grafico', titulo: 'Sin datos en tiempo real', texto: 'El Municipio conoce la recaudación días después y no sabe qué calles están saturadas ni a qué hora.' }
  ];

  readonly actores = [
    {
      icono: 'carro', titulo: 'Conductor',
      puntos: ['Paga en segundos con Ahorita del Banco de Loja, DeUna, tarjeta o transferencia', 'Aviso 10 minutos antes de que venza', 'Amplía el tiempo sin volver al carro', 'Ve qué calles tienen espacio libre', 'Consulta y paga multas en línea', 'Comprobante digital con QR'],
      ruta: '/', boton: 'Probar como conductor'
    },
    {
      icono: 'escudo', titulo: 'Agente de control',
      puntos: ['Verifica cualquier vehículo solo con la placa', 'Semáforo: vigente, en gracia, vencido o sin pago', 'La app calcula la sanción según el retraso', 'Boleta digital con número, hora y lugar', 'Funciona en el celular, sin equipos extra'],
      ruta: '/agente', boton: 'Probar como agente'
    },
    {
      icono: 'edificio', titulo: 'Municipio',
      puntos: ['Rotación garantizada: la app no deja pagar más del tiempo máximo en la misma zona',
        'Recaudación al minuto por zona y por hora', 'Ocupación por calle para planificar', 'Control de multas pendientes, pagadas y anuladas', 'Reportes exportables para contabilidad', 'Menos efectivo y menos puntos de venta que administrar'],
      ruta: '/municipio', boton: 'Ver el panel municipal'
    }
  ];

  /** Lo que diferencia esta propuesta de una app tradicional de estacionamiento. */
  readonly diferencias = [
    { icono: 'qr', titulo: 'Sin descargar ninguna app', texto: 'Cada cuadra tiene un letrero con QR. Se escanea con la cámara y se paga en la web con la calle ya puesta. Ideal para turistas, adultos mayores y quien tiene poco espacio en el celular.' },
    { icono: 'dinero', titulo: 'Puntos SIMERT en efectivo', texto: 'Tiendas y vendedores de tarjetas cobran en efectivo y registran el pago con la placa, ganando una comisión. Nadie pierde su trabajo y quien no tiene banco también puede pagar.' },
    { icono: 'celular', titulo: 'Paga como paga Loja', texto: 'Ahorita del Banco de Loja como primera opción, además de DeUna, tarjeta y transferencia. Sin recargas de saldo previas: se paga solo lo que se usa.' },
    { icono: 'carro', titulo: 'Rotación real', texto: 'La plataforma no permite pagar más del máximo de la zona en el mismo lugar. Los espacios vuelven a estar disponibles y el centro deja de estar ocupado todo el día.' },
    { icono: 'mapa', titulo: 'Espacios libres por calle', texto: 'El conductor ve qué calles tienen lugar antes de salir. Menos vueltas, menos tráfico y menos contaminación en el centro.' },
    { icono: 'grafico', titulo: 'El Municipio ve todo en vivo', texto: 'Recaudación por hora, zona y medio de pago; calles más llenas; multas pendientes. Reportes exportables y reglas que se ajustan sin reprogramar.' }
  ];

  readonly fases = [
    { titulo: 'Piloto en la Zona A', texto: 'Pago digital y verificación por placa conviviendo con las tarjetas actuales. Capacitación de agentes.' },
    { titulo: 'Integración', texto: 'Pasarela de pago local, facturación electrónica del SRI y conexión con el sistema de recaudación municipal.' },
    { titulo: 'Toda la ciudad', texto: 'Zona B y nuevas zonas, avisos por WhatsApp y, si se decide, sensores de ocupación en las calles de mayor demanda.' }
  ];

  readonly requisitos = [
    'Inventario oficial de espacios por calle y mapa de zonas (UMTT-L)',
    'Tarifa vigente por fracción y ordenanza actualizada',
    'Convenio de recaudación con Banco de Loja (Ahorita) y una pasarela para DeUna y tarjetas',
    'Celulares institucionales para los agentes de control'
  ];
}
