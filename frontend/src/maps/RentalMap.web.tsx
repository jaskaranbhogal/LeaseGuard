/// <reference types="google.maps" />
import { useEffect, useRef, useState } from 'react';
import type { MapProps } from './types';

let loading: Promise<void> | undefined;
function loadMaps() {
  if (window.google?.maps?.Map) return Promise.resolve();
  if (!loading)
    loading = new Promise<void>((resolve, reject) => {
      const key = import.meta.env.VITE_GOOGLE_MAPS_KEY;
      if (!key) {
        reject(Error());
        return;
      }
      const script = document.createElement('script');
      const api = window as Window & {
        leaseguardMapsReady?: () => void;
        gm_authFailure?: () => void;
      };
      api.leaseguardMapsReady = () => resolve();
      api.gm_authFailure = () =>
        window.dispatchEvent(new Event('leaseguard-map-auth-error'));
      script.src =
        'https://maps.googleapis.com/maps/api/js?loading=async&callback=leaseguardMapsReady&key=' +
        encodeURIComponent(key);
      script.onerror = () => {
        script.remove();
        reject(Error());
      };
      document.head.appendChild(script);
    }).catch(e => {
      loading = undefined;
      throw e;
    });
  return loading;
}

export default function RentalMap({ pins, selected, onSelect }: MapProps) {
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const select = useRef(onSelect);
  select.current = onSelect;
  const hasPins = pins.length > 0;
  useEffect(() => {
    let active = true;
    function failed() {
      if (active) setError(true);
    }
    window.addEventListener('leaseguard-map-auth-error', failed);
    if (hasPins)
      loadMaps()
        .then(() => {
          if (active && host.current)
            setMap(
              new google.maps.Map(host.current, {
                mapTypeControl: false,
                streetViewControl: false,
                fullscreenControl: true,
              }),
            );
        })
        .catch(failed);
    return () => {
      active = false;
      window.removeEventListener('leaseguard-map-auth-error', failed);
    };
  }, [hasPins, retry]); // Keep a single map while the result set changes.
  useEffect(() => {
    if (!map || !pins.length) return;
    const bounds = new google.maps.LatLngBounds();
    const markers = pins.map(p => {
      const position = { lat: p.latitude, lng: p.longitude };
      bounds.extend(position);
      const marker = new google.maps.Marker({
        position,
        map,
        title: p.title,
        label: p.id === selected ? '✓' : undefined,
      });
      marker.addListener('click', () => select.current(p.id));
      return marker;
    });
    const point =
      pins.find(p => p.id === selected) ||
      (pins.length === 1 ? pins[0] : undefined);
    if (point) {
      map.setCenter({ lat: point.latitude, lng: point.longitude });
      map.setZoom(14);
    } else map.fitBounds(bounds, 48);
    return () =>
      markers.forEach(m => {
        google.maps.event.clearInstanceListeners(m);
        m.setMap(null);
      });
  }, [pins, selected, map]);
  return (
    <div style={{ width: '100%', minWidth: 0 }}>
      {(!pins.length || error || !import.meta.env.VITE_GOOGLE_MAPS_KEY) && (
        <p role="status">
          {!pins.length
            ? 'No confirmed locations to display.'
            : 'Google Maps is unavailable.'}{' '}
          {error && import.meta.env.VITE_GOOGLE_MAPS_KEY && (
            <button
              onClick={() => {
                setError(false);
                setRetry(n => n + 1);
              }}
            >
              Retry map
            </button>
          )}
        </p>
      )}
      <div
        aria-label="Interactive Google map"
        ref={host}
        style={{
          height: 'clamp(320px,58vh,720px)',
          display:
            !pins.length || error || !import.meta.env.VITE_GOOGLE_MAPS_KEY
              ? 'none'
              : 'block',
        }}
      />
    </div>
  );
}
