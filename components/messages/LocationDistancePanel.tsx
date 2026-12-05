"use client";

import React, { useState } from "react";
import {
  buildGoogleMapsPinUrl,
  buildGoogleMapsStaticUrl,
  calculateDistanceKm,
  Coordinates,
  formatRealDistance,
  requestDeviceGpsLocation,
} from "@/lib/pojaxLocation";

type LocationDistancePanelProps = {
  recipientName: string;
  recipientCoords: Coordinates | null;
  recipientAllowsDistance: boolean;
  disabled?: boolean;
  onShareLocation: (payload: {
    coords: Coordinates;
    mapsUrl: string;
    staticMapUrl: string | null;
    summaryText: string;
  }) => void;
};

export default function LocationDistancePanel({
  recipientName,
  recipientCoords,
  recipientAllowsDistance,
  disabled = false,
  onShareLocation,
}: LocationDistancePanelProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [myCoords, setMyCoords] = useState<Coordinates | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);

  // Explicit permission required to detect distance
  const [permissionAccepted, setPermissionAccepted] = useState(false);
  const [distanceResult, setDistanceResult] = useState<string | null>(null);
  const [distanceNote, setDistanceNote] = useState<string | null>(null);

  async function handleSendMyLocation() {
    if (disabled || detecting) return;
    setGpsError(null);
    setDistanceNote(null);
    setDetecting(true);

    const res = await requestDeviceGpsLocation();
    setDetecting(false);

    if (!res.coords) {
      setGpsError(
        res.errorMessage ||
          "Turn on Location / GPS on your device and allow permission to share your location."
      );
      return;
    }

    setMyCoords(res.coords);
    const mapsUrl = buildGoogleMapsPinUrl(
      res.coords.latitude,
      res.coords.longitude
    );
    const staticMapUrl = buildGoogleMapsStaticUrl(
      res.coords.latitude,
      res.coords.longitude
    );
    const coordLabel = `${res.coords.latitude.toFixed(
      5
    )}, ${res.coords.longitude.toFixed(5)}`;

    setMenuOpen(false);
    onShareLocation({
      coords: res.coords,
      mapsUrl,
      staticMapUrl,
      summaryText: `My location: ${coordLabel}${
        res.coords.accuracyMeters ? ` (±${res.coords.accuracyMeters}m)` : ""
      }`,
    });
  }

  async function handleDetectDistance() {
    if (disabled || detecting) return;
    setDistanceNote(null);
    setDistanceResult(null);
    setGpsError(null);

    if (!permissionAccepted) {
      setDistanceNote(
        "Please accept permission to detect distance first."
      );
      return;
    }

    if (!recipientAllowsDistance) {
      setDistanceNote(
        `${recipientName} has not accepted permission to detect distance.`
      );
      return;
    }

    let activeMine = myCoords;
    if (!activeMine) {
      setDetecting(true);
      const gps = await requestDeviceGpsLocation();
      setDetecting(false);

      if (!gps.coords) {
        setDistanceNote(
          gps.errorMessage ||
            "Turn on Location / GPS on your device to detect distance."
        );
        return;
      }
      activeMine = gps.coords;
      setMyCoords(gps.coords);
    }

    if (!recipientCoords) {
      setDistanceNote(
        `${recipientName} has not shared live GPS coordinates yet, so distance cannot be calculated yet.`
      );
      return;
    }

    const km = calculateDistanceKm(activeMine, recipientCoords);
    setDistanceResult(
      `Distance between you and ${recipientName}: ${formatRealDistance(km)}`
    );
  }

  const liveMapUrl = myCoords
    ? buildGoogleMapsPinUrl(myCoords.latitude, myCoords.longitude)
    : null;
  const liveStaticMap = myCoords
    ? buildGoogleMapsStaticUrl(myCoords.latitude, myCoords.longitude)
    : null;

  return (
    <div className="relative space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-[#0b1628] px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={disabled || detecting}
            onClick={() => setMenuOpen((prev) => !prev)}
            title="Location & Distance"
            aria-label="Open Location and Distance options"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-[#050914] text-[#06b6d4] transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
            </svg>
          </button>

          <div>
            <p className="text-xs font-bold text-white">
              {detecting ? "Checking GPS..." : "Location & Distance"}
            </p>
            <p className="text-[11px] text-[#94a3b8]">
              Tap the pin icon to send your location or detect distance
            </p>
          </div>
        </div>

        {distanceResult && (
          <span className="rounded-full border border-cyan-500/30 bg-[#050914] px-3 py-1 text-xs font-bold text-[#67e8f9]">
            {distanceResult}
          </span>
        )}
      </div>

      {menuOpen && (
        <div className="space-y-3 rounded-2xl border border-cyan-500/30 bg-[#0b1628] p-4 shadow-xl">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-white">
              Location Options
            </span>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              className="text-xs font-bold text-[#94a3b8] hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={disabled || detecting}
              onClick={() => void handleSendMyLocation()}
              className="rounded-xl bg-[#06b6d4] px-4 py-2 text-xs font-black text-[#050914] transition hover:bg-[#67e8f9] disabled:opacity-40"
            >
              Send your location
            </button>

            <button
              type="button"
              disabled={disabled || detecting}
              onClick={() => void handleDetectDistance()}
              className="rounded-xl border border-slate-700 bg-[#050914] px-4 py-2 text-xs font-bold text-white transition hover:border-[#06b6d4] hover:text-[#67e8f9] disabled:opacity-40"
            >
              Detect the distance between you
            </button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#050914] px-3.5 py-2.5 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={permissionAccepted}
              onChange={(e) => {
                setPermissionAccepted(e.target.checked);
                if (e.target.checked) setDistanceNote(null);
              }}
              className="accent-[#06b6d4]"
            />
            <span>
              I accept permission to detect distance (both sides must allow)
            </span>
          </label>
        </div>
      )}

      {gpsError && (
        <p className="rounded-xl border border-rose-500/30 bg-[#0b1628] px-3.5 py-2 text-xs text-rose-300">
          {gpsError}
        </p>
      )}

      {distanceNote && (
        <p className="rounded-xl border border-amber-500/30 bg-[#0b1628] px-3.5 py-2 text-xs text-amber-200">
          {distanceNote}
        </p>
      )}

      {myCoords && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0b1628]">
          {liveStaticMap ? (
            <img
              src={liveStaticMap}
              alt={`Map at ${myCoords.latitude}, ${myCoords.longitude}`}
              className="h-40 w-full object-cover"
            />
          ) : (
            <div className="px-4 py-3 text-xs text-slate-200">
              Coordinates: {myCoords.latitude.toFixed(5)},{" "}
              {myCoords.longitude.toFixed(5)}
            </div>
          )}
          {liveMapUrl && (
            <div className="flex items-center justify-between px-4 py-2 text-xs">
              <span className="text-[#94a3b8]">
                {myCoords.accuracyMeters
                  ? `Accuracy ±${myCoords.accuracyMeters}m`
                  : "Device GPS"}
              </span>
              <a
                href={liveMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#06b6d4] underline hover:text-[#67e8f9]"
              >
                Open Google Maps
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}