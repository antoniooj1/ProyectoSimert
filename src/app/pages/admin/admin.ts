import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ParkingSession } from '../../models/parking';
import { AdminStats, ParkingService } from '../../services/parking.service';
import { formatClock } from '../monitor/monitor';

@Component({
  selector: 'app-admin',
  imports: [FormsModule, RouterLink, DatePipe, DecimalPipe],
  templateUrl: './admin.html',
  styleUrl: './admin.scss'
})
export class Admin implements OnInit, OnDestroy {
  unlocked = signal(sessionStorage.getItem('hcp.admin') === '1');
  pin = '';
  pinError = signal('');
  q = '';
  currency = '';
  timeLeft = 'active';
  minAmount: number | null = null;
  maxAmount: number | null = null;
  sessions = signal<ParkingSession[]>([]);
  stats = signal<AdminStats>({ vehicles: 0, active: 0, expiring: 0, usd: 0, zwg: 0 });
  now = signal(Date.now());
  private clock = window.setInterval(() => this.now.set(Date.now()), 1000);
  private refreshTimer = 0;

  constructor(private readonly parking: ParkingService) {}

  ngOnInit(): void {
    if (this.unlocked()) this.load();
    this.refreshTimer = window.setInterval(() => this.load(), 15000);
  }

  ngOnDestroy(): void {
    clearInterval(this.clock);
    clearInterval(this.refreshTimer);
  }

  unlock(): void {
    if (this.pin.trim().toLowerCase() === 'citypark') {
      sessionStorage.setItem('hcp.admin', '1');
      this.unlocked.set(true);
      this.load();
      return;
    }
    this.pinError.set('Wrong PIN.');
  }

  load(): void {
    if (!this.unlocked()) return;
    this.parking
      .listSessions({
        q: this.q,
        currency: this.currency,
        timeLeft: this.timeLeft,
        minAmount: this.minAmount,
        maxAmount: this.maxAmount
      })
      .subscribe({
        next: (res) => {
          this.sessions.set(res.sessions);
          this.stats.set(res.stats);
        }
      });
  }

  remaining(session: ParkingSession): string {
    return formatClock(this.parking.remainingMs(session, this.now()));
  }

  money(session: ParkingSession): string {
    return `${session.currency === 'ZWG' ? 'ZiG' : 'USD'} ${session.amount.toFixed(2)}`;
  }
}
