import { DatePipe } from '@angular/common';
import { Component, OnDestroy, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ParkingSession } from '../../models/parking';
import { ParkingService } from '../../services/parking.service';

@Component({
  selector: 'app-monitor',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './monitor.html',
  styleUrl: './monitor.scss'
})
export class Monitor implements OnDestroy {
  plate = '';
  error = signal('');
  loading = signal(false);
  session = signal<ParkingSession | null>(null);
  now = signal(Date.now());
  private timer = window.setInterval(() => this.now.set(Date.now()), 1000);

  remaining = computed(() => {
    const s = this.session();
    return s ? this.parking.remainingMs(s, this.now()) : 0;
  });

  clock = computed(() => formatClock(this.remaining()));

  constructor(readonly parking: ParkingService) {}

  ngOnDestroy(): void {
    clearInterval(this.timer);
  }

  lookup(): void {
    this.error.set('');
    const plate = this.plate.trim();
    if (!plate) {
      this.error.set('Enter a vehicle registration.');
      return;
    }
    this.loading.set(true);
    this.parking.getSession(plate).subscribe({
      next: (res) => {
        this.session.set(res.session);
        this.loading.set(false);
      },
      error: (err) => {
        const local = this.parking.localByPlate(plate)[0];
        this.loading.set(false);
        if (local) {
          this.session.set(local);
          return;
        }
        this.session.set(null);
        this.error.set(err.error?.error || 'No parking record found.');
      }
    });
  }
}

export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}
