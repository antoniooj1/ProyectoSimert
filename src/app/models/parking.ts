export type PayCurrency = 'USD' | 'ZWG';
export type SessionStatus = 'pending' | 'paid' | 'expired' | 'failed';

export interface ParkingSession {
  id: string;
  receiptNumber: string;
  vehicleReg: string;
  hours: number;
  currency: PayCurrency;
  amount: number;
  hourlyRate: number;
  status: SessionStatus;
  clientReference: string;
  correlator?: string;
  paymeURL?: string;
  paymentGatewayReference?: string;
  createdAt: string;
  paidAt?: string;
  expiresAt?: string;
  demo?: boolean;
}

export interface CreateOrderResponse {
  session: ParkingSession;
  paymeURL: string;
}

export interface StatusResponse {
  session: ParkingSession;
  gatewayStatus: string;
}
