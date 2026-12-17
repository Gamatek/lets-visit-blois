import { useEffect, useRef } from "preact/hooks";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { IconCrosshair } from "./Icons.jsx";
import styles from "./MapView.module.css";

const BLOIS_CENTER = [47.5861, 1.3359];

export default function MapView({ steps, currentStep, userPos }) {
    const containerRef = useRef(null);
    const mapRef = useRef(null);
    const layersRef = useRef({ steps: null, userMarker: null, accuracyCircle: null, routeLine: null });
    const lastRouteFetchRef = useRef({ key: "", time: 0 });

    useEffect(() => {
        if (!containerRef.current || mapRef.current) return;

        const map = L.map(containerRef.current, { zoomControl: false }).setView(BLOIS_CENTER, 16);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap"
        }).addTo(map);

        layersRef.current.steps = L.layerGroup().addTo(map);
        mapRef.current = map;

        return () => {
            map.remove();
            mapRef.current = null;
        };
    }, []);

    useEffect(() => {
        const group = layersRef.current.steps;
        if (!group) return;
        group.clearLayers();

        for (const step of steps) {
            const isTarget = currentStep && step.id === currentStep.id;
            const pinClass = step.completed ? "done" : isTarget ? "target" : "locked";
            const label = step.completed ? "✓" : String(step.rank);

            const icon = L.divIcon({
                className: "",
                html: `<div class="step-pin ${pinClass}">${label}</div>`,
                iconSize: [30, 30],
                iconAnchor: [15, 15]
            });

            L.marker([step.lat, step.lng], { icon })
                .bindPopup(`<strong>#${step.rank} — ${step.positionName}</strong>`)
                .addTo(group);

            if (isTarget) {
                L.circle([step.lat, step.lng], {
                    radius: step.radiusMeters,
                    color: "#059669",
                    fillColor: "#10b981",
                    fillOpacity: 0.16,
                    weight: 2
                }).addTo(group);
            }
        }

        if (currentStep && !userPos && mapRef.current) {
            mapRef.current.setView([currentStep.lat, currentStep.lng], 16);
        }
    }, [steps, currentStep]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !userPos) return;

        const pos = [userPos.lat, userPos.lng];
        if (!layersRef.current.userMarker) {
            const gpsIcon = L.divIcon({
                className: "",
                html: `<div class="gps-marker"></div>`,
                iconSize: [18, 18],
                iconAnchor: [9, 9]
            });
            layersRef.current.userMarker = L.marker(pos, { icon: gpsIcon, zIndexOffset: 1000 }).addTo(map);
            map.setView(pos, 17);
        } else {
            layersRef.current.userMarker.setLatLng(pos);
        }

        if (userPos.accuracy) {
            const radius = Math.min(userPos.accuracy, 150);
            if (!layersRef.current.accuracyCircle) {
                layersRef.current.accuracyCircle = L.circle(pos, {
                    radius,
                    color: "#3b82f6",
                    fillColor: "#3b82f6",
                    fillOpacity: 0.08,
                    weight: 1
                }).addTo(map);
            } else {
                layersRef.current.accuracyCircle.setLatLng(pos);
                layersRef.current.accuracyCircle.setRadius(radius);
            }
        }
    }, [userPos]);

    useEffect(() => {
        const map = mapRef.current;
        if (!map || !userPos || !currentStep) {
            if (layersRef.current.routeLine) {
                layersRef.current.routeLine.remove();
                layersRef.current.routeLine = null;
            }
            return;
        }

        const now = Date.now();
        const routeKey = `${currentStep.id}`;
        if (lastRouteFetchRef.current.key === routeKey && now - lastRouteFetchRef.current.time < 10_000) return;
        lastRouteFetchRef.current = { key: routeKey, time: now };

        const url = `https://router.project-osrm.org/route/v1/foot/${userPos.lng},${userPos.lat};${currentStep.lng},${currentStep.lat}?overview=full&geometries=geojson`;

        fetch(url)
            .then((r) => r.json())
            .then((data) => {
                const coords = data.routes?.[0]?.geometry?.coordinates;
                const latLngs = coords
                    ? coords.map(([lng, lat]) => [lat, lng])
                    : [[userPos.lat, userPos.lng], [currentStep.lat, currentStep.lng]];

                if (layersRef.current.routeLine) layersRef.current.routeLine.remove();
                layersRef.current.routeLine = L.polyline(latLngs, {
                    color: "#10b981",
                    weight: 5,
                    opacity: 0.9,
                    dashArray: coords ? null : "8, 8"
                }).addTo(map);
            })
            .catch(() => {
                if (layersRef.current.routeLine) layersRef.current.routeLine.remove();
                layersRef.current.routeLine = L.polyline(
                    [[userPos.lat, userPos.lng], [currentStep.lat, currentStep.lng]],
                    { color: "#10b981", weight: 4, dashArray: "8, 8" }
                ).addTo(map);
            });
    }, [userPos, currentStep]);

    function handleRecenter() {
        const map = mapRef.current;
        if (!map) return;
        if (userPos) map.flyTo([userPos.lat, userPos.lng], 17, { duration: 0.45 });
        else if (currentStep) map.flyTo([currentStep.lat, currentStep.lng], 16, { duration: 0.45 });
    }

    return (
        <div class={styles.wrapper}>
            <div ref={containerRef} class={styles.map} />
            <button type="button" class={styles.recenterBtn} onClick={handleRecenter} title="Recenter on my location" aria-label="Recenter map">
                <IconCrosshair width={20} height={20} />
            </button>
        </div>
    );
}