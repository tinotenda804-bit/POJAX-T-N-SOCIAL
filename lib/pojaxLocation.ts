export type Coordinates = {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  updatedAt: string;
};

export function requestDeviceGpsLocation(): Promise<{
  coords: Coordinates | null;
  errorMessage: string | null;
}> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      resolve({
        coords: null,
        errorMessage: "Location / GPS is not supported on this device or browser.",
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          coords: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: Math.round(position.coords.accuracy),
            updatedAt: new Date().toISOString(),
          },
          errorMessage: null,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          resolve({
            coords: null,
            errorMessage:
              "Location permission was denied. Turn on GPS/Location and allow browser access to share your map location.",
          });
          return;
        }
        if (err.code === err.POSITION_UNAVAILABLE) {
          resolve({
            coords: null,
            errorMessage:
              "GPS signal is unavailable. Make sure Location / GPS is turned on.",
          });
          return;
        }
        resolve({
          coords: null,
          errorMessage: err.message || "Could not detect your current GPS location.",
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}

export function buildGoogleMapsPinUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${lat},${lng}`
  )}`;
}

export function buildGoogleMapsStaticUrl(lat: number, lng: number): string | null {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) return null;
  const center = `${lat},${lng}`;
  return `https://maps.googleapis.com/maps/api/staticmap?center=${encodeURIComponent(
    center
  )}&zoom=15&size=640x320&scale=2&maptype=roadmap&markers=color:red%7C${encodeURIComponent(
    center
  )}&key=${encodeURIComponent(apiKey)}`;
}

export function calculateDistanceKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      sinLon *
      sinLon;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return earthRadiusKm * c;
}

export function formatRealDistance(distanceKm: number): string {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return "Unknown";
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(2)} km`;
}