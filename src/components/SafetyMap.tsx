'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Map as MapboxMap } from 'mapbox-gl';
import { useMapboxConfig } from '@/components/providers/MapboxProvider';
import type { SafetyPoint } from '@/lib/safetyPoints';
import { dogLostRoute } from '@/lib/uiRoutes';

export default function SafetyMap({ points }: { points: SafetyPoint[] }) {
  const { token, loading } = useMapboxConfig();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<SafetyPoint>();
  const [error, setError] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const current = useRef<MapboxMap | null>(null);

  useEffect(() => {
    if (!open || !token || !points.length) return;
    let disposed = false;
    void import('mapbox-gl').then(({ default: gl }) => {
      if (disposed || !container.current) return;
      const map = new gl.Map({
        container: container.current, accessToken: token,
        style: 'mapbox://styles/mapbox/streets-v12'
      });
      current.current = map;
      map.on('error', () => {
        if (!disposed) setError('Map data may be incomplete. Use the list below.');
      });
      map.addControl(new gl.NavigationControl());
      map.addControl(new gl.GeolocateControl({ trackUserLocation: false }));
      const bounds = new gl.LngLatBounds();
      for (const point of points) {
        const position: [number, number] = [point.lng, point.lat];
        bounds.extend(position);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'h-9 w-9 rounded-full border-2 border-white font-bold text-white shadow';
        button.style.backgroundColor = point.kind === 'Last seen' ? '#be123c' : '#0f766e';
        button.textContent = point.kind === 'Last seen' ? 'L' : 'S';
        button.setAttribute('aria-label', point.name + ' · ' + point.kind);
        button.onclick = () => setSelected(point);
        new gl.Marker({ element: button }).setLngLat(position).addTo(map);
      }
      map.fitBounds(bounds, { padding: 55, maxZoom: 13, duration: 0 });
    }).catch(() => {
      if (!disposed) setError('Map unavailable. Use the list below.');
    });
    return () => {
      disposed = true;
      current.current?.remove();
      current.current = null;
    };
  }, [open, token, points]);

  async function search(data: FormData) {
    const map = current.current;
    const query = String(data.get('place') ?? '').trim();
    if (!map || !query) return;
    try {
      const params = new URLSearchParams({ q: query, access_token: token, limit: '1' });
      const response = await fetch('https://api.mapbox.com/search/geocode/v6/forward?' + params);
      if (!response.ok) throw new Error();
      const center = (await response.json()).features?.[0]?.geometry?.coordinates;
      if (map !== current.current) return;
      if (!center) return setError('No matching place. Try another town or postcode.');
      map.flyTo({ center, zoom: 12 });
      setError('');
      setSelected(undefined);
    } catch {
      if (map === current.current) setError('Place search unavailable. Pan the map or use the list.');
    }
  }

  if (!points.length) return <p className="mt-3">No locations to map yet.</p>;
  if (!token) return <p className="mt-3">{loading ? 'Checking map availability…' : 'Map unavailable. Browse reports below.'}</p>;
  return (
    <section className="mt-4 space-y-3" aria-label="Recovery map">
      <button type="button" aria-expanded={open} className="rounded-xl bg-teal-800 px-5 py-3 text-white"
        onClick={() => { setOpen(!open); setSelected(undefined); setError(''); }}>
        {open ? 'Hide map' : 'Show safety map'}
      </button>
      {open && <>
        <form action={search} className="flex gap-2">
          <input required maxLength={100} name="place" aria-label="Town or postcode" placeholder="Town or postcode" className="min-w-0 flex-1 rounded-xl border p-3" />
          <button className="rounded-xl border px-3">Go</button>
        </form>
        <p className="text-sm">Approximate locations · L last seen · S sighting. Search moves the map within these reports.</p>
        <div ref={container} className="h-80 overflow-hidden rounded-xl" />
        <div role="status">
          {error}
          {selected && <Link className="block py-3 font-semibold underline" href={dogLostRoute(selected.slug)}>
            {selected.name} · {selected.kind} · View report
          </Link>}
        </div>
      </>}
    </section>
  );
}
