import { useEffect } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Peta gratis: Leaflet (open source) + tile OpenStreetMap, tanpa API key.
const hubMarker = L.icon({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function FitHubs({ hubs, selectedHub }) {
  const map = useMap();
  useEffect(() => {
    if (selectedHub) {
      map.flyTo([selectedHub.latitude, selectedHub.longitude], 11, { duration: 0.8 });
    } else if (hubs.length > 1) {
      map.fitBounds(
        hubs.map((hub) => [hub.latitude, hub.longitude]),
        { padding: [36, 36] }
      );
    } else if (hubs.length === 1) {
      map.setView([hubs[0].latitude, hubs[0].longitude], 11);
    }
  }, [map, hubs, selectedHub]);
  return null;
}

export default function HubMap({ hubs, tileUrl, attribution, selectedHubId, onSelectHub, onPickCity }) {
  const points = hubs.filter(
    (hub) => Number.isFinite(hub.latitude) && Number.isFinite(hub.longitude)
  );
  if (points.length === 0) return null;
  const selectedHub = points.find((hub) => hub.id === selectedHubId) ?? null;

  return (
    <MapContainer
      center={[-7.5, 110.5]}
      zoom={6}
      scrollWheelZoom={false}
      className="h-[380px] w-full rounded-3xl border border-emerald-100 shadow-sm z-0"
    >
      <TileLayer
        url={tileUrl || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
        attribution={
          attribution ||
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        }
      />
      <FitHubs hubs={points} selectedHub={selectedHub} />
      {points.map((hub) => (
        <Marker
          key={hub.id}
          position={[hub.latitude, hub.longitude]}
          icon={hubMarker}
          eventHandlers={{ click: () => onSelectHub?.(hub) }}
        >
          <Popup>
            <strong>{hub.code}</strong> — {hub.name}
            <br />
            {hub.status}
            {typeof hub.vehicleCount === 'number' && (
              <>
                <br />
                {hub.vehicleCount} unit tersedia di hub ini
              </>
            )}
            <br />
            <button
              type="button"
              onClick={() => (onPickCity ?? onSelectHub)?.(hub)}
              style={{ color: '#173c35', fontWeight: 700, marginTop: 4 }}
            >
              Pilih kota ini
            </button>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
