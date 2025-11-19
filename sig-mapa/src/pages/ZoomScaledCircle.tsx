import { CircleMarker, Popup, Tooltip, useMap } from 'react-leaflet';

export default function ZoomScaledCircle({
  center,
  baseRadius,
  color,
  isolation,
  count,
  isAnyInBase,
  meanIndice,
  sampleNames,
}: {
  center: [number, number];
  baseRadius: number;
  color: string;
  isolation: number;
  count: number;
  isAnyInBase: boolean;
  meanIndice: number;
  sampleNames: string[];
}) {
  const map = useMap();
  const zoom = map.getZoom();
  const scale = Math.pow(1.3, zoom - 8);
  const radius = Math.round(
    (baseRadius + isolation * 18 + Math.log1p(count) * 2) * scale
  );

  return (
    <CircleMarker
      center={center}
      radius={radius}
      pathOptions={{
        color,
        fillColor: color,
        fillOpacity: 0.6,
        weight: isAnyInBase ? 2 : 1,
      }}
    >
      <Tooltip direction="top" offset={[0, -radius]} permanent={false}>
        <div style={{ fontSize: 12 }}>
          <strong>{sampleNames[0]}</strong>
          {count > 1 ? ` +${count - 1} outros` : ''}
          <div>Índice médio: {meanIndice.toFixed(3)}</div>
        </div>
      </Tooltip>
      <Popup>
        <div style={{ maxWidth: 240 }}>
          <b>{sampleNames.slice(0, 6).join(', ')}</b>
          {count > 6 ? `, +${count - 6}...` : ''}
          <hr />
          <div>Índice médio: {meanIndice.toFixed(4)}</div>
          <div>Municípios no cluster: {count}</div>
          <div>Algum presente na base: {isAnyInBase ? 'Sim' : 'Não'}</div>
        </div>
      </Popup>
    </CircleMarker>
  );
}
