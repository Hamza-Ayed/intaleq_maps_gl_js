/**
 * وظيفة الملف: تنفيذ جزء index ضمن حزمة العميل أو التطبيق.
 */
import maplibregl from 'maplibre-gl';
import { SiroColors } from './constants';
import { PolylineUtils } from './utils';
import { SiroTelemetryService, TelemetryPoint, SiroTelemetryOptions } from './telemetry';

export interface SiroMapOptions extends Omit<maplibregl.MapOptions, 'container'> {
    container: string | HTMLElement;
    apiKey: string;
    styleType?: 'obsidian' | 'light' | 'hybrid' | 'satellite';
    driverId?: string;
    telemetryBaseUrl?: string;
}

export interface MarkerOptions extends maplibregl.MarkerOptions {
    position: [number, number];
}

export interface PolylineOptions {
    id: string;
    coordinates: [number, number][];
    color?: string;
    width?: number;
    opacity?: number;
}

export interface PolygonOptions {
    id: string;
    rings: [number, number][][]; // First is outer, others are holes
    fillColor?: string;
    fillOpacity?: number;
    outlineColor?: string;
}

export interface CircleOptions {
    id: string;
    position: [number, number];
    radiusMetres: number;
    color?: string;
    opacity?: number;
    strokeColor?: string;
    strokeWidth?: number;
}

/**
 * Siro Maps JS SDK
 * Optimized for Jordan & Syria mapping services.
 */
export class SiroMap extends maplibregl.Map {
    private readonly siroApiKey: string;
    private addedSiroIds: Set<string> = new Set();

    constructor(options: SiroMapOptions) {
        const { apiKey, styleType = 'obsidian', ...mapOptions } = options;

        const styleUrl = `https://maps.siro.com/styles/${styleType}/style.json?key=${apiKey}`;

        super({
            ...mapOptions,
            style: styleUrl,
            hash: mapOptions.hash ?? true,
            center: mapOptions.center ?? [35.9239, 31.9522], // Default to Amman
            zoom: mapOptions.zoom ?? 12,
            transformRequest: (url: string) => {
                if (url.includes('siro.com')) {
                    const separator = url.includes('?') ? '&' : '?';
                    return {
                        url: `${url}${separator}key=${apiKey}`
                    };
                }
                return { url };
            }
        });

        this.siroApiKey = apiKey;
        this.telemetry = new SiroTelemetryService({
            apiKey,
            baseUrl: options.telemetryBaseUrl ?? 'https://map-saas.intaleqapp.com',
            driverId: options.driverId
        });
    }

    public readonly telemetry: SiroTelemetryService;

    /**
     * Helper to search for places using Siro Geocoding API
     */
    async search(query: string) {
        const response = await fetch(`https://map-saas.siro.com/v1/geocoding/search?q=${encodeURIComponent(query)}&key=${this.siroApiKey}`);
        return response.json();
    }

    /**
     * Helper to get routes using Siro Routing API
     */
    async getRoute(start: [number, number], end: [number, number], profile: 'car' | 'bike' | 'foot' = 'car') {
        const response = await fetch(`https://map-saas.siro.com/v1/routing/route?start=${start.join(',')}&end=${end.join(',')}&profile=${profile}&key=${this.siroApiKey}`);
        return response.json();
    }

    // --- Friendly Abstractions (Transformation Layer) ---

    /**
     * Add a high-quality marker to the map (HTML-based).
     */
    addSiroMarker(options: MarkerOptions): maplibregl.Marker {
        const marker = new maplibregl.Marker(options)
            .setLngLat(options.position)
            .addTo(this);
        return marker;
    }

    /**
     * Add a polyline (route line) to the map.
     */
    addSiroPolyline(options: PolylineOptions) {
        const { id, coordinates, color, width, opacity } = options;
        this.addSource(id, {
            type: 'geojson',
            data: {
                type: 'Feature',
                properties: {},
                geometry: {
                    type: 'LineString',
                    coordinates: coordinates
                }
            }
        });

        this.addLayer({
            id: id,
            type: 'line',
            source: id,
            layout: {
                'line-join': 'round',
                'line-cap': 'round'
            },
            paint: {
                'line-color': color ?? SiroColors.primaryBlue,
                'line-width': width ?? 5,
                'line-opacity': opacity ?? 1.0
            }
        });
        this.addedSiroIds.add(id);
    }

    /**
     * Add a polygon (with hole support) to the map.
     */
    addSiroPolygon(options: PolygonOptions) {
        const { id, rings, fillColor, fillOpacity, outlineColor } = options;
        this.addSource(id, {
            type: 'geojson',
            data: {
                type: 'Feature',
                properties: {},
                geometry: {
                    type: 'Polygon',
                    coordinates: rings
                }
            }
        });

        this.addLayer({
            id: id,
            type: 'fill',
            source: id,
            paint: {
                'fill-color': fillColor ?? SiroColors.fillGray,
                'fill-opacity': fillOpacity ?? 0.4,
                'fill-outline-color': outlineColor ?? SiroColors.primaryBlue
            }
        });
        this.addedSiroIds.add(id);
    }

    /**
     * Add a circle to the map.
     * Note: radius is in pixels for standard GL circles. 
     * For geographic circles, consider using polygon buffers.
     */
    addSiroCircle(options: CircleOptions) {
        const { id, position, radiusMetres, color, opacity, strokeColor, strokeWidth } = options;
        
        this.addSource(id, {
            type: 'geojson',
            data: {
                type: 'Feature',
                properties: {},
                geometry: {
                    type: 'Point',
                    coordinates: position
                }
            }
        });

        this.addLayer({
            id: id,
            type: 'circle',
            source: id,
            paint: {
                'circle-radius': radiusMetres / 10, // Rough pixel approximation for demo
                'circle-color': color ?? SiroColors.primaryBlue,
                'circle-opacity': opacity ?? 0.6,
                'circle-stroke-color': strokeColor ?? '#ffffff',
                'circle-stroke-width': strokeWidth ?? 2
            }
        });
        this.addedSiroIds.add(id);
    }

    /**
     * Remove an object added via Siro helpers.
     */
    removeSiroObject(id: string) {
        if (this.getLayer(id)) this.removeLayer(id);
        if (this.getSource(id)) this.removeSource(id);
        this.addedSiroIds.delete(id);
    }

    /**
     * Clear all objects added via Siro helpers.
     */
    clearAll() {
        this.addedSiroIds.forEach(id => this.removeSiroObject(id));
        this.addedSiroIds.clear();
    }
}

export { maplibregl, SiroColors, PolylineUtils, SiroTelemetryService, TelemetryPoint, SiroTelemetryOptions };
