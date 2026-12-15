import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { EmployeePortalService } from '../services/employee-portal.service';
import { EpThemeService } from '../services/ep-theme.service';
import { detectFaces } from '../register/face-detection.helper';

type FaceState = 'loading' | 'none' | 'multiple' | 'small' | 'off-center' | 'ok' | 'unavailable';

/** Face frames in a row that must pass before capture is allowed (~1 s). */
const FACE_OK_STREAK = 3;
const DETECT_INTERVAL_MS = 350;

/**
 * Web check-in / check-out like the mobile app:
 * live camera → exactly one face in the circle → GPS location → selfie + coordinates
 * are sent to `mark-attendance` (branch range is validated on the server).
 *
 * The host element is moved to <body> so the overlay sits above the portal top bar / sidebar.
 */
@Component({
  selector: 'ep-face-punch',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './ep-face-punch.component.html',
  styleUrl: './ep-face-punch.component.css',
})
export class EpFacePunchComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() mode: 'in' | 'out' = 'in';
  @Output() closed = new EventEmitter<void>();
  /** Emits the punch type after the server accepted it. */
  @Output() done = new EventEmitter<'in' | 'out'>();

  @ViewChild('video') videoRef?: ElementRef<HTMLVideoElement>;

  @HostBinding('class.is-dark') isDark = false;

  cameraState: 'starting' | 'ready' | 'error' = 'starting';
  cameraError = '';

  faceState: FaceState = 'loading';
  private faceOkStreak = 0;

  locState: 'locating' | 'ok' | 'error' = 'locating';
  locError = '';
  coords: { latitude: number; longitude: number; accuracy: number } | null = null;

  capturedUrl: string | null = null;
  private capturedBlob: Blob | null = null;

  submitting = false;
  submitError = '';

  now = new Date();

  private stream: MediaStream | null = null;
  private loopTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private detectCanvas = document.createElement('canvas');
  private destroyed = false;
  private themeSub?: Subscription;

  constructor(
    private host: ElementRef<HTMLElement>,
    private api: EmployeePortalService,
    private themeSvc: EpThemeService,
  ) {}

  ngOnInit(): void {
    document.body.appendChild(this.host.nativeElement);
    document.body.style.overflow = 'hidden';
    this.themeSub = this.themeSvc.theme$.subscribe((t) => (this.isDark = t === 'dark'));
    this.clockTimer = setInterval(() => (this.now = new Date()), 1000);
    this.locate();
  }

  ngAfterViewInit(): void {
    void this.startCamera();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopLoop();
    this.stopCamera();
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.themeSub?.unsubscribe();
    document.body.style.overflow = '';
    this.host.nativeElement.remove();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.submitting) this.close();
  }

  // ── Camera ────────────────────────────────────────────────────────────

  async startCamera(): Promise<void> {
    this.cameraState = 'starting';
    this.cameraError = '';
    if (!navigator.mediaDevices?.getUserMedia) {
      this.cameraState = 'error';
      this.cameraError = 'Camera is not available. Open the portal over HTTPS in Chrome, Edge or Safari.';
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (this.destroyed) {
        this.stopCamera();
        return;
      }
      const video = this.videoRef?.nativeElement;
      if (!video) return;
      video.srcObject = this.stream;
      await video.play();
      this.cameraState = 'ready';
      this.scheduleDetect(0);
    } catch (e) {
      const name = (e as { name?: string })?.name;
      this.cameraState = 'error';
      this.cameraError =
        name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access for this site and try again.'
          : name === 'NotFoundError'
            ? 'No camera found on this device.'
            : name === 'NotReadableError'
              ? 'Camera is being used by another app. Close it and try again.'
              : 'Could not start the camera.';
    }
  }

  private stopCamera(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  // ── Face detection loop ───────────────────────────────────────────────

  private scheduleDetect(delay = DETECT_INTERVAL_MS): void {
    this.stopLoop();
    this.loopTimer = setTimeout(() => void this.detectOnce(), delay);
  }

  private stopLoop(): void {
    if (this.loopTimer) clearTimeout(this.loopTimer);
    this.loopTimer = null;
  }

  private async detectOnce(): Promise<void> {
    if (this.destroyed || this.capturedUrl || this.cameraState !== 'ready') return;
    const video = this.videoRef?.nativeElement;
    if (!video || !video.videoWidth) {
      this.scheduleDetect();
      return;
    }
    // Detect on a small frame for speed.
    const w = 360;
    const h = Math.round((video.videoHeight / video.videoWidth) * w);
    const c = this.detectCanvas;
    c.width = w;
    c.height = h;
    c.getContext('2d')?.drawImage(video, 0, 0, w, h);

    const { faces, engine } = await detectFaces(c);
    if (this.destroyed || this.capturedUrl) return;

    if (engine === 'none') {
      this.faceState = 'unavailable';
    } else if (faces.length === 0) {
      this.faceState = 'none';
    } else if (faces.length > 1) {
      this.faceState = 'multiple';
    } else {
      const f = faces[0];
      const cx = (f.x + f.width / 2) / w;
      const cy = (f.y + f.height / 2) / h;
      if (f.width / w < 0.2) this.faceState = 'small';
      else if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.5) > 0.25) this.faceState = 'off-center';
      else this.faceState = 'ok';
    }
    this.faceOkStreak = this.faceState === 'ok' ? this.faceOkStreak + 1 : 0;
    this.scheduleDetect();
  }

  get faceReady(): boolean {
    return (this.faceState === 'ok' && this.faceOkStreak >= FACE_OK_STREAK) || this.faceState === 'unavailable';
  }

  get faceMessage(): string {
    switch (this.faceState) {
      case 'loading':
        return 'Starting face detection…';
      case 'none':
        return 'No face detected. Look at the camera.';
      case 'multiple':
        return 'Only one person should be in the frame.';
      case 'small':
        return 'Move a little closer to the camera.';
      case 'off-center':
        return 'Keep your face inside the circle.';
      case 'ok':
        return this.faceReady ? 'Face detected. You can capture now.' : 'Face detected. Hold still…';
      case 'unavailable':
        return 'Face check is not supported on this browser. Your photo will still be captured.';
    }
  }

  // ── Location ──────────────────────────────────────────────────────────

  locate(): void {
    this.locState = 'locating';
    this.locError = '';
    if (!navigator.geolocation) {
      this.locState = 'error';
      this.locError = 'Location is not supported by this browser.';
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (this.destroyed) return;
        this.coords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        };
        this.locState = 'ok';
      },
      (err) => {
        if (this.destroyed) return;
        this.coords = null;
        this.locState = 'error';
        this.locError =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Allow location access and retry.'
            : err.code === err.TIMEOUT
              ? 'Location timed out. Move near a window and retry.'
              : 'Could not get your location.';
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  get mapsUrl(): string {
    return this.coords
      ? `https://www.google.com/maps?q=${this.coords.latitude},${this.coords.longitude}`
      : '';
  }

  // ── Capture / submit ──────────────────────────────────────────────────

  get canCapture(): boolean {
    return this.cameraState === 'ready' && this.faceReady && !this.capturedUrl;
  }

  get canSubmit(): boolean {
    return !!this.capturedBlob && this.locState === 'ok' && !this.submitting;
  }

  capture(): void {
    const video = this.videoRef?.nativeElement;
    if (!video || !this.canCapture) return;
    const c = document.createElement('canvas');
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext('2d')?.drawImage(video, 0, 0, c.width, c.height);
    this.stopLoop();
    c.toBlob(
      (blob) => {
        if (!blob) return;
        this.capturedBlob = blob;
        this.capturedUrl = URL.createObjectURL(blob);
        this.submitError = '';
      },
      'image/jpeg',
      0.85,
    );
  }

  retake(): void {
    if (this.capturedUrl) URL.revokeObjectURL(this.capturedUrl);
    this.capturedUrl = null;
    this.capturedBlob = null;
    this.submitError = '';
    this.faceOkStreak = 0;
    this.faceState = 'loading';
    this.scheduleDetect(0);
  }

  submit(): void {
    if (!this.canSubmit || !this.capturedBlob || !this.coords) return;
    this.submitting = true;
    this.submitError = '';
    this.api.markAttendance(this.coords.latitude, this.coords.longitude, this.capturedBlob).subscribe({
      next: () => {
        this.submitting = false;
        this.done.emit(this.mode);
      },
      error: (err: { error?: { message?: string }; message?: string }) => {
        this.submitting = false;
        this.submitError = err?.error?.message || err?.message || 'Could not mark attendance.';
      },
    });
  }

  close(): void {
    this.closed.emit();
  }
}
