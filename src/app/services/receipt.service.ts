import { Injectable } from '@angular/core';
import { ParkingSession } from '../models/parking';

@Injectable({ providedIn: 'root' })
export class ReceiptService {
  formatMoney(session: ParkingSession): string {
    return session.currency === 'ZWG'
      ? `ZiG ${session.amount.toFixed(2)}`
      : `USD ${session.amount.toFixed(2)}`;
  }

  shareText(session: ParkingSession): string {
    return [
      'City of Harare · Prepaid Parking Receipt',
      `Receipt ${session.receiptNumber}`,
      `Vehicle ${session.vehicleReg}`,
      `${session.hours} hour${session.hours === 1 ? '' : 's'} · ${this.formatMoney(session)}`,
      session.expiresAt ? `Valid until ${new Date(session.expiresAt).toLocaleString()}` : '',
      `View: ${this.receiptUrl(session)}`
    ]
      .filter(Boolean)
      .join('\n');
  }

  receiptUrl(session: ParkingSession): string {
    return `${window.location.origin}/receipt/${encodeURIComponent(session.id)}`;
  }

  async share(session: ParkingSession): Promise<'shared' | 'copied'> {
    const url = this.receiptUrl(session);
    const text = this.shareText(session);
    if (navigator.share) {
      await navigator.share({ title: 'Harare parking receipt', text, url });
      return 'shared';
    }
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return 'copied';
  }

  downloadPdf(session: ParkingSession): void {
    const printWindow = window.open('', '_blank', 'noopener,width=720,height=900');
    if (!printWindow) {
      window.print();
      return;
    }
    printWindow.document.write(this.htmlDocument(session));
    printWindow.document.close();
    printWindow.focus();
    printWindow.onload = () => printWindow.print();
  }

  htmlDocument(session: ParkingSession): string {
    const paid = session.paidAt ? new Date(session.paidAt).toLocaleString() : '—';
    const expires = session.expiresAt ? new Date(session.expiresAt).toLocaleString() : '—';
    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${session.receiptNumber}</title>
  <style>
    body { font-family: Georgia, serif; background: #f6f4ef; color: #111; margin: 0; padding: 32px; }
    .ticket { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid #e5d36a; padding: 32px; }
    .logo { width: 120px; background: #000; border-radius: 12px; display: block; margin-bottom: 16px; }
    h1 { font-size: 22px; letter-spacing: 0.16em; text-transform: uppercase; margin: 0; }
    .muted { color: #5b6b63; font-size: 13px; }
    .row { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px dashed #e5d36a; }
    .amount { font-size: 28px; font-weight: 700; margin: 18px 0; }
    @media print { body { background: white; } }
  </style>
</head>
<body>
  <div class="ticket">
    <img class="logo" src="${window.location.origin}/logo.png" alt="City Parking" />
    <p class="muted">City of Harare · City Parking</p>
    <h1>Prepaid parking receipt</h1>
    <p class="amount">${this.formatMoney(session)}</p>
    <div class="row"><span>Receipt</span><strong>${session.receiptNumber}</strong></div>
    <div class="row"><span>Vehicle</span><strong>${session.vehicleReg}</strong></div>
    <div class="row"><span>Duration</span><strong>${session.hours} hour${session.hours === 1 ? '' : 's'}</strong></div>
    <div class="row"><span>Paid</span><strong>${paid}</strong></div>
    <div class="row"><span>Valid until</span><strong>${expires}</strong></div>
    <div class="row"><span>Payment ref</span><strong>${session.correlator || session.clientReference}</strong></div>
    <p class="muted" style="margin-top:24px">Display this receipt on your dashboard. Powered by ClicknPay.</p>
  </div>
</body>
</html>`;
  }
}
