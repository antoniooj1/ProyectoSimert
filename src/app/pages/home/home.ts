import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PayCurrency } from '../../models/parking';
import { ParkingService } from '../../services/parking.service';

@Component({
  selector: 'app-home',
  imports: [FormsModule, RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home {
  vehicleReg = '';
  hours = signal(2);
  currency = signal<PayCurrency>('USD');
  paying = signal(false);
  error = signal('');
  readonly hourOptions = [1, 2, 3, 4, 6, 8];

  readonly rate = computed(() => this.parking.hourlyRate(this.currency()));
  readonly total = computed(() => this.parking.quote(this.hours(), this.currency()));

  constructor(readonly parking: ParkingService) {}

  money(amount: number): string {
    return this.currency() === 'ZWG' ? `ZiG ${amount.toFixed(2)}` : `USD ${amount.toFixed(2)}`;
  }

  pay(): void {
    this.error.set('');
    const plate = this.vehicleReg.trim();
    if (plate.length < 5) {
      this.error.set('Enter your vehicle registration to continue.');
      return;
    }
    this.paying.set(true);
    this.parking.createOrder(plate, this.hours(), this.currency()).subscribe({
      next: (res) => {
        window.location.href = res.paymeURL;
      },
      error: (err) => {
        this.paying.set(false);
        this.error.set(err.error?.error || 'Could not start payment. Try again.');
      }
    });
  }
}
