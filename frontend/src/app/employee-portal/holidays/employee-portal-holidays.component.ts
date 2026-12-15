import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Notyf } from 'notyf';
import { EmployeePortalService } from '../services/employee-portal.service';
import { environment } from '../../../environments/environment';
import { EpPageHeroComponent } from '../shared/ep-page-hero.component';

/** Colour family used for a holiday type (chips, calendar pills, badges). */
export type HolidayTone = 'green' | 'blue' | 'amber' | 'violet' | 'teal' | 'slate';

interface CalendarCell {
  day: number;
  iso: string;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  holidays: Record<string, unknown>[];
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function isoOfDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Component({
  selector: 'app-employee-portal-holidays',
  standalone: true,
  imports: [EpPageHeroComponent, CommonModule],
  templateUrl: './employee-portal-holidays.component.html',
  styleUrl: './employee-portal-holidays.component.css',
})
export class EmployeePortalHolidaysComponent implements OnInit {
  loading = true;
  list: Record<string, unknown>[] = [];
  /** `null` = show all types */
  selectedType: string | null = null;
  private notyf = new Notyf();

  /** Month shown in the calendar. */
  viewYear = new Date().getFullYear();
  viewMonth = new Date().getMonth(); // 0-11
  /** Day clicked in the calendar / list (YYYY-MM-DD). */
  selectedIso: string | null = null;

  readonly weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  readonly monthShort = MONTH_SHORT;
  readonly todayIso = isoOfDate(new Date());

  constructor(private api: EmployeePortalService) {}

  ngOnInit(): void {
    this.api.getHolidays().subscribe({
      next: (rows) => {
        this.loading = false;
        this.list = (rows as Record<string, unknown>[]) || [];
        this.selectedType = null;
      },
      error: (e: Error) => {
        this.loading = false;
        this.notyf.error(e.message || 'Could not load holidays');
      },
    });
  }

  // ── Data helpers ──────────────────────────────────────────────────────

  get uniqueTypes(): string[] {
    const set = new Set<string>();
    for (const h of this.list) set.add(this.typeLabel(h));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  /** All holidays (sorted by date) matching the type filter. */
  get displayList(): Record<string, unknown>[] {
    const sorted = [...this.list].sort((a, b) => this.isoOf(a).localeCompare(this.isoOf(b)));
    if (this.selectedType === null) return sorted;
    return sorted.filter((h) => this.typeLabel(h) === this.selectedType);
  }

  typeLabel(h: Record<string, unknown>): string {
    return String(h['holiday_type_name'] ?? '').trim() || 'Unspecified';
  }

  typeCount(type: string | null): number {
    if (type === null) return this.list.length;
    return this.list.filter((h) => this.typeLabel(h) === type).length;
  }

  /** Holiday date as local YYYY-MM-DD (no timezone shift). */
  isoOf(h: Record<string, unknown>): string {
    const raw = String(h['date'] ?? '');
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? '' : isoOfDate(d);
  }

  /** Date object at local midnight for display pipes. */
  dateOf(h: Record<string, unknown>): Date | null {
    const iso = this.isoOf(h);
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  isPast(h: Record<string, unknown>): boolean {
    const iso = this.isoOf(h);
    return !!iso && iso < this.todayIso;
  }

  daysUntil(h: Record<string, unknown>): number {
    const d = this.dateOf(h);
    if (!d) return 0;
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - t.getTime()) / 86400000);
  }

  tone(type: string): HolidayTone {
    const t = type.toLowerCase();
    if (t.includes('gazetted') || t.includes('public') || t.includes('national')) return 'green';
    if (t.includes('restricted')) return 'blue';
    if (t.includes('optional') || t.includes('festival')) return 'amber';
    if (t.includes('substitute') || t.includes('regional')) return 'violet';
    if (t.includes('religious')) return 'teal';
    return 'slate';
  }

  badgeClass(type: string): string {
    return `ep-hol-badge ep-hol-tone--${this.tone(type)}`;
  }

  holidayIcon(type: string): string {
    const t = type.toLowerCase();
    if (t.includes('public')) return '🎉';
    if (t.includes('optional')) return '🌟';
    if (t.includes('regional')) return '🗺️';
    if (t.includes('national')) return '🇮🇳';
    if (t.includes('religious')) return '🙏';
    if (t.includes('festival')) return '🪔';
    return '📅';
  }

  holidayImageUrl(h: Record<string, unknown>): string {
    const filename = String(h['image'] ?? '').trim();
    if (!filename) return '';
    if (filename.startsWith('http://') || filename.startsWith('https://')) return filename;
    const serverRoot = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${serverRoot}/${filename}`;
  }

  /** Image URLs that failed to load — those rows show initials instead. */
  private failedImages = new Set<string>();

  showHolidayImage(h: Record<string, unknown>): boolean {
    const url = this.holidayImageUrl(h);
    return !!url && !this.failedImages.has(url);
  }

  onHolidayImageError(h: Record<string, unknown>): void {
    this.failedImages.add(this.holidayImageUrl(h));
  }

  /** Fallback avatar text: "Republic Day" → "RD", "Holi" → "HI". */
  holidayInitials(h: Record<string, unknown>): string {
    const name = String(h['holiday_name'] ?? '').trim();
    if (!name) return '?';
    const words = name.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    const w = words[0];
    return (w.length > 1 ? w[0] + w[w.length - 1] : w[0]).toUpperCase();
  }

  selectFilter(type: string | null): void {
    this.selectedType = type;
  }

  // ── Summary cards ─────────────────────────────────────────────────────

  get upcomingList(): Record<string, unknown>[] {
    return this.displayList.filter((h) => !this.isPast(h));
  }

  get nextHoliday(): Record<string, unknown> | null {
    return this.upcomingList[0] ?? null;
  }

  /** Holidays already passed (respecting the type filter). */
  get pastCount(): number {
    return this.displayList.length - this.upcomingList.length;
  }

  get yearProgressPct(): number {
    const total = this.displayList.length;
    return total ? Math.round((this.pastCount / total) * 100) : 0;
  }

  /** Holiday list grouped by month (for the side list). */
  get groupedList(): { key: string; label: Date; items: Record<string, unknown>[] }[] {
    const groups: { key: string; label: Date; items: Record<string, unknown>[] }[] = [];
    for (const h of this.displayList) {
      const iso = this.isoOf(h);
      const key = iso.slice(0, 7);
      let g = groups.find((x) => x.key === key);
      if (!g) {
        const [y, m] = key.split('-').map(Number);
        g = { key, label: new Date(y || this.viewYear, (m || 1) - 1, 1), items: [] };
        groups.push(g);
      }
      g.items.push(h);
    }
    return groups;
  }

  /** Tone of the first holiday on a calendar day (cell tint). */
  cellTone(cell: CalendarCell): HolidayTone | null {
    return cell.holidays.length ? this.tone(this.typeLabel(cell.holidays[0])) : null;
  }

  /** Next upcoming holiday after the month shown (for the empty month state). */
  get nextAfterViewMonth(): Record<string, unknown> | null {
    const lastIso = isoOfDate(new Date(this.viewYear, this.viewMonth + 1, 0));
    return this.displayList.find((h) => this.isoOf(h) > lastIso) ?? null;
  }

  // ── Calendar ──────────────────────────────────────────────────────────

  get viewMonthDate(): Date {
    return new Date(this.viewYear, this.viewMonth, 1);
  }

  private get holidaysByIso(): Map<string, Record<string, unknown>[]> {
    const map = new Map<string, Record<string, unknown>[]>();
    for (const h of this.displayList) {
      const iso = this.isoOf(h);
      if (!iso) continue;
      const arr = map.get(iso) ?? [];
      arr.push(h);
      map.set(iso, arr);
    }
    return map;
  }

  get calendarCells(): CalendarCell[] {
    const byIso = this.holidaysByIso;
    const first = new Date(this.viewYear, this.viewMonth, 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    const daysInMonth = new Date(this.viewYear, this.viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((first.getDay() + daysInMonth) / 7) * 7;
    const cells: CalendarCell[] = [];
    for (let i = 0; i < totalCells; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = isoOfDate(d);
      cells.push({
        day: d.getDate(),
        iso,
        inMonth: d.getMonth() === this.viewMonth,
        isToday: iso === this.todayIso,
        isWeekend: d.getDay() === 0 || d.getDay() === 6,
        holidays: byIso.get(iso) ?? [],
      });
    }
    return cells;
  }

  /** Holidays in the month shown in the calendar. */
  get monthHolidays(): Record<string, unknown>[] {
    const prefix = `${this.viewYear}-${String(this.viewMonth + 1).padStart(2, '0')}`;
    return this.displayList.filter((h) => this.isoOf(h).startsWith(prefix));
  }

  /** Count per month of the year shown, for the year strip. */
  get yearStrip(): { month: number; count: number }[] {
    const counts = new Array(12).fill(0);
    for (const h of this.displayList) {
      const iso = this.isoOf(h);
      if (iso.startsWith(`${this.viewYear}-`)) counts[Number(iso.slice(5, 7)) - 1]++;
    }
    return counts.map((count, month) => ({ month, count }));
  }

  prevMonth(): void {
    if (this.viewMonth === 0) {
      this.viewMonth = 11;
      this.viewYear--;
    } else {
      this.viewMonth--;
    }
  }

  nextMonth(): void {
    if (this.viewMonth === 11) {
      this.viewMonth = 0;
      this.viewYear++;
    } else {
      this.viewMonth++;
    }
  }

  goToday(): void {
    const t = new Date();
    this.viewYear = t.getFullYear();
    this.viewMonth = t.getMonth();
    this.selectedIso = this.todayIso;
  }

  goToMonth(month: number): void {
    this.viewMonth = month;
  }

  selectCell(cell: CalendarCell): void {
    if (!cell.inMonth) {
      const [y, m] = cell.iso.split('-').map(Number);
      this.viewYear = y;
      this.viewMonth = m - 1;
    }
    this.selectedIso = cell.iso;
  }

  /** Jump the calendar to a holiday from the list. */
  focusHoliday(h: Record<string, unknown>): void {
    const iso = this.isoOf(h);
    if (!iso) return;
    const [y, m] = iso.split('-').map(Number);
    this.viewYear = y;
    this.viewMonth = m - 1;
    this.selectedIso = iso;
  }

  trackIso(_: number, cell: CalendarCell): string {
    return cell.iso;
  }
}
