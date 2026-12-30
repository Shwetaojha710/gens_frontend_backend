import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgApexchartsModule } from 'ng-apexcharts';
import {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexFill,
  ApexGrid,
  ApexLegend,
  ApexNonAxisChartSeries,
  ApexPlotOptions,
  ApexResponsive,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
  ApexStroke,
} from 'ng-apexcharts';
import { Notyf } from 'notyf';
import { environment } from '../../../environments/environment';
import { EmployeePortalService } from '../services/employee-portal.service';
import { EpThemeService } from '../services/ep-theme.service';
import { EpPageHeroComponent } from '../shared/ep-page-hero.component';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

type EpDonutOptions = Partial<{
  series: ApexNonAxisChartSeries;
  chart: ApexChart;
  labels: string[];
  colors: string[];
  dataLabels: ApexDataLabels;
  legend: ApexLegend;
  plotOptions: ApexPlotOptions;
  responsive: ApexResponsive[];
  stroke: ApexStroke;
  tooltip: ApexTooltip;
}>;

type EpBarOptions = Partial<{
  series: ApexAxisChartSeries;
  chart: ApexChart;
  dataLabels: ApexDataLabels;
  plotOptions: ApexPlotOptions;
  xaxis: ApexXAxis;
  yaxis: ApexYAxis;
  colors: string[];
  fill: ApexFill;
  grid: ApexGrid;
  tooltip: ApexTooltip;
}>;

@Component({
  selector: 'app-employee-portal-attendance',
  standalone: true,
  imports: [EpPageHeroComponent, CommonModule, FormsModule, NgApexchartsModule],
  templateUrl: './employee-portal-attendance.component.html',
  styleUrl: './employee-portal-attendance.component.css',
})
export class EmployeePortalAttendanceComponent implements OnInit, OnDestroy {
  /** Light / dark theme (top-bar toggle) — charts re-render with matching colours. */
  isDark = false;
  private themeSub?: Subscription;

  month = new Date().getMonth() + 1;
  year = new Date().getFullYear();
  loading = false;
  rows: Record<string, unknown>[] = [];
  summary: Record<string, unknown> | null = null;
  /** Card / donut counts calculated by the backend (get-monthly-attendance → statusCounts). */
  statusCounts: Record<string, any> | null = null;
  profile: Record<string, unknown> | null = null;
  photoFailed = false;
  searchQuery = '';
  /** KPI filter: onTime | late | absent | leave | weekOff | null = all */
  statusFilter: string | null = null;
  readonly monthNames = MONTH_NAMES;
  donutOptions: EpDonutOptions = {};
  hoursChartOptions: EpBarOptions = {};
  private notyf = new Notyf();

  constructor(
    private api: EmployeePortalService,
    private themeSvc: EpThemeService,
  ) {}

  ngOnDestroy(): void {
    this.themeSub?.unsubscribe();
  }

  ngOnInit(): void {
    this.isDark = this.themeSvc.isDark;
    this.themeSub = this.themeSvc.theme$.subscribe((t) => {
      const dark = t === 'dark';
      if (dark === this.isDark) return;
      this.isDark = dark;
      if (!this.loading && this.rows.length) this.buildCharts();
    });
    this.loadProfile();
    this.load();
  }

  get periodLabel(): string {
    const m = this.monthNames[(this.month || 1) - 1] || '';
    return `${m} ${this.year}`;
  }

  get displayName(): string {
    const p = this.profile;
    if (p) {
      const n = [p['firstName'], p['lastName']].filter(Boolean).join(' ').trim();
      if (n) return n;
    }
    try {
      const u = JSON.parse(localStorage.getItem('empPortalUser') || '{}') as {
        firstName?: string;
        lastName?: string;
      };
      return [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || 'Employee';
    } catch {
      return 'Employee';
    }
  }

  get displayInitials(): string {
    const first = String(this.profile?.['firstName'] ?? '').trim();
    const last = String(this.profile?.['lastName'] ?? '').trim();
    if (first || last) {
      const a = first.charAt(0);
      const b = last.charAt(0) || first.charAt(1) || '';
      return `${a}${b}`.toUpperCase() || 'EP';
    }
    try {
      const u = JSON.parse(localStorage.getItem('empPortalUser') || '{}') as {
        firstName?: string;
        lastName?: string;
      };
      const f = String(u.firstName ?? '').trim();
      const l = String(u.lastName ?? '').trim();
      if (f || l) {
        return `${f.charAt(0)}${l.charAt(0) || f.charAt(1) || ''}`.toUpperCase();
      }
    } catch {
      /* ignore */
    }
    const name = this.displayName.trim();
    if (!name || name === 'Employee') return 'EP';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  get showPhoto(): boolean {
    return !!this.photoSrc && !this.photoFailed;
  }

  get photoSrc(): string | null {
    const raw = this.profile?.['profileImage'];
    const path = raw != null && String(raw).trim() !== '' ? String(raw).trim() : '';
    if (!path || path === 'null' || path === 'undefined' || path.endsWith('/')) return null;
    if (/^https?:\/\//i.test(path)) return path;
    const base = this.fileBase();
    const p = path.startsWith('/') ? path : `/${path}`;
    return `${base}${p}`;
  }

  onPhotoError(): void {
    this.photoFailed = true;
  }

  get empCode(): string {
    const v = this.profile?.['empCode'] ?? this.profile?.['employeeCode'];
    return v != null && String(v).trim() ? String(v).trim() : '—';
  }

  get designation(): string {
    for (const key of ['designation', 'designation_name', 'role']) {
      const v = this.profile?.[key];
      if (v != null && String(v).trim() && String(v).trim() !== '—') {
        const raw = String(v).trim();
        if (key === 'role') {
          const map: Record<string, string> = {
            manager: 'Manager',
            director: 'Director',
            employee: 'Employee',
            hr: 'HR',
          };
          return map[raw.toLowerCase()] || raw.replace(/_/g, ' ');
        }
        return raw;
      }
    }
    return '—';
  }

  get filteredRows(): Record<string, unknown>[] {
    let list = this.rows;
    if (this.statusFilter) {
      list = list.filter((r) => this.rowMatchesFilter(r, this.statusFilter!));
    }
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((r) => {
      const d = r['date'] != null ? String(r['date']).toLowerCase() : '';
      const status = this.statusDisplay(this.rowStatus(r)).toLowerCase();
      const remark = this.emptyDayNote(this.rowStatus(r)).toLowerCase();
      const cin = String(r['checkIn'] ?? '').toLowerCase();
      const cout = String(r['checkOut'] ?? '').toLowerCase();
      try {
        const dt = new Date(String(r['date']));
        const formatted = dt
          .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
          .toLowerCase();
        if (formatted.includes(q)) return true;
      } catch {
        /* ignore */
      }
      return (
        d.includes(q) ||
        status.includes(q) ||
        remark.includes(q) ||
        cin.includes(q) ||
        cout.includes(q)
      );
    });
  }

  get statusFilterLabel(): string {
    switch (this.statusFilter) {
      case 'onTime':
        return 'Present';
      case 'late':
        return 'Late';
      case 'absent':
        return 'Absent';
      case 'leave':
        return 'Leave';
      case 'weekOff':
        return 'Weekly Off';
      default:
        return '';
    }
  }

  toggleStatusFilter(filter: string): void {
    this.statusFilter = this.statusFilter === filter ? null : filter;
    setTimeout(() => {
      document.getElementById('ep-att-daily-log')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  }

  clearStatusFilter(): void {
    this.statusFilter = null;
  }

  private rowMatchesFilter(row: Record<string, unknown>, filter: string): boolean {
    const cat = this.statusCategory(this.rowStatus(row));
    if (filter === 'onTime') return cat === 'onTime' || cat === 'halfDay';
    if (filter === 'weekOff') return cat === 'weekOff' || cat === 'holiday';
    return cat === filter;
  }

  get attendanceStats(): {
    total: number;
    onTime: number;
    late: number;
    absent: number;
    weekOff: number;
    leave: number;
  } {
    // Backend count (preferred). The local count below is only a fallback for an older API.
    const c = this.statusCounts;
    if (c && typeof c['total'] === 'number') {
      return {
        total: c['total'],
        onTime: Number(c['present'] || 0),
        late: Number(c['late'] || 0),
        absent: Number(c['absent'] || 0),
        weekOff: Number(c['weekOff'] || 0),
        leave: Number(c['leave'] || 0),
      };
    }
    const acc = {
      onTime: 0,
      late: 0,
      absent: 0,
      weekOff: 0,
      holiday: 0,
      leave: 0,
      halfDay: 0,
      other: 0,
    };
    for (const r of this.rows) {
      const cat = this.statusCategory(String(r['status'] ?? ''));
      switch (cat) {
        case 'onTime':
          acc.onTime++;
          break;
        case 'late':
          acc.late++;
          break;
        case 'absent':
          acc.absent++;
          break;
        case 'weekOff':
          acc.weekOff++;
          break;
        case 'holiday':
          acc.holiday++;
          break;
        case 'leave':
          acc.leave++;
          break;
        case 'halfDay':
          acc.halfDay++;
          break;
        default:
          acc.other++;
      }
    }
    return {
      total: this.rows.length,
      onTime: acc.onTime + acc.halfDay,
      late: acc.late,
      absent: acc.absent,
      weekOff: acc.weekOff + acc.holiday,
      leave: acc.leave,
    };
  }

  get totalWorkingHoursLabel(): string {
    const fromApi = this.summary?.['totalWorkingHoursLabel'];
    if (fromApi != null && String(fromApi).trim()) return String(fromApi);
    let total = 0;
    for (const r of this.rows) {
      const h = Number(r['workedHours']);
      if (Number.isFinite(h) && h > 0) total += h;
    }
    if (total <= 0) return '0 hr 0 min';
    const totalMin = Math.round(total * 60);
    return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
  }

  workedHoursDisplay(row: Record<string, unknown>): string {
    const label = row['workedHoursLabel'];
    if (label != null && String(label).trim()) {
      const text = String(label).trim();
      if (text !== '0 hr 0 min') return text;
      const h = Number(row['workedHours']);
      if (!Number.isFinite(h) || h <= 0) return '—';
      return text;
    }
    const h = Number(row['workedHours']);
    if (!Number.isFinite(h) || h <= 0) return '—';
    const totalMin = Math.round(h * 60);
    return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
  }

  statusCategory(status: string): string {
    const s = (status || '').toLowerCase();
    if (s.includes('week off')) return 'weekOff';
    if (s.includes('gazetted') || s.includes('holiday')) return 'holiday';
    if (
      s.includes('leave - first half') ||
      s.includes('leave - second half') ||
      s.includes('leave - full day') ||
      s.includes('on leave') ||
      s.startsWith('leave') ||
      s.includes('first half') ||
      s.includes('second half')
    ) {
      return 'leave';
    }
    if (s.includes('absent')) return 'absent';
    if (s.includes('half day')) return 'halfDay';
    if (s.includes('late')) return 'late';
    if (s.includes('on time') || s === 'present') return 'onTime';
    return 'other';
  }

  rowStatus(row: Record<string, unknown>): string {
    return String(row['status'] ?? '');
  }

  emptyDayNote(status: string): string {
    const cat = this.statusCategory(status);
    if (cat === 'weekOff') return 'Weekly off';
    if (cat === 'holiday') return 'Holiday';
    if (cat === 'leave') {
      const s = (status || '').toLowerCase();
      if (s.includes('first half')) return 'Leave · First Half';
      if (s.includes('second half')) return 'Leave · Second Half';
      if (s.includes('full day') || s.includes('on leave')) return 'Leave · Full Day';
      return 'On leave';
    }
    if (cat === 'absent') return 'No check-in';
    if (cat === 'late') return 'Late check-in';
    if (cat === 'halfDay') return 'Half day';
    return '';
  }

  remarksFor(row: Record<string, unknown>): string {
    const status = this.rowStatus(row);
    const cat = this.statusCategory(status);
    // Keep status remarks for off / leave / absent even if punches exist (half-day leave etc.)
    if (cat === 'weekOff' || cat === 'holiday' || cat === 'leave' || cat === 'absent') {
      return this.emptyDayNote(status);
    }
    if (cat === 'late' || cat === 'halfDay') {
      return this.emptyDayNote(status);
    }
    return '';
  }

  statusDisplay(status: string): string {
    const raw = String(status || '').trim();
    if (!raw) return '—';
    const s = raw.toLowerCase();
    if (s === 'present' || s === 'on time') return 'Present';
    if (s === 'gazetted holiday') return 'Gazetted Holiday';
    if (s === 'week off') return 'Weekly Off';
    if (s === 'leave - full day' || s === 'on leave') return 'Leave · Full Day';
    if (s === 'leave - first half') return 'Leave · First Half';
    if (s === 'leave - second half') return 'Leave · Second Half';
    if (s.startsWith('leave - first half ·')) {
      return raw.replace(/^Leave - First Half/i, 'Leave · 1st Half');
    }
    if (s.startsWith('leave - second half ·')) {
      return raw.replace(/^Leave - Second Half/i, 'Leave · 2nd Half');
    }
    return raw;
  }

  statusBadgeClass(status: string): string {
    const cat = this.statusCategory(status);
    const map: Record<string, string> = {
      onTime: 'ep-att-badge ep-att-badge--ontime',
      late: 'ep-att-badge ep-att-badge--late',
      absent: 'ep-att-badge ep-att-badge--absent',
      weekOff: 'ep-att-badge ep-att-badge--weekoff',
      holiday: 'ep-att-badge ep-att-badge--holiday',
      leave: 'ep-att-badge ep-att-badge--leave',
      halfDay: 'ep-att-badge ep-att-badge--half',
      other: 'ep-att-badge ep-att-badge--neutral',
    };
    return map[cat] || map['other'];
  }

  loadProfile(): void {
    this.api.getEmpDetails().subscribe({
      next: (data) => {
        this.photoFailed = false;
        this.profile = data as Record<string, unknown>;
      },
      error: () => {
        this.photoFailed = false;
        this.profile = null;
      },
    });
  }

  load(): void {
    this.loading = true;
    this.api.getMonthlyAttendance(this.month, this.year).subscribe({
      next: (raw: unknown) => {
        this.loading = false;
        const r = raw as {
          AttendanceList?: { data?: Record<string, unknown>[] }[];
          summary?: Record<string, unknown>;
          statusCounts?: Record<string, any>;
        };
        this.rows = r.AttendanceList?.[0]?.data || [];
        this.summary = r.summary || null;
        this.statusCounts = r.statusCounts || null;
        this.searchQuery = '';
        this.statusFilter = null;
        this.buildCharts();
      },
      error: (err: Error) => {
        this.loading = false;
        this.rows = [];
        this.summary = null;
        this.statusCounts = null;
        this.donutOptions = {};
        this.hoursChartOptions = {};
        this.notyf.error(err.message || 'Could not load attendance.');
      },
    });
  }

  exportCsv(): void {
    const rows = this.filteredRows;
    if (!rows.length) {
      this.notyf.error('Nothing to export.');
      return;
    }
    const header = ['Date', 'Day', 'Status', 'Check-in', 'Check-out', 'Working Hours', 'Remarks'];
    const lines = [header.join(',')];
    for (const r of rows) {
      const d = r['date'] != null ? new Date(String(r['date'])) : null;
      const dateStr = d && !Number.isNaN(d.getTime())
        ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
        : '';
      const dayStr = d && !Number.isNaN(d.getTime())
        ? d.toLocaleDateString('en-GB', { weekday: 'short' })
        : '';
      const cells = [
        dateStr,
        dayStr,
        this.statusDisplay(this.rowStatus(r)),
        String(r['checkIn'] ?? ''),
        String(r['checkOut'] ?? ''),
        this.workedHoursDisplay(r) === '—' ? '' : this.workedHoursDisplay(r),
        this.remarksFor(r),
      ].map((c) => `"${String(c).replace(/"/g, '""')}"`);
      lines.push(cells.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${this.monthNames[this.month - 1]}-${this.year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private fileBase(): string {
    const fromLs = localStorage.getItem('empPortalBaseUrl');
    if (fromLs?.trim()) return fromLs.replace(/\/$/, '');
    return environment.apiUrl.replace(/\/?api\/?$/i, '').replace(/\/$/, '');
  }

  private parseDayHours(row: Record<string, unknown>): number {
    const h = Number(row['workedHours']);
    return Number.isFinite(h) && h > 0 ? Math.round(h * 100) / 100 : 0;
  }

  private hoursLabelShort(hours: number): string {
    if (!hours || hours <= 0) return '';
    const totalMin = Math.round(hours * 60);
    const hh = Math.floor(totalMin / 60);
    const mm = totalMin % 60;
    return `${hh}:${String(mm).padStart(2, '0')}`;
  }

  private buildCharts(): void {
    const stats = this.attendanceStats;
    const donutLabels = ['Present', 'Absent', 'Late', 'Leave', 'Weekly Off'];
    const donutSeries = [stats.onTime, stats.absent, stats.late, stats.leave, stats.weekOff];
    const donutColors = ['#22c55e', '#ef4444', '#eab308', '#a855f7', '#3b82f6'];
    const total = stats.total || 1;
    const textStrong = this.isDark ? '#f1f5f9' : '#0f2942';
    const textMuted = this.isDark ? '#94a3b8' : '#64748b';
    const legendText = this.isDark ? '#cbd5e1' : '#334155';

    this.donutOptions = {
      series: donutSeries,
      chart: {
        type: 'donut',
        height: 280,
        fontFamily: 'inherit',
        toolbar: { show: false },
        foreColor: textMuted,
      },
      labels: donutLabels,
      colors: donutColors,
      dataLabels: { enabled: false },
      legend: {
        position: 'right',
        fontSize: '13px',
        formatter: (seriesName: string, opts?: { seriesIndex?: number; w?: { globals?: { series?: number[] } } }) => {
          const idx = opts?.seriesIndex ?? 0;
          const val = opts?.w?.globals?.series?.[idx] ?? 0;
          const pct = ((Number(val) / total) * 100).toFixed(1);
          return `${seriesName}  ${pct}%`;
        },
        labels: { colors: [legendText] },
        itemMargin: { vertical: 6 },
      },
      plotOptions: {
        pie: {
          donut: {
            size: '68%',
            labels: {
              show: true,
              name: { show: true, fontSize: '13px', color: textMuted, offsetY: 18 },
              value: {
                show: true,
                fontSize: '22px',
                fontWeight: 700,
                color: textStrong,
                offsetY: -8,
                formatter: () => String(stats.total),
              },
              total: {
                show: true,
                label: 'Days',
                fontSize: '13px',
                color: textMuted,
                formatter: () => String(stats.total),
              },
            },
          },
        },
      },
      stroke: { colors: [this.isDark ? '#111d3a' : '#ffffff'] },
      tooltip: {
        theme: this.isDark ? 'dark' : 'light',
        y: {
          formatter: (val: number) => `${val} day(s)`,
        },
      },
      responsive: [
        {
          breakpoint: 768,
          options: {
            chart: { height: 300 },
            legend: { position: 'bottom' },
          },
        },
      ],
    };

    const sorted = [...this.rows].sort(
      (a, b) => new Date(String(a['date'])).getTime() - new Date(String(b['date'])).getTime(),
    );
    const categories = sorted.map((r) => {
      const d = new Date(String(r['date']));
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    });
    const hoursData = sorted.map((r) => this.parseDayHours(r));

    this.hoursChartOptions = {
      series: [{ name: 'Working hours', data: hoursData }],
      chart: {
        type: 'bar',
        height: 280,
        fontFamily: 'inherit',
        toolbar: { show: false },
        zoom: { enabled: false },
        foreColor: textMuted,
      },
      plotOptions: {
        bar: {
          borderRadius: 6,
          columnWidth: sorted.length > 20 ? '55%' : '42%',
        },
      },
      dataLabels: {
        enabled: true,
        formatter: (val: string | number | number[]) => {
          const n = typeof val === 'number' ? val : Number(val);
          return this.hoursLabelShort(n);
        },
        offsetY: -18,
        style: {
          fontSize: '11px',
          fontWeight: 700,
          colors: [textStrong],
        },
      },
      xaxis: {
        categories,
        labels: {
          rotate: -35,
          rotateAlways: sorted.length > 12,
          style: { colors: textMuted, fontSize: '11px' },
        },
        axisBorder: { show: false },
        axisTicks: { show: false },
      },
      yaxis: {
        min: 0,
        max: 12,
        tickAmount: 6,
        labels: {
          style: { colors: textMuted },
          formatter: (v: number) => `${v}h`,
        },
      },
      colors: [this.isDark ? '#22d3ee' : '#14b8a6'],
      fill: {
        type: 'gradient',
        gradient: {
          shade: this.isDark ? 'dark' : 'light',
          type: 'vertical',
          shadeIntensity: 0.35,
          gradientToColors: [this.isDark ? '#0891b2' : '#0d9488'],
          inverseColors: false,
          opacityFrom: 1,
          opacityTo: 0.85,
          stops: [0, 100],
        },
      },
      grid: {
        borderColor: this.isDark ? 'rgba(148, 163, 184, 0.16)' : '#e2e8f0',
        strokeDashArray: 4,
        padding: { top: 16 },
      },
      tooltip: {
        theme: this.isDark ? 'dark' : 'light',
        y: {
          formatter: (val: number) => {
            if (!val) return '0 hr';
            const totalMin = Math.round(val * 60);
            return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
          },
        },
      },
    };
  }
}
