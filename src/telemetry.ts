/**
 * وظيفة الملف: محرك التتبع اللحظي والتجميع الدوري للبيانات في مكتبة JavaScript/TypeScript SDK (Telemetry & Fleet Batching).
 */

export interface TelemetryPoint {
    driver_id: string;
    latitude: number;
    longitude: number;
    speed: number;
    heading: number;
    elevation?: number;
    distance?: number;
    timestamp?: string; // ISO 8601 string
}

export interface SiroTelemetryOptions {
    apiKey: string;
    baseUrl?: string;
    driverId?: string;
    samplingIntervalSeconds?: number;
    uploadIntervalSeconds?: number;
    maxBatchSize?: number;
    maxBufferSize?: number;
}

/**
 * Commercial Telemetry & Periodic Sync Engine for Siro JS/TS SDK.
 * 1. Samples GPS location every 3 seconds with stationary filter.
 * 2. Batches and flushes points to MapSaaS backend every 2 minutes (or 40 points).
 * 3. Offline buffer retains up to 400 points when disconnected (~20 minutes).
 */
export class SiroTelemetryService {
    private apiKey: string;
    private baseUrl: string;
    private driverId: string;
    private samplingIntervalSeconds: number;
    private uploadIntervalSeconds: number;
    private maxBatchSize: number;
    private maxBufferSize: number;

    private buffer: TelemetryPoint[] = [];
    private lastSampleTime: number = 0;
    private lastRecordedPoint: TelemetryPoint | null = null;
    private flushIntervalTimer: any = null;
    private isFlushing: boolean = false;

    constructor(options: SiroTelemetryOptions) {
        this.apiKey = options.apiKey;
        this.baseUrl = (options.baseUrl ?? 'https://map-saas.intaleqapp.com').replace(/\/+$/, '');
        this.driverId = options.driverId ?? 'web_client_driver';
        this.samplingIntervalSeconds = options.samplingIntervalSeconds ?? 3;
        this.uploadIntervalSeconds = options.uploadIntervalSeconds ?? 120; // 2 minutes
        this.maxBatchSize = options.maxBatchSize ?? 40; // 40 points * 3s = 120s
        this.maxBufferSize = options.maxBufferSize ?? 400;
    }

    /**
     * Start periodic tracking session (triggers flush every 2 minutes).
     */
    startTracking(customDriverId?: string): void {
        if (customDriverId) {
            this.driverId = customDriverId;
        }

        if (this.flushIntervalTimer) {
            clearInterval(this.flushIntervalTimer);
        }

        this.flushIntervalTimer = setInterval(() => {
            this.flush();
        }, this.uploadIntervalSeconds * 1000);
    }

    /**
     * Stop tracking and flush remaining buffered points.
     */
    async stopTracking(): Promise<boolean> {
        if (this.flushIntervalTimer) {
            clearInterval(this.flushIntervalTimer);
            this.flushIntervalTimer = null;
        }
        return this.flush();
    }

    /**
     * Records a new GPS position snapshot every 3 seconds.
     * Applies stationary filtering when vehicle is parked (<1 km/h) to conserve bandwidth.
     */
    recordPosition(
        latitude: number,
        longitude: number,
        speedKmH: number,
        heading: number,
        elevation: number = 0,
        remainingDistance: number = 0,
        customDriverId?: string,
        nowMs: number = Date.now()
    ): boolean {
        // 1. Throttle: Must be at least 3 seconds since last sample
        if (this.lastSampleTime > 0 && (nowMs - this.lastSampleTime) < (this.samplingIntervalSeconds * 1000)) {
            return false;
        }

        // 2. Smart stationary filter:
        // If speed < 1 km/h and distance < 3 meters, only record 1 heartbeat point every 30 seconds
        if (this.lastRecordedPoint) {
            const isNearZeroSpeed = speedKmH < 1.0;
            const dist = this.calculateDistanceMeters(
                this.lastRecordedPoint.latitude,
                this.lastRecordedPoint.longitude,
                latitude,
                longitude
            );

            if (isNearZeroSpeed && dist < 3.0) {
                if (nowMs - this.lastSampleTime < 30000) {
                    return false;
                }
            }
        }

        const point: TelemetryPoint = {
            driver_id: customDriverId ?? this.driverId,
            latitude,
            longitude,
            speed: Math.max(0, speedKmH),
            heading: Math.max(0, heading),
            elevation,
            distance: remainingDistance,
            timestamp: new Date(nowMs).toISOString()
        };

        if (this.buffer.length >= this.maxBufferSize) {
            this.buffer.shift();
        }

        this.buffer.push(point);
        this.lastSampleTime = nowMs;
        this.lastRecordedPoint = point;

        // 3. Proactive batch flush when reaching 40 points
        if (this.buffer.length >= this.maxBatchSize) {
            this.flush();
        }

        return true;
    }

    /**
     * Flushes all buffered telemetry points to MapSaaS backend in a single request (POST /api/telemetry/batch).
     */
    async flush(): Promise<boolean> {
        if (this.buffer.length === 0 || this.isFlushing) {
            return true;
        }

        this.isFlushing = true;
        const pointsToSend = [...this.buffer];

        try {
            const response = await fetch(`${this.baseUrl}/api/telemetry/batch`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'x-api-key': this.apiKey
                },
                body: JSON.stringify({
                    points: pointsToSend
                })
            });

            if (response.ok) {
                this.buffer.splice(0, pointsToSend.length);
                this.isFlushing = false;
                return true;
            }
        } catch (err) {
            console.error('[SiroTelemetry] Flush error:', err);
        }

        this.isFlushing = false;
        return false;
    }

    /**
     * Real-time live telemetry push for a single point (POST /api/telemetry).
     */
    async sendInstantTelemetry(point: TelemetryPoint): Promise<boolean> {
        try {
            const response = await fetch(`${this.baseUrl}/api/telemetry`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'x-api-key': this.apiKey
                },
                body: JSON.stringify(point)
            });

            return response.ok;
        } catch (err) {
            console.error('[SiroTelemetry] Single telemetry error:', err);
            return false;
        }
    }

    getBufferedCount(): number {
        return this.buffer.length;
    }

    getBufferedPoints(): TelemetryPoint[] {
        return [...this.buffer];
    }

    private calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
        const R = 6371000;
        const dLat = (lat2 - lat1) * (Math.PI / 180);
        const dLon = (lon2 - lon1) * (Math.PI / 180);
        const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }
}
