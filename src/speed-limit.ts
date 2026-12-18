/**
 * Siro Maps JS SDK — Road Speed Limit Tracker, +2 km/h Speed Calibration,
 * Web Audio Gentle Chime, Haptic Vibration, and BYD-Style Figure-8 Dual-Circle HUD.
 */

export interface SpeedLimitSegment {
    startIndex: number;
    endIndex: number;
    kmh: number;
}

export interface SpeedLimitStatus {
    currentSpeedKmh: number;
    speedLimitKmh: number | null;
    isOverspeeding: boolean;
    shouldAlert: boolean;
}

export interface SpeedLimitTrackerOptions {
    /** Positive offset (default +2 km/h) when moving so GPS matches dashboard speedometers. */
    speedCalibrationOffsetKmh?: number;
    /** Tolerance above posted road limit before firing overspeed alerts (default +5 km/h). */
    overspeedToleranceKmh?: number;
    /** Hysteresis below trigger speed to clear overspeed state (default 2 km/h). */
    hysteresisKmh?: number;
    /** Minimum cooldown in ms between repeated chimes while continuously overspeeding (default 35000 ms). */
    alertCooldownMs?: number;
}

/** Returns a stable per-browser device fingerprint for tenant + device metering (`x-siro-device-id`). */
export function getOrCreateSiroDeviceId(): string {
    const storageKey = 'siro_js_device_id';
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const existing = window.localStorage.getItem(storageKey);
            if (existing && existing.length >= 8) return existing;
            const fresh = `siro_js_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
            window.localStorage.setItem(storageKey, fresh);
            return fresh;
        }
    } catch {
        // Ignore storage restrictions
    }
    return `siro_js_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Adds +2 km/h when moving (>= 2 km/h) to match vehicle dashboards; stationary remains 0 km/h. */
export function calibrateSpeedKmh(rawSpeedKmh: number, offsetKmh = 2): number {
    if (!Number.isFinite(rawSpeedKmh) || rawSpeedKmh < 2) return 0;
    return Math.min(320, Math.max(0, rawSpeedKmh + offsetKmh));
}

/** Returns posted road speed limit (km/h) at polyline point index, or null when unavailable. */
export function speedLimitAt(segments: SpeedLimitSegment[] | undefined, index: number): number | null {
    if (!segments || segments.length === 0) return null;
    for (const seg of segments) {
        if (index >= seg.startIndex && index <= seg.endIndex && seg.kmh > 0) {
            return seg.kmh;
        }
    }
    return null;
}

export class SiroSpeedLimitTracker {
    private readonly offsetKmh: number;
    private readonly toleranceKmh: number;
    private readonly hysteresisKmh: number;
    private readonly cooldownMs: number;
    private lastLimitKmh: number | null = null;
    private isOverspeeding = false;
    private lastAlertAtMs = 0;

    constructor(opts: SpeedLimitTrackerOptions = {}) {
        this.offsetKmh = opts.speedCalibrationOffsetKmh ?? 2;
        this.toleranceKmh = opts.overspeedToleranceKmh ?? 5;
        this.hysteresisKmh = opts.hysteresisKmh ?? 2;
        this.cooldownMs = opts.alertCooldownMs ?? 35_000;
    }

    reset(): void {
        this.lastLimitKmh = null;
        this.isOverspeeding = false;
        this.lastAlertAtMs = 0;
    }

    evaluate(
        segments: SpeedLimitSegment[] | undefined,
        segmentIndex: number,
        rawSpeedKmh: number,
        nowMs: number = Date.now(),
    ): SpeedLimitStatus {
        const calibrated = calibrateSpeedKmh(rawSpeedKmh, this.offsetKmh);
        const limit = speedLimitAt(segments, segmentIndex);

        if (limit === null || limit <= 0) {
            this.lastLimitKmh = null;
            this.isOverspeeding = false;
            return {
                currentSpeedKmh: calibrated,
                speedLimitKmh: null,
                isOverspeeding: false,
                shouldAlert: false,
            };
        }

        if (this.lastLimitKmh !== null && limit < this.lastLimitKmh) {
            this.isOverspeeding = false;
            this.lastAlertAtMs = 0;
        }
        this.lastLimitKmh = limit;

        const triggerSpeed = limit + this.toleranceKmh;
        const clearSpeed = limit + Math.max(0, this.toleranceKmh - this.hysteresisKmh);
        let shouldAlert = false;

        if (calibrated > triggerSpeed) {
            const cooldownElapsed = this.lastAlertAtMs === 0 || (nowMs - this.lastAlertAtMs) >= this.cooldownMs;
            if (!this.isOverspeeding || cooldownElapsed) {
                shouldAlert = true;
                this.lastAlertAtMs = nowMs;
            }
            this.isOverspeeding = true;
        } else if (calibrated <= clearSpeed) {
            this.isOverspeeding = false;
        }

        return {
            currentSpeedKmh: calibrated,
            speedLimitKmh: limit,
            isOverspeeding: this.isOverspeeding,
            shouldAlert,
        };
    }
}

/** Plays a gentle, non-annoying two-tone speed chime using Web Audio API and triggers vibration if supported. */
export function triggerOverspeedFeedback(muted = false): void {
    if (!muted && typeof window !== 'undefined') {
        try {
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (AudioCtx) {
                const ctx = new AudioCtx();
                const playTone = (freq: number, startOffset: number, duration: number, peak: number) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
                    gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
                    gain.gain.linearRampToValueAtTime(peak, ctx.currentTime + startOffset + 0.015);
                    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(ctx.currentTime + startOffset);
                    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
                };
                playTone(1046.5, 0, 0.18, 0.22);
                playTone(880, 0.14, 0.24, 0.18);
                setTimeout(() => { void ctx.close(); }, 500);
            }
        } catch {
            // Ignore autoplay restriction or missing audio context
        }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
            navigator.vibrate([75, 65, 75]);
        } catch {
            // Ignore unsupported vibration
        }
    }
}

/**
 * BYD-inspired figure-8 dual-circle Speed + Speed Limit HUD widget for Web / Car browsers.
 * Bottom-left circle (black border): current calibrated speed.
 * Top-right circle (red traffic-sign border): posted road speed limit (hidden when null).
 */
export class SiroSpeedBadgeHud {
    public readonly element: HTMLDivElement;
    private readonly limitCircle: HTMLDivElement;
    private readonly speedCircle: HTMLDivElement;
    private readonly speedValue: HTMLDivElement;
    private readonly speedUnit: HTMLDivElement;

    constructor(unitLabel = 'كم/س') {
        this.element = document.createElement('div');
        this.element.style.cssText = 'position:relative;width:58px;height:58px;transition:width 220ms ease,height 220ms ease;user-select:none;font-family:system-ui,-apple-system,sans-serif;';

        this.limitCircle = document.createElement('div');
        this.limitCircle.style.cssText =
            'position:absolute;top:0;right:0;width:60px;height:60px;border-radius:50%;background:#fff;' +
            'border:5.5px solid #DC2626;box-sizing:border-box;display:flex;align-items:center;justify-content:center;' +
            'color:#111827;font-size:21px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,0.22);' +
            'opacity:0;transform:scale(0.4);pointer-events:none;transition:opacity 200ms ease,transform 220ms ease;';

        this.speedCircle = document.createElement('div');
        this.speedCircle.style.cssText =
            'position:absolute;bottom:0;left:0;width:56px;height:56px;border-radius:50%;background:#fff;' +
            'border:3.2px solid #111827;box-sizing:border-box;display:flex;flex-direction:column;' +
            'align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.24);' +
            'transition:background 200ms ease,border-color 200ms ease,box-shadow 200ms ease;';

        this.speedValue = document.createElement('div');
        this.speedValue.style.cssText = 'font-size:19px;font-weight:900;line-height:1;color:#111827;';
        this.speedValue.textContent = '0';

        this.speedUnit = document.createElement('div');
        this.speedUnit.style.cssText = 'font-size:8.5px;font-weight:700;line-height:1.1;color:#4B5563;margin-top:2px;';
        this.speedUnit.textContent = unitLabel;

        this.speedCircle.appendChild(this.speedValue);
        this.speedCircle.appendChild(this.speedUnit);
        this.element.appendChild(this.limitCircle);
        this.element.appendChild(this.speedCircle);
    }

    update(status: SpeedLimitStatus): void {
        const hasLimit = status.speedLimitKmh !== null && status.speedLimitKmh > 0;
        const alert = hasLimit && status.isOverspeeding;
        const displaySpeed = Math.round(Math.min(320, Math.max(0, status.currentSpeedKmh)));

        this.element.style.width = hasLimit ? '100px' : '58px';
        this.element.style.height = hasLimit ? '98px' : '58px';

        if (hasLimit) {
            this.limitCircle.textContent = String(status.speedLimitKmh);
            this.limitCircle.style.opacity = '1';
            this.limitCircle.style.transform = 'scale(1)';
            this.limitCircle.style.boxShadow = alert
                ? '0 4px 16px rgba(220,38,38,0.45)'
                : '0 4px 12px rgba(0,0,0,0.22)';
        } else {
            this.limitCircle.style.opacity = '0';
            this.limitCircle.style.transform = 'scale(0.4)';
        }

        this.speedValue.textContent = String(displaySpeed);
        this.speedCircle.style.background = alert ? '#DC2626' : '#FFFFFF';
        this.speedCircle.style.borderColor = alert ? '#FFFFFF' : '#111827';
        this.speedCircle.style.boxShadow = alert
            ? '0 4px 16px rgba(220,38,38,0.5)'
            : '0 4px 12px rgba(0,0,0,0.24)';
        this.speedValue.style.color = alert ? '#FFFFFF' : '#111827';
        this.speedUnit.style.color = alert ? 'rgba(255,255,255,0.9)' : '#4B5563';
    }
}
