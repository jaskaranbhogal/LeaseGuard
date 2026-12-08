/// <reference types="google.maps" />
import { useEffect, useRef, useState } from 'react';
import type { MapProps } from './types';
import { useThemePreference } from '../theme/ThemeProvider';
import './rentalMap.css';

let loading: Promise<void> | undefined;
let authorizationDenied = false;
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
      const timer = window.setTimeout(() => {
        script.remove();
        reject(Error());
      }, 15000);
      api.leaseguardMapsReady = () => {
        window.clearTimeout(timer);
        resolve();
      };
      api.gm_authFailure = () => {
        authorizationDenied = true;
        window.dispatchEvent(new Event('leaseguard-map-auth-error'));
      };
      script.src =
        'https://maps.googleapis.com/maps/api/js?loading=async&callback=leaseguardMapsReady&key=' +
        encodeURIComponent(key);
      script.onerror = () => {
        window.clearTimeout(timer);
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

export default function RentalMap({
  pins,
  selected,
  onSelect,
  searchArea,
}: MapProps) {
  const { palette, selected: theme } = useThemePreference();
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<google.maps.Map>();
  const [error, setError] = useState<'load' | 'authorization'>();
  const [retry, setRetry] = useState(0);
  const select = useRef(onSelect);
  select.current = onSelect;
  const hasPins = pins.length > 0;
  useEffect(() => {
    let active = true;
    function failed() {
      if (active) setError('authorization');
    }
    window.addEventListener('leaseguard-map-auth-error', failed);
    if (hasPins && authorizationDenied) failed();
    else if (hasPins)
      loadMaps()
        .then(() => {
          if (active && host.current)
            setMap(
              new google.maps.Map(host.current, {
                mapTypeControl: false,
                streetViewControl: false,
                fullscreenControl: true,
                colorScheme: theme === 'dark' ? 'DARK' : 'LIGHT',
              }),
            );
        })
        .catch(() => {
          if (active) setError('load');
        });
    return () => {
      active = false;
      window.removeEventListener('leaseguard-map-auth-error', failed);
    };
  }, [hasPins, retry, theme]); // Keep a single map while the result set changes.
  useEffect(() => {
    if (!map || !pins.length) return;
    const bounds = new google.maps.LatLngBounds();
    const markers = pins.map(p => {
      const position = { lat: p.latitude, lng: p.longitude };
      bounds.extend(position);
      const color = p.id === selected ? palette.brand : palette.navy;
      const marker = new google.maps.Marker({
        position,
        map,
        title: p.title,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: palette.surface,
          strokeOpacity: 1,
          strokeWeight: 2,
          scale: p.id === selected ? 10 : 7,
        },
      });
      marker.addListener('click', () => select.current(p.id));
      return marker;
    });
    const circle =
      searchArea &&
      new google.maps.Circle({
        map,
        center: {
          lat: searchArea.center.latitude,
          lng: searchArea.center.longitude,
        },
        radius: searchArea.miles * 1609.344,
        fillColor: palette.brand,
        strokeColor: palette.brand,
        fillOpacity: 0.06,
        strokeOpacity: 0.45,
        strokeWeight: 1,
        clickable: false,
      });
    const point =
      pins.find(p => p.id === selected) ||
      (!searchArea && pins.length === 1 ? pins[0] : undefined);
    if (point) {
      map.setCenter({ lat: point.latitude, lng: point.longitude });
      map.setZoom(14);
    } else map.fitBounds(circle?.getBounds() || bounds, 48);
    return () => {
      circle?.setMap(null);
      markers.forEach(m => {
        google.maps.event.clearInstanceListeners(m);
        m.setMap(null);
      });
    };
  }, [pins, selected, map, searchArea, palette]);
  return (
    <div className="rental-map">
      {(!pins.length || error || !import.meta.env.VITE_GOOGLE_MAPS_KEY) && (
        <p className="rental-map-status" role="status">
          {!pins.length
            ? 'No confirmed locations to display.'
            : error === 'authorization'
            ? 'Google Maps is unavailable. This website address is not authorized for Google Maps.'
            : 'Google Maps is unavailable.'}{' '}
          {error && import.meta.env.VITE_GOOGLE_MAPS_KEY && (
            <button
              onClick={() => {
                if (error === 'authorization') {
                  window.location.reload();
                  return;
                }
                setError(undefined);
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
        className="rental-map-canvas"
        hidden={
          !pins.length ||
          Boolean(error) ||
          !import.meta.env.VITE_GOOGLE_MAPS_KEY
        }
      />
    </div>
  );
}
