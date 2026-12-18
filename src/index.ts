/**
 * وظيفة الملف: تنفيذ جزء index ضمن حزمة العميل أو التطبيق.
 */
import maplibregl from 'maplibre-gl';
import { SiroColors } from './constants';
import { PolylineUtils } from './utils';
import { SiroTelemetryService, TelemetryPoint, SiroTelemetryOptions } from './telemetry';
import {
    SpeedLimitSegment,
    SpeedLimitStatus,
    SpeedLimitTrackerOptions,
    SiroSpeedLimitTracker,
    SiroSpeedBadgeHud,
    calibrateSpeedKmh,
    speedLimitAt,
    triggerOverspeedFeedback,
    getOrCreateSiroDeviceId,
} from './speed-limit';

export interface SiroMapOptions extends Omit<maplibregl.MapOptions, 'container'> {
    container: string | HTMLElement;
    apiKey: string;
    styleType?: 'obsidian' | 'light' | 'hybrid' | 'satellite';
    driverId?: string;
    telemetryBaseUrl?: string;
    /** API origin (default https://map-saas.intaleqapp.com). */
    baseUrl?: string;
}

/** Siro theme → `theme` of /api/maps/style.json */
const STYLE_THEMES: Record<NonNullable<SiroMapOptions['styleType']>, string> = {
    obsidian: 'obsidian', light: 'light', hybrid: 'satellite', satellite: 'satellite',
};

/** Our hosts (API, tiles, fonts). The key is added only to these, never to third-party URLs. */
const SIRO_HOST = /^https:\/\/([a-z0-9-]+\.)*intaleqapp\.com\//i;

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
        const { apiKey, styleType = 'obsidian', baseUrl = 'https://map-saas.intaleqapp.com', ...mapOptions } = options;
        const origin = baseUrl.replace(/\/+$/, '');
        // 2026-12-04: the old URLs (maps.siro.com, map-saas.siro.com/v1) never existed; nothing loaded.
        const styleUrl = `${origin}/api/maps/style.json?theme=${STYLE_THEMES[styleType] ?? 'obsidian'}&api_key=${encodeURIComponent(apiKey)}`;

        super({
            ...mapOptions,
            style: styleUrl,
            hash: mapOptions.hash ?? true,
            center: mapOptions.center ?? [35.9239, 31.9522], // Default to Amman
            zoom: mapOptions.zoom ?? 12,
            // The tile gate answers 401 to a browser without a key (place layers), so the key rides on our hosts only.
            transformRequest: (url: string) => {
                if (SIRO_HOST.test(url) && !/[?&](key|api_key)=/.test(url)) {
                    const separator = url.includes('?') ? '&' : '?';
                    return { url: `${url}${separator}key=${encodeURIComponent(apiKey)}` };
                }
                return { url };
            }
        });

        this.siroApiKey = apiKey;
        this.siroBaseUrl = origin;
        this.telemetry = new SiroTelemetryService({
            apiKey,
            baseUrl: options.telemetryBaseUrl ?? 'https://map-saas.intaleqapp.com',
            driverId: options.driverId
        });
    }

    public readonly telemetry: SiroTelemetryService;
    private readonly siroBaseUrl: string;
    private readonly siroDeviceId: string = getOrCreateSiroDeviceId();

    private async siroGet(path: string, params: Record<string, string | number | undefined>) {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
        const response = await fetch(`${this.siroBaseUrl}${path}?${qs}`, {
            headers: {
                'x-api-key': this.siroApiKey,
                'x-siro-device-id': this.siroDeviceId,
                'x-siro-sdk': 'siro_js',
                Accept: 'application/json',
            },
        });
        if (!response.ok) throw new Error(`Siro API ${path} failed: ${response.status}`);
        return response.json();
    }

    /**
     * Calculate a route. Set `enableSpeedLimits: true` (opt-in paid add-on, $4/1k routes)
     * to include posted road speed limits along the route.
     */
    async route(
        origin: [number, number],
        destination: [number, number],
        opts: { profile?: 'car' | 'foot' | 'bike'; steps?: boolean; alternatives?: boolean; lang?: 'ar' | 'en'; enableSpeedLimits?: boolean } = {},
    ) {
        return this.siroGet('/api/maps/route', {
            fromLat: origin[1],
            fromLng: origin[0],
            toLat: destination[1],
            toLng: destination[0],
            profile: opts.profile ?? 'car',
            steps: opts.steps === false ? 'false' : 'true',
            alternatives: opts.alternatives ? 'true' : 'false',
            lang: opts.lang ?? 'ar',
            speedLimits: opts.enableSpeedLimits ? 'true' : undefined,
        });
    }

    /**
     * Search places. Returns `{ results: [{ id, name, name_ar, name_en, category, latitude, longitude, ... }] }`.
     * `near` is [lng, lat] (ranks nearby places first); `country` is an ISO code or name (JO, SA, jordan...).
     */
    async search(query: string, opts: { near?: [number, number]; country?: string; limit?: number; language?: string } = {}) {
        return this.siroGet('/api/geocoding/search', {
            q: query, limit: opts.limit, country: opts.country, language: opts.language,
            lat: opts.near?.[1], lng: opts.near?.[0],
        });
    }

    /** Suggestions while typing (2+ characters). `near` is [lng, lat]. */
    async autocomplete(query: string, opts: { near?: [number, number]; country?: string } = {}) {
        if (query.trim().length < 2) return { results: [] };
        return this.siroGet('/api/geocoding/autocomplete', { q: query, country: opts.country, lat: opts.near?.[1], lng: opts.near?.[0] });
    }

    /** The address at a point ([lng, lat]). */
    async reverse(point: [number, number]) {
        return this.siroGet('/api/geocoding/reverse', { lat: point[1], lng: point[0] });
    }

    /**
     * Route from `start` to `end` ([lng, lat] each). Returns `distance` (m), `duration` (s), `points`
     * (encoded polyline, precision 1e5), `instructions`, `alternatives`, `elevationSummary`, `ecoMetrics`.
     * Draw it with `addSiroPolyline({ id, coordinates: PolylineUtils.decode(route.points) })`.
     */
    async getRoute(start: [number, number], end: [number, number], profile: 'car' | 'bike' | 'foot' = 'car',
        opts: { steps?: boolean; alternatives?: boolean; locale?: string } = {}) {
        return this.siroGet('/api/maps/route', {
            fromLat: start[1], fromLng: start[0], toLat: end[1], toLng: end[0], profile,
            steps: String(opts.steps ?? true), alternatives: String(opts.alternatives ?? false), locale: opts.locale ?? 'ar',
        });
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

export {
    maplibregl,
    SiroColors,
    PolylineUtils,
    SiroTelemetryService,
    TelemetryPoint,
    SiroTelemetryOptions,
    SpeedLimitSegment,
    SpeedLimitStatus,
    SpeedLimitTrackerOptions,
    SiroSpeedLimitTracker,
    SiroSpeedBadgeHud,
    calibrateSpeedKmh,
    speedLimitAt,
    triggerOverspeedFeedback,
    getOrCreateSiroDeviceId,
};
