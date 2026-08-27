import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ParkingSession } from '../../models/parking';
import { ParkingService } from '../../services/parking.service';

@Component({
  selector: 'app-pay-return',
  imports: [RouterLink],
  templateUrl: './pay-return.html',
  styleUrl: './pay-return.scss'
})
export class PayReturn implements OnInit, OnDestroy {
  status = signal<'checking' | 'paid' | 'pending' | 'failed'>('checking');
  session = signal<ParkingSession | null>(null);
  error = signal('');
  private attempts = 0;
  private timer: number | null = null;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly parking: ParkingService
  ) {}

  ngOnInit(): void {
    const ref = this.route.snapshot.paramMap.get('ref') || this.parking.pendingRef() || '';
    if (!ref) {
      this.status.set('failed');
      this.error.set('Missing payment reference.');
      return;
    }
    this.poll(ref);
  }

  ngOnDestroy(): void {
    if (this.timer) window.clearTimeout(this.timer);
  }

  private poll(ref: string): void {
    this.parking.checkStatus(ref).subscribe({
      next: (res) => {
        this.session.set(res.session);
        if (res.session.status === 'paid' || res.session.status === 'expired') {
          this.parking.clearPending();
          this.status.set('paid');
          return;
        }
        if (res.session.status === 'failed' || this.isFailed(res.gatewayStatus)) {
          this.status.set('failed');
          this.error.set('Payment was not completed.');
          return;
        }
        this.retry(ref);
      },
      error: (err) => {
        this.error.set(err.error?.error || 'Could not confirm payment yet.');
        this.retry(ref);
      }
    });
  }

  private retry(ref: string): void {
    this.attempts += 1;
    if (this.attempts > 8) {
      this.status.set('pending');
      return;
    }
    this.status.set('checking');
    this.timer = window.setTimeout(() => this.poll(ref), 2500);
  }

  private isFailed(gatewayStatus: string): boolean {
    return ['FAILED', 'FAILURE', 'CANCELLED', 'CANCELED'].includes(gatewayStatus.toUpperCase());
  }
}
