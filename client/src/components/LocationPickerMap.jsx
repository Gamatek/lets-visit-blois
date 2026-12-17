import { useEffect, useRef } from "preact/hooks";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import styles from "./LocationPickerMap.module.css";

const BLOIS_CENTER = [47.5861, 1.3359];

export default function LocationPickerMap({ lat, lng, existingSteps = [], onSelect, onStepClick }) {
    const containerRef = useRef(null);
    const mapRef = useRef(null);
    const pickerMarkerRef = useRef(null);
    const overviewLayerRef = useRef(null);

    useEffect(() => {
        if (!containerRef.current || mapRef.current) return;

        const map = L.map(containerRef.current).setView(BLOIS_CENTER, 15);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            maxZoom: 19,
            attribution: "&copy; OpenStreetMap"
        }).addTo(map);

        overviewLayerRef.current = L.layerGroup().addTo(map);

        map.on("click", (e) => {
            onSelect({
                lat: Number(e.latlng.lat.toFixed(6)),
                lng: Number(e.latlng.lng.toFixed(6))
            });
        });

        mapRef.current = map;
        return () => {
            map.remove();
            mapRef.current = null;
        };
    }, []);

    // Render all existing steps of the event + loop preview line
    useEffect(() => {
        const group = overviewLayerRef.current;
        if (!group) return;
        group.clearLayers();

        if (existingSteps.length > 1) {
            const loopCoords = [
                ...existingSteps.map((s) => [s.lat, s.lng]),
                [existingSteps[0].lat, existingSteps[0].lng]
            ];
            L.polyline(loopCoords, { color: "#16a34a", weight: 2.5, opacity: 0.45, dashArray: "6, 6" }).addTo(group);
        }

        for (const s of existingSteps) {
            const icon = L.divIcon({
                className: "",
                html: `<div class="step-pin locked">${s.number}</div>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
            const m = L.marker([s.lat, s.lng], { icon })
                .bindTooltip(`#${s.number} ${s.positionName}`)
                .addTo(group);
            if (onStepClick) m.on("click", () => onStepClick(s));
        }
    }, [existingSteps]);

    // Render active picked pin
    useEffect(() => {
        const map = mapRef.current;
        if (!map || lat === "" || lng === "" || isNaN(Number(lat)) || isNaN(Number(lng))) {
            if (pickerMarkerRef.current) {
                pickerMarkerRef.current.remove();
                pickerMarkerRef.current = null;
            }
            return;
        }

        const pos = [Number(lat), Number(lng)];
        if (!pickerMarkerRef.current) {
            const icon = L.divIcon({
                className: "",
                html: `<div class="step-pin target">📍</div>`,
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            });
            pickerMarkerRef.current = L.marker(pos, { icon, zIndexOffset: 900 }).addTo(map);
        } else {
            pickerMarkerRef.current.setLatLng(pos);
        }
        map.panTo(pos);
    }, [lat, lng]);

    return <div ref={containerRef} class={styles.map} />;
}