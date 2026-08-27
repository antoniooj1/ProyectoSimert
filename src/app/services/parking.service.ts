import { Injectable, computed, signal } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CreateOrderResponse,
  ParkingSession,
  PayCurrency,
  StatusResponse
} from '../models/parking';

const LOCAL_KEY = 'hcp.sessions';
const PENDING_KEY = 'hcp.pending';

@Injectable({ providedIn: 'root' })
export class ParkingService {
  private readonly api = environment.apiUrl;
  private readonly sessionsState = signal<ParkingSession[]>(this.readLocal());
  readonly sessions = this.sessionsState.asReadonly();
  readonly activeSessions = computed(() =>
    this.sessionsState().filter((s) => s.status === 'paid' && this.remainingMs(s) > 0)
  );

  constructor(private readonly http: HttpClient) {}

  usdPerHour = environment.usdPerHour;
  zwgPerUsd = environment.zwgPerUsd;

  hourlyRate(currency: PayCurrency): number {
    return currency === 'ZWG' ? round2(this.usdPerHour * this.zwgPerUsd) : this.usdPerHour;
  }

  quote(hours: number, currency: PayCurrency): number {
    return round2(this.hourlyRate(currency) * hours);
  }

  remainingMs(session: ParkingSession, now = Date.now()): number {
    if (!session.expiresAt) return 0;
    return Math.max(0, Date.parse(session.expiresAt) - now);
  }

  createOrder(vehicleReg: string, hours: number, currency: PayCurrency): Observable<CreateOrderResponse> {
    return this.http
      .post<CreateOrderResponse>(`${this.api}/orders`, {
        vehicleReg,
        hours,
        currency,
        returnBase: window.location.origin
      })
      .pipe(
        tap((res) => {
          this.upsert(res.session);
          localStorage.setItem(PENDING_KEY, res.session.clientReference);
        })
      );
  }

  checkStatus(ref: string): Observable<StatusResponse> {
    return this.http.get<StatusResponse>(`${this.api}/orders/${encodeURIComponent(ref)}/status`).pipe(
      tap((res) => this.upsert(res.session))
    );
  }

  getSession(id: string): Observable<{ session: ParkingSession; sessions?: ParkingSession[] }> {
    return this.http.get<{ session: ParkingSession; sessions?: ParkingSession[] }>(
      `${this.api}/sessions/${encodeURIComponent(id)}`
    ).pipe(
      tap((res) => {
        this.upsert(res.session);
        res.sessions?.forEach((s) => this.upsert(s));
      })
    );
  }

  listSessions(filters: {
    q?: string;
    currency?: string;
    timeLeft?: string;
    minAmount?: number | null;
    maxAmount?: number | null;
  }): Observable<{ sessions: ParkingSession[]; stats: AdminStats }> {
    let params = new HttpParams();
    if (filters.q) params = params.set('q', filters.q);
    if (filters.currency) params = params.set('currency', filters.currency);
    if (filters.timeLeft) params = params.set('timeLeft', filters.timeLeft);
    if (filters.minAmount != null) params = params.set('minAmount', String(filters.minAmount));
    if (filters.maxAmount != null) params = params.set('maxAmount', String(filters.maxAmount));
    return this.http.get<{ sessions: ParkingSession[]; stats: AdminStats }>(`${this.api}/sessions`, {
      params
    });
  }

  pendingRef(): string | null {
    return localStorage.getItem(PENDING_KEY);
  }

  clearPending(): void {
    localStorage.removeItem(PENDING_KEY);
  }

  localById(id: string): ParkingSession | undefined {
    return this.sessionsState().find((s) => s.id === id || s.receiptNumber === id);
  }

  localByPlate(plate: string): ParkingSession[] {
    const normalized = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return this.sessionsState()
      .filter((s) => s.vehicleReg.replace(/\s/g, '') === normalized)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  private upsert(session: ParkingSession): void {
    const next = this.sessionsState().filter((s) => s.id !== session.id);
    next.unshift(session);
    this.sessionsState.set(next);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next.slice(0, 40)));
  }

  private readLocal(): ParkingSession[] {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      return raw ? (JSON.parse(raw) as ParkingSession[]) : [];
    } catch {
      return [];
    }
  }
}

export interface AdminStats {
  vehicles: number;
  active: number;
  expiring: number;
  usd: number;
  zwg: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
