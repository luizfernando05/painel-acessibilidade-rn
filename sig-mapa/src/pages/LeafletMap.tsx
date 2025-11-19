'use client';

import { useEffect, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
  Marker,
  Tooltip,
  useMap,
  GeoJSON,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import ZoomScaledCircle from './ZoomScaledCircle';

const defaultIcon = L.icon({
  iconUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowUrl:
    'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});
L.Marker.prototype.options.icon = defaultIcon;

interface LeafletMapProps {
  city?: string;
  serviceType?: string;
}

interface Acessibilidade {
  municipio: string;
  distancia_km: number;
  indice: number;
  lat?: number;
  lng?: number;
  is_in_base?: boolean;
  municipio_norm?: string;
}

function MapController({
  target,
  zoom = 12,
}: {
  target?: [number, number];
  zoom?: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    map.flyTo(target, zoom, { duration: 0.8 });
  }, [map, target?.[0], target?.[1], zoom]);
  return null;
}

export default function LeafletMap({
  city = 'natal',
  serviceType = 'aeroportos',
}: LeafletMapProps) {
  const [data, setData] = useState<Acessibilidade[]>([]);
  const [loading, setLoading] = useState(false);
  const [features, setFeatures] = useState<any[]>([]);

  const normalizeName = (s?: string) =>
    (s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '')
      .toLowerCase();

  const [cities, setCities] = useState<Record<string, [number, number]>>({
    natal: [-5.79448, -35.211],
    mossoro: [-5.187, -37.344],
  });

  useEffect(() => {
    let cancelled = false;

    const getCentroid = (geometry: any): [number, number] | null => {
      if (!geometry || !geometry.coordinates) return null;
      const coords: number[][] = [];
      const collect = (arr: any) => {
        if (!Array.isArray(arr)) return;
        if (typeof arr[0] === 'number' && typeof arr[1] === 'number') {
          coords.push([arr[0], arr[1]]);
          return;
        }
        for (const a of arr) collect(a);
      };
      collect(geometry.coordinates);
      if (coords.length === 0) return null;
      let sumLon = 0,
        sumLat = 0;
      for (const [lon, lat] of coords) {
        sumLon += lon;
        sumLat += lat;
      }
      return [sumLat / coords.length, sumLon / coords.length];
    };

    fetch(
      'https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-24-mun.json'
    )
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (cancelled) return;
        const feats = Array.isArray(json.features) ? json.features : [];
        const map: Record<string, [number, number]> = {};
        for (const f of feats) {
          const p = f.properties || {};
          const name = String(
            p.name || p.nome || p.NOME || p.NAME || p.municipio || ''
          ).trim();
          const code = String(p.id || p.codigo || p.codigo_ibge || f.id || '');
          if (!code.startsWith('24') || !name) continue;
          const centroid = getCentroid(f.geometry);
          if (!centroid) continue;
          map[normalizeName(name)] = centroid;
        }
        setFeatures(feats);
        setCities((prev) => ({ ...prev, ...map }));
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Erro carregando municípios (geojson):', err);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const normalized = normalizeName(city);
  const hasSelection = !!(city && city.trim());
  const defaultPos: [number, number] = [-5.79448, -35.211];
  const position = cities[normalized] || defaultPos;

  useEffect(() => {
    setLoading(true);
    fetch(`http://127.0.0.1:5000/api/acessibilidade/${serviceType}`)
      .then((res) => res.json())
      .then((json) => {
        setData(json);
        setLoading(false);
      })
      .catch((err) => {
        console.error(err);
        setLoading(false);
      });
  }, [serviceType]);

  const getColorFromIndice = (indice: number | null | undefined) => {
    if (indice == null) return '#888';
    if (indice <= 0.5) {
      const t = indice / 0.5;
      const r = 255;
      const g = Math.round(200 * t);
      return `rgb(${r},${g},0)`;
    } else {
      const t = (indice - 0.5) / 0.5;
      const r = Math.round(255 * (1 - t) * 0.8);
      const g = Math.round(200 + 55 * t);
      return `rgb(${r},${g},0)`;
    }
  };

  const buildClusters = (rows: Acessibilidade[]) => {
    const map = new Map<
      string,
      { lat: number; lng: number; items: Acessibilidade[] }
    >();

    for (const r of rows) {
      if (!r.lat || !r.lng) continue;
      const key = `${r.lat.toFixed(4)}|${r.lng.toFixed(4)}`;
      const existing = map.get(key);
      if (existing) {
        existing.items.push(r);
      } else {
        map.set(key, { lat: r.lat, lng: r.lng, items: [r] });
      }
    }

    return Array.from(map.values()).map((c) => {
      const count = c.items.length;
      const meanIndice =
        c.items
          .map((it) => (it.indice == null ? 0.0 : it.indice))
          .reduce((a, b) => a + b, 0) / count;
      const isAnyInBase = c.items.some((it) => !!it.is_in_base);
      return {
        lat: c.lat,
        lng: c.lng,
        count,
        meanIndice,
        isAnyInBase,
        sampleNames: c.items.slice(0, 6).map((it) => it.municipio),
      };
    });
  };

  const clusters = buildClusters(data);

  const selectedFeature = features.find((f) => {
    const name = normalizeName(
      f.properties?.name || f.properties?.nome || f.properties?.NOME || ''
    );
    return name === normalized;
  });

  const selectedIndice = data.find(
    (d) => normalizeName(d.municipio) === normalized
  )?.indice;

  return (
    <MapContainer
      center={position}
      zoom={8}
      className="h-full w-full z-0 rounded-none"
      scrollWheelZoom
    >
      {hasSelection && <MapController target={position} zoom={11} />}

      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {/* Quando cidade for selecionada, pinta o município */}
      {hasSelection && selectedFeature && (
        <GeoJSON
          key={normalized}
          data={selectedFeature}
          style={() => ({
            color: '#333',
            weight: 1,
            fillColor: getColorFromIndice(selectedIndice),
            fillOpacity: 0.6,
          })}
        />
      )}

      {!loading &&
        clusters
          .filter((c) => normalizeName(c.sampleNames[0]) !== normalized)
          .map((c, i) => {
            const isolation = 1 - Math.max(0, Math.min(1, c.meanIndice));
            const baseRadius = 6;
            const color = getColorFromIndice(c.meanIndice);
            return (
              <ZoomScaledCircle
                key={i}
                center={[c.lat, c.lng]}
                baseRadius={baseRadius}
                color={color}
                isolation={isolation}
                count={c.count}
                isAnyInBase={c.isAnyInBase}
                meanIndice={c.meanIndice}
                sampleNames={c.sampleNames}
              />
            );
          })}

      {!loading &&
        data
          .filter((d) => d.is_in_base && d.lat && d.lng)
          .map((d, idx) => (
            <Marker key={`base-${idx}`} position={[d.lat!, d.lng!]}>
              <Popup>
                <div>
                  <b>{d.municipio}</b>
                  <div>Distância: {d.distancia_km} km</div>
                  <div>Índice: {d.indice}</div>
                </div>
              </Popup>
            </Marker>
          ))}
    </MapContainer>
  );
}
