const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const MAX_SYNC_DIFF_METERS = 1.0;

export interface UtmCoord {
  utmZone: number;
  utmX: number;
  utmY: number;
}

export interface Wgs84Coord {
  lat: number;
  lng: number;
}

export interface SyncedCoordinates extends Wgs84Coord, UtmCoord {}

export function wgs84ToUtm(lat: number, lng: number, forcedZone?: number): UtmCoord {
  const zone = forcedZone ?? Math.floor((lng + 180) / 6) + 1;
  const latRad = lat * DEG_TO_RAD;
  const lngRad = lng * DEG_TO_RAD;
  const lonOriginRad = ((zone - 1) * 6 - 180 + 3) * DEG_TO_RAD;

  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const tanLat = Math.tan(latRad);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const T = tanLat * tanLat;
  const C = WGS84_EP2 * cosLat * cosLat;
  const A = cosLat * (lngRad - lonOriginRad);

  const M =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256) * latRad -
      ((3 * WGS84_E2) / 8 + (3 * WGS84_E2 ** 2) / 32 + (45 * WGS84_E2 ** 3) / 1024) *
        Math.sin(2 * latRad) +
      ((15 * WGS84_E2 ** 2) / 256 + (45 * WGS84_E2 ** 3) / 1024) * Math.sin(4 * latRad) -
      ((35 * WGS84_E2 ** 3) / 3072) * Math.sin(6 * latRad));

  const easting =
    UTM_K0 *
      N *
      (A +
        ((1 - T + C) * A ** 3) / 6 +
        ((5 - 18 * T + T * T + 72 * C - 58 * WGS84_EP2) * A ** 5) / 120) +
    500000.0;

  let northing =
    UTM_K0 *
    (M +
      N *
        tanLat *
        ((A * A) / 2 +
          ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 +
          ((61 - 58 * T + T * T + 600 * C - 330 * WGS84_EP2) * A ** 6) / 720));

  if (lat < 0) {
    northing += 10000000.0;
  }

  return {
    utmZone: zone,
    utmX: Number(easting.toFixed(2)),
    utmY: Number(northing.toFixed(2))
  };
}

export function utmToWgs84(utmZone: number, utmX: number, utmY: number): Wgs84Coord {
  const x = utmX - 500000.0;
  const y = utmY;
  const lonOrigin = (utmZone - 1) * 6 - 180 + 3;

  const M = y / UTM_K0;
  const mu =
    M /
    (WGS84_A * (1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256));

  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));

  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const tanPhi1 = Math.tan(phi1);

  const N1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi1 * sinPhi1);
  const T1 = tanPhi1 * tanPhi1;
  const C1 = WGS84_EP2 * cosPhi1 * cosPhi1;
  const R1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinPhi1 * sinPhi1, 1.5);
  const D = x / (N1 * UTM_K0);

  const latRad =
    phi1 -
    ((N1 * tanPhi1) / R1) *
      ((D * D) / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * WGS84_EP2) * D ** 4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * WGS84_EP2 - 3 * C1 * C1) * D ** 6) / 720);

  const lngRad =
    (D -
      ((1 + 2 * T1 + C1) * D ** 3) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * WGS84_EP2 + 24 * T1 * T1) * D ** 5) / 120) /
    cosPhi1;

  return {
    lat: Number((latRad * RAD_TO_DEG).toFixed(6)),
    lng: Number((lonOrigin + lngRad * RAD_TO_DEG).toFixed(6))
  };
}

export function resolveAndValidateCoordinates(input: {
  lat?: number | null;
  lng?: number | null;
  utmZone?: number | null;
  utmX?: number | null;
  utmY?: number | null;
}): { ok: true; coords: SyncedCoordinates } | { ok: false; message: string } {
  const hasWgs = typeof input.lat === 'number' && typeof input.lng === 'number';
  const hasUtm =
    typeof input.utmZone === 'number' &&
    typeof input.utmX === 'number' &&
    typeof input.utmY === 'number';

  if (!hasWgs && !hasUtm) {
    return {
      ok: false,
      message: 'ورود مختصات جغرافیایی (WGS84 یا UTM) الزامی است و پیش‌فرض خودکار مجاز نیست.'
    };
  }

  if (hasWgs) {
    const lat = input.lat as number;
    const lng = input.lng as number;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -80 || lat > 84 || lng < -180 || lng > 180) {
      return { ok: false, message: 'محدوده عرض یا طول جغرافیایی (WGS84) نامعتبر است.' };
    }
    if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) {
      return { ok: false, message: 'مختصات صفر (0,0) معتبر نیست.' };
    }

    const expectedUtm = wgs84ToUtm(lat, lng, hasUtm ? (input.utmZone as number) : undefined);

    if (hasUtm) {
      const utmZone = input.utmZone as number;
      const utmX = input.utmX as number;
      const utmY = input.utmY as number;
      if (!Number.isInteger(utmZone) || utmZone < 1 || utmZone > 60) {
        return { ok: false, message: 'زون UTM باید عدد صحیح بین ۱ تا ۶۰ باشد.' };
      }
      const diffMeters = Math.hypot(expectedUtm.utmX - utmX, expectedUtm.utmY - utmY);
      if (diffMeters > MAX_SYNC_DIFF_METERS) {
        return {
          ok: false,
          message: `ناسازگاری مختصات WGS84 و UTM به میزان ${diffMeters.toFixed(2)} متر (سقف مجاز ۱ متر).`
        };
      }
      return {
        ok: true,
        coords: {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          utmZone,
          utmX: Number(utmX.toFixed(2)),
          utmY: Number(utmY.toFixed(2))
        }
      };
    }

    return {
      ok: true,
      coords: {
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        ...expectedUtm
      }
    };
  }

  // فقط UTM ارسال شده است
  const utmZone = input.utmZone as number;
  const utmX = input.utmX as number;
  const utmY = input.utmY as number;
  if (!Number.isInteger(utmZone) || utmZone < 1 || utmZone > 60) {
    return { ok: false, message: 'زون UTM باید عدد صحیح بین ۱ تا ۶۰ باشد.' };
  }
  if (utmX < 100000 || utmX > 900000 || utmY < 0 || utmY > 10000000) {
    return { ok: false, message: 'مقادیر UTM X یا UTM Y خارج از محدوده استاندارد است.' };
  }
  const derivedWgs = utmToWgs84(utmZone, utmX, utmY);
  return {
    ok: true,
    coords: {
      lat: derivedWgs.lat,
      lng: derivedWgs.lng,
      utmZone,
      utmX: Number(utmX.toFixed(2)),
      utmY: Number(utmY.toFixed(2))
    }
  };
}