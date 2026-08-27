import { DatePipe } from '@angular/common';
import { Component, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ParkingSession } from '../../models/parking';
import { ParkingService } from '../../services/parking.service';
import { ReceiptService } from '../../services/receipt.service';

@Component({
  selector: 'app-receipt-page',
  imports: [DatePipe, RouterLink],
  templateUrl: './receipt-page.html',
  styleUrl: './receipt-page.scss'
})
export class ReceiptPage implements OnInit {
  session = signal<ParkingSession | null>(null);
  error = signal('');
  notice = signal('');

  constructor(
    private readonly route: ActivatedRoute,
    readonly parking: ParkingService,
    readonly receipts: ReceiptService
  ) {}

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') || '';
    const local = this.parking.localById(id);
    if (local) this.session.set(local);
    this.parking.getSession(id).subscribe({
      next: (res) => this.session.set(res.session),
      error: () => {
        if (!this.session()) this.error.set('Receipt not found.');
      }
    });
  }

  download(): void {
    const s = this.session();
    if (s) this.receipts.downloadPdf(s);
  }

  async share(): Promise<void> {
    const s = this.session();
    if (!s) return;
    try {
      const result = await this.receipts.share(s);
      this.notice.set(result === 'copied' ? 'Receipt link copied.' : 'Receipt shared.');
    } catch {
      this.notice.set('Sharing cancelled.');
    }
  }
}
