import { Product } from '../types';

export interface GoogleCourierRate {
  courier: string;
  serviceName: string;
  estimatedFeePkr: number;
  minFeePkr: number;
  maxFeePkr: number;
  estimatedDays: string;
  baseWeightKg: number;
  extraPerKgPkr: number;
  codAvailable: boolean;
  notes: string;
}

export interface GoogleLocationInfo {
  streetAddress: string;
  area: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  formattedLocation: string;
  latitude?: number;
  longitude?: number;
  resolvedVia: 'gps-maps' | 'address-input';
}

export interface GoogleSourceLink {
  title: string;
  uri: string;
  sourceType: 'search' | 'maps';
}

export interface GoogleDeliveryRatesResult {
  originCity: string;
  location: GoogleLocationInfo;
  weightKg: number;
  zoneSummary: string;
  recommendedCourier: string;
  recommendedFeePkr: number;
  couriers: GoogleCourierRate[];
  summaryNote: string;
  sources: GoogleSourceLink[];
  searchQueries: string[];
  fetchedAt: string;
  cached?: boolean;
}

export interface FetchGoogleDeliveryRatesInput {
  latitude?: number;
  longitude?: number;
  address?: string;
  city?: string;
  postalCode?: string;
  originCity?: string;
  weightKg?: number;
  signal?: AbortSignal;
}

export function estimateCartWeightKg(
  items: Array<{ product: Product; quantity: number }>
): number {
  let totalKg = 0;
  for (const entry of items) {
    const qty = Math.max(1, Number(entry.quantity) || 1);
    const vol = String(entry.product.volume || '').toLowerCase();
    const kgMatch = /(\d+(?:\.\d+)?)\s*kg\b/.exec(vol);
    const gramMatch = /(\d+(?:\.\d+)?)\s*(?:g|gm|grams?)\b/.exec(vol);
    const mlMatch = /(\d+(?:\.\d+)?)\s*ml\b/.exec(vol);

    let unitKg = 0.25;
    if (kgMatch) {
      unitKg = Math.min(25, Math.max(0.1, Number(kgMatch[1]) || 0.5));
    } else if (gramMatch) {
      unitKg = Math.min(10, Math.max(0.05, (Number(gramMatch[1]) || 250) / 1000));
    } else if (mlMatch) {
      unitKg = Math.min(5, Math.max(0.1, (Number(mlMatch[1]) || 150) / 1000 + 0.08));
    } else {
      const cat = String(entry.product.category || '').toLowerCase();
      if (cat.includes('dress') || cat.includes('bridal')) unitKg = 0.65;
      else if (cat.includes('jewel')) unitKg = 0.22;
      else if (cat.includes('fragrance') || cat.includes('perfume')) unitKg = 0.35;
      else if (cat.includes('bag') || cat.includes('shoe') || cat.includes('foot')) unitKg = 0.75;
    }

    totalKg += unitKg * qty;
  }

  return Math.round(Math.max(0.5, Math.min(100, totalKg)) * 10) / 10;
}

export function detectBrowserCoordinates(): Promise<{
  latitude: number;
  longitude: number;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new Error('GPS location detection is not supported on this device or browser.')
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude);
        const lng = Number(position.coords.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          reject(new Error('Could not read valid GPS coordinates.'));
          return;
        }
        resolve({ latitude: lat, longitude: lng });
      },
      (geoError) => {
        if (geoError.code === geoError.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location permission was denied. Allow location access in browser settings or enter your city below.'
            )
          );
          return;
        }
        if (geoError.code === geoError.TIMEOUT) {
          reject(
            new Error(
              'Location detection timed out. Try again or type your city manually.'
            )
          );
          return;
        }
        reject(
          new Error(
            'Unable to determine your GPS location right now. Enter your city manually to calculate Google delivery charges.'
          )
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 60000,
      }
    );
  });
}

export async function fetchGoogleDeliveryRates(
  input: FetchGoogleDeliveryRatesInput
): Promise<GoogleDeliveryRatesResult> {
  const { signal, ...body } = input;
  const resp = await fetch('/api/delivery/google-rates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  const payload = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    reason?: string;
    result?: GoogleDeliveryRatesResult;
  };

  if (!resp.ok || !payload.ok || !payload.result) {
    throw new Error(
      payload.message ||
        'Could not retrieve Google delivery rates for this location right now.'
    );
  }

  return payload.result;
}
