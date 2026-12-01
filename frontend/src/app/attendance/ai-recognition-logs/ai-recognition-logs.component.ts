import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Notyf } from 'notyf';
import { FaceAttendanceService } from '../../services/face-attendance.service';
import { SearchPaginationComponent } from '../../master/search-pagination/search-pagination.component';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-ai-recognition-logs',
  standalone: true,
  imports: [CommonModule, FormsModule, SearchPaginationComponent],
  templateUrl: './ai-recognition-logs.component.html',
  styleUrl: './ai-recognition-logs.component.css',
})
export class AiRecognitionLogsComponent implements OnInit, OnDestroy {
  notyf = new Notyf();
  logs: any[] = [];
  totalItems = 0;
  filterStatus = '';
  unknownOnly = false;
  searchTerm = '';

  pageSize = 15;
  currentPage = 1;
  previewSrc: string | null = null;
  loading = false;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  statuses = [
    '',
    'matched',
    'attendance_written',
    'duplicate_skipped',
    'attendance_failed',
    'unknown',
  ];

  constructor(
    private faceApi: FaceAttendanceService,
    private router: Router,
    private route: ActivatedRoute,
  ) {}

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    if (q.get('unknown') === '1') {
      this.unknownOnly = true;
    }
    const status = q.get('status');
    if (status && this.statuses.includes(status)) {
      this.filterStatus = status;
    }
    this.load(true);
  }

  ngOnDestroy(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
  }

  /** Apply filters / status — always reset to page 1 */
  applyFilters(): void {
    this.load(true);
  }

  load(resetPage = false): void {
    if (resetPage) this.currentPage = 1;
    this.loading = true;
    const body: any = {
      page: this.currentPage,
      limit: this.pageSize,
      search: (this.searchTerm || '').trim() || undefined,
    };
    if (this.unknownOnly) {
      body.unknownOnly = true;
    } else if (this.filterStatus) {
      body.processingStatus = this.filterStatus;
    }
    this.faceApi.recognitionLogs(body).subscribe({
      next: (res) => this.apply(res),
      error: () => {
        this.loading = false;
        this.notyf.error('Failed to load');
      },
    });
  }

  onSearch(term: string): void {
    this.searchTerm = term || '';
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(true), 300);
  }

  onPageChange(page: number): void {
    this.currentPage = page;
    this.load(false);
  }

  onPageSizeChange(size: number): void {
    this.pageSize = size;
    this.load(true);
  }

  /** Face crop saved by the recognition service (`upload/ai-face/<file>`). */
  imageUrl(log: any): string | null {
    const raw = String(log?.evidencePath || '').trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return raw;
    const name = raw.split(/[/\\]/).pop() || '';
    if (!name || !/\.(jpe?g|png|webp)$/i.test(name)) return null;
    const api = String(environment.apiUrl || '').replace(/\/+$/, '');
    const root = api.replace(/\/api$/, '');
    return `${root}/upload/ai-face/${encodeURIComponent(name)}`;
  }

  openPreview(src: string | null): void {
    if (src) this.previewSrc = src;
  }

  closePreview(): void {
    this.previewSrc = null;
  }

  /** Prefer DB seenCount; fall back to `seen_count=N` inside rawMessage. */
  displaySeenCount(log: any): number {
    const fromDb = Number(log?.seenCount);
    if (Number.isFinite(fromDb) && fromDb > 0) return fromDb;
    const msg = String(log?.rawMessage || '');
    const m = msg.match(/seen_count\s*=\s*(\d+)/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 1;
  }

  private apply(res: any): void {
    this.loading = false;
    if (res?.status === 'expired') {
      this.router.navigate(['login']);
      return;
    }
    if (res?.status) {
      const payload = res.data;
      // New paginated shape: { rows, total, page, limit }
      if (payload && Array.isArray(payload.rows)) {
        this.logs = payload.rows;
        this.totalItems = Number(payload.total) || 0;
        if (payload.page) this.currentPage = Number(payload.page) || this.currentPage;
      } else if (Array.isArray(payload)) {
        // Backward compatible flat array
        this.logs = payload;
        this.totalItems = payload.length;
      } else {
        this.logs = [];
        this.totalItems = 0;
      }
    } else {
      this.notyf.error(res?.message || 'Failed');
    }
  }
}
