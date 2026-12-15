import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { Notyf } from 'notyf';
import { EmployeePortalService } from '../services/employee-portal.service';

/** Match API logic in AppapplyForLeave (moment diff + half-day adjustments). */
function calcLeaveDays(
  fromIso: string,
  toIso: string,
  durationType: string,
  toDurationType: string,
): number {
  if (!fromIso || !toIso) return 0;
  const from = new Date(`${fromIso}T12:00:00`);
  const to = new Date(`${toIso}T12:00:00`);
  if (Number.isNaN(+from) || Number.isNaN(+to) || to < from) return 0;
  const msDay = 86400000;
  let days = Math.round((+to - +from) / msDay) + 1;
  if (fromIso === toIso) {
    return durationType === 'full' ? 1 : 0.5;
  }
  if (durationType === 'first_half' || durationType === 'second_half') days -= 0.5;
  if (toDurationType === 'first_half' || toDurationType === 'second_half') days -= 0.5;
  return Math.max(0, days);
}

@Component({
  selector: 'app-employee-portal-leave',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule],
  templateUrl: './employee-portal-leave.component.html',
  styleUrl: './employee-portal-leave.component.css',
})
export class EmployeePortalLeaveComponent implements OnInit {
  /** Short month labels for the period selector. */
  readonly monthShort = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  types: { value: string; label: string; leaveCode?: string; allowedPerYear?: number }[] = [];
  compOffList: { id: string; earnedDate: string; remainingDays: number }[] = [];
  compOffListLoading = false;
  selectedCompOffIds: string[] = [];
  leaveBalances: { name: string; code: string; available_leave: number; total_leave: number; used_leave?: number }[] = [];
  leaveBalanceLoading = false;
  /** Full list from API (self + team rows when the user is a lead/manager). */
  leavesAll: unknown[] = [];
  /** Which slice of {@link leavesAll} the table shows. */
  listTab: 'my' | 'team' = 'my';
  month: string = String(new Date().getMonth() + 1);
  year: string = String(new Date().getFullYear());
  readonly yearOptions: number[] = (() => {
    const cur = new Date().getFullYear();
    return Array.from({ length: cur - 2019 }, (_, i) => cur - i);
  })();
  loading = false;
  pageSize = 5;
  currentPage = 1;
  searchQuery = '';
  readonly pageSizeOptions = [5, 10, 25, 50];
  selectedLeaveTypeFilter = '';
  historyLeaveTypeId = '';
  historyMonth = '';
  historyYear = '';
  historyResults: unknown[] = [];
  historyLoading = false;
  historySearched = false;
  historyPage = 1;
  historyPageSize = 5;
  readonly historyYearOptions: number[] = (() => {
    const cur = new Date().getFullYear();
    return Array.from({ length: cur - 2019 }, (_, i) => cur - i);
  })();
  submitting = false;
  decliningId: string | null = null;
  recommendingId: string | null = null;
  approvingId: string | null = null;
  decliningTeamId: string | null = null;
  branches: any = [];
  selectedBranchId = 'All';

  form: FormGroup;

  private notyf = new Notyf();
  private empId = '';
  userDesignation = '';

  constructor(
    private fb: FormBuilder,
    private api: EmployeePortalService,
  ) {
    this.form = this.fb.group(
      {
        leaveTypeId: ['', Validators.required],
        fromDate: ['', Validators.required],
        toDate: ['', Validators.required],
        duration_type: ['full', Validators.required],
        to_duration_type: ['full', Validators.required],
        reason: ['', Validators.required],
      },
      { validators: [this.buildLeaveDatesValidator()] },
    );
  }

  private buildLeaveDatesValidator(): ValidatorFn {
    return (group: AbstractControl): ValidationErrors | null => {
      const fg = group as FormGroup;
      const from = fg.get('fromDate')?.value as string;
      const to = fg.get('toDate')?.value as string;
      const today = this.minDateStr;
      if (from && from < today) return { fromInPast: true };
      if (from && to && to < from) return { toBeforeFrom: true };
      return null;
    };
  }

  ngOnInit(): void {
    try {
      const u = JSON.parse(localStorage.getItem('empPortalUser') || '{}');
      this.empId = u.id || '';
      this.userDesignation = String(u.role || '').toLowerCase().trim();
    } catch {
      this.empId = '';
    }

    this.api.getLeaveTypes().subscribe({
      next: (t) => (this.types = t || []),
      error: (e: Error) => this.notyf.error(e.message || 'Could not load leave types'),
    });

    this.loadLeaveBalance();
    this.checkTeamMembers();


    if (this.isDirectorOrManager) {
      let accessibleIds: string[] = [];
      let hasExplicitBranchIds = false;
      try {
        const u = JSON.parse(localStorage.getItem('empPortalUser') || '{}');
        const raw = u.branchIds;
        hasExplicitBranchIds =
          (Array.isArray(raw) && raw.length > 0) ||
          (typeof raw === 'string' && !!raw.trim() && raw !== 'null');
        if (Array.isArray(raw)) accessibleIds = raw.map(String).filter(Boolean);
        else if (typeof raw === 'string' && raw.trim()) {
          try {
            const p = JSON.parse(raw);
            accessibleIds = Array.isArray(p) ? p.map(String) : [raw];
          } catch {
            accessibleIds = [raw];
          }
        }
        if (!accessibleIds.length && u.branchId) accessibleIds = [String(u.branchId)];
      } catch { /* ignore */ }

      this.api.getBranches().subscribe({
        next: (b) => {
          let list = Array.isArray(b) ? b : [];
          const scopeAccess =
            this.userDesignation.includes('director') ||
            (this.userDesignation.includes('manager') && hasExplicitBranchIds);
          if (scopeAccess && accessibleIds.length) {
            list = list.filter((x: { id?: string }) => accessibleIds.includes(String(x.id)));
          }
          this.branches = list;
        },
        error: () => {},
      });
    }

    this.loadList();

    this.form.get('fromDate')?.valueChanges.subscribe(() => {
      this.clampToAfterFrom();
      this.syncHalfDayWhenSingle();
      this.form.updateValueAndValidity({ emitEvent: false });
    });
    this.form.get('toDate')?.valueChanges.subscribe(() => {
      this.syncHalfDayWhenSingle();
      this.form.updateValueAndValidity({ emitEvent: false });
    });
    this.form.get('duration_type')?.valueChanges.subscribe(() => this.syncHalfDayWhenSingle());

    this.form.get('leaveTypeId')?.valueChanges.subscribe((id) => {
      this.selectedCompOffIds = [];
      this.compOffList = [];
      if (id && this.isCompOffType(id)) {
        this.loadCompOffList();
      }
    });
  }

  /** Today YYYY-MM-DD (local). */
  get minDateStr(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  get minToDateStr(): string {
    const from = this.form.get('fromDate')?.value as string;
    if (from && from >= this.minDateStr) return from;
    return this.minDateStr;
  }

  get isSingleLeaveDay(): boolean {
    const f = this.form.get('fromDate')?.value as string;
    const t = this.form.get('toDate')?.value as string;
    return !!f && !!t && f === t;
  }

  get computedLeaveDays(): number {
    return calcLeaveDays(
      String(this.form.get('fromDate')?.value || ''),
      String(this.form.get('toDate')?.value || ''),
      String(this.form.get('duration_type')?.value || 'full'),
      String(this.form.get('to_duration_type')?.value || 'full'),
    );
  }

  get computedLeaveDaysLabel(): string {
    const d = this.computedLeaveDays;
    if (!this.form.get('fromDate')?.value || !this.form.get('toDate')?.value) return '—';
    if (d <= 0) return '—';
    if (d === 0.5) return '0.5 day';
    if (d === 1) return '1 day';
    return `${d} days`;
  }

  /** Project manager works like a team leader for leaves (recommend / decline, no approve). */
  get isProjectManager(): boolean {
    return this.userDesignation === 'project_manager' || this.userDesignation === 'projectmanager';
  }

  get isTeamLead(): boolean {
    return this.userDesignation.includes('teamleader') || this.userDesignation.includes('team_leader') || this.isProjectManager;
  }

  get isApprover(): boolean {
    if (this.isProjectManager) return false;
    return this.userDesignation.includes('director') || this.userDesignation.includes('manager');
  }

  get isDirectorOrManager(): boolean {
    if (this.isProjectManager) return false;
    return this.userDesignation.includes('director') || this.userDesignation.includes('manager');
  }

  /** Restricted leave: unused balance expires at calendar year-end (no carry-forward). */
  get restrictedLeaveYearEndHint(): boolean {
    const id = this.form.get('leaveTypeId')?.value;
    if (id == null || id === '') return false;
    const t = this.types.find((x) => String(x.value) === String(id));
    const label = String(t?.label ?? '').toLowerCase();
    return label.includes('restricted');
  }

  isCompOffType(leaveTypeId: string): boolean {
    const t = this.types.find((x) => String(x.value) === String(leaveTypeId));
    if (!t) return false;
    const label = String(t.label ?? '').toLowerCase();
    const code = String(t.leaveCode ?? '').toLowerCase();
    return label.includes('comp') || code.startsWith('co');
  }

  get isCompOffSelected(): boolean {
    const id = this.form.get('leaveTypeId')?.value;
    return !!id && this.isCompOffType(id);
  }

  isCompOffPicked(id: string): boolean {
    return this.selectedCompOffIds.includes(id);
  }

  toggleCompOff(id: string): void {
    if (this.isCompOffPicked(id)) {
      this.selectedCompOffIds = this.selectedCompOffIds.filter((x) => x !== id);
      return;
    }
    this.selectedCompOffIds = [...this.selectedCompOffIds, id];
  }

  get selectedCompOffDays(): number {
    return this.compOffList
      .filter((c) => this.selectedCompOffIds.includes(c.id))
      .reduce((sum, c) => sum + Number(c.remainingDays || 0), 0);
  }

  loadCompOffList(): void {
    this.compOffListLoading = true;
    this.api.getCompOffList().subscribe({
      next: (data) => {
        this.compOffListLoading = false;
        this.compOffList = data || [];
      },
      error: () => {
        this.compOffListLoading = false;
        this.compOffList = [];
      },
    });
  }

  loadLeaveBalance(): void {
    this.leaveBalanceLoading = true;
    this.api.getLeaveBalanceList().subscribe({
      next: (data) => {
        this.leaveBalanceLoading = false;
        this.leaveBalances = (data || []) as { name: string; code: string; available_leave: number; total_leave: number; used_leave?: number }[];
      },
      error: () => {
        this.leaveBalanceLoading = false;
        this.leaveBalances = [];
      },
    });
  }

  private clampToAfterFrom(): void {
    const from = this.form.get('fromDate')?.value as string;
    const to = this.form.get('toDate')?.value as string;
    if (from && to && to < from) {
      this.form.patchValue({ toDate: from }, { emitEvent: true });
    }
  }

  /** Single calendar day: API uses duration_type for the 0.5 vs 1 rule; keep both in sync. */
  private syncHalfDayWhenSingle(): void {
    const f = this.form.get('fromDate')?.value as string;
    const t = this.form.get('toDate')?.value as string;
    if (f && t && f === t) {
      const d = this.form.get('duration_type')?.value;
      const cur = this.form.get('to_duration_type')?.value;
      if (d !== cur) {
        this.form.patchValue({ to_duration_type: d }, { emitEvent: false });
      }
    }
  }

  get historyTotalDays(): number {
    return (this.historyResults as any[]).reduce(
      (sum: number, r: any) => sum + Number(r['days'] || 0),
      0,
    );
  }

  get historyTotalPages(): number {
    return Math.max(1, Math.ceil(this.historyResults.length / this.historyPageSize));
  }

  get historyPageNumbers(): number[] {
    return Array.from({ length: this.historyTotalPages }, (_, i) => i + 1);
  }

  get historyPageEnd(): number {
    return Math.min(this.historyPage * this.historyPageSize, this.historyResults.length);
  }

  get historyPaged(): unknown[] {
    const start = (this.historyPage - 1) * this.historyPageSize;
    return this.historyResults.slice(start, start + this.historyPageSize);
  }

  historyGoToPage(page: number): void {
    if (page < 1 || page > this.historyTotalPages) return;
    this.historyPage = page;
  }

  searchLeaveHistory(): void {
    this.historyLoading = true;
    this.historySearched = false;
    this.historyPage = 1;
    this.api
      .getMyLeaveHistory({
        leaveTypeId: this.historyLeaveTypeId || undefined,
        month: this.historyMonth ? Number(this.historyMonth) : undefined,
        year: this.historyYear ? Number(this.historyYear) : undefined,
      })
      .subscribe({
        next: (data) => {
          this.historyLoading = false;
          this.historySearched = true;
          this.historyResults = data || [];
        },
        error: () => {
          this.historyLoading = false;
          this.historySearched = true;
          this.historyResults = [];
        },
      });
  }

  /** Rows for the active tab, filtered by leave type and search query. */
  get displayLeaves(): unknown[] {
    if (!this.empId) return [];
    const isMine = (row: unknown) =>
      String((row as Record<string, unknown>)['employeeId']) === this.empId;
    let tabFiltered = this.listTab === 'my'
      ? this.leavesAll.filter(isMine)
      : this.leavesAll.filter((r) => !isMine(r));
    if (this.selectedLeaveTypeFilter) {
      tabFiltered = tabFiltered.filter(
        (r) => String((r as Record<string, unknown>)['leaveTypeId'] ?? '') === this.selectedLeaveTypeFilter,
      );
    }
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return tabFiltered;
    return tabFiltered.filter((row) => {
      const r = row as Record<string, unknown>;
      const name = String(r['employeeName'] ?? '').toLowerCase();
      return name.includes(q);
    });
  }

  onSearchChange(): void {
    this.currentPage = 1;
  }

  onPageSizeChange(): void {
    this.currentPage = 1;
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.displayLeaves.length / this.pageSize));
  }

  get pagedLeaves(): unknown[] {
    const start = (this.currentPage - 1) * this.pageSize;
    return this.displayLeaves.slice(start, start + this.pageSize);
  }

  get pageNumbers(): number[] {
    return Array.from({ length: this.totalPages }, (_, i) => i + 1);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
  }

  get pageEnd(): number {
    return Math.min(this.currentPage * this.pageSize, this.displayLeaves.length);
  }

  applicantName(row: unknown): string {
    const n = (row as Record<string, unknown>)['employeeName'];
    if (n != null && String(n).trim()) return String(n).trim();
    return '—';
  }

  applicantInitials(row: unknown): string {
    const name = this.applicantName(row);
    if (name === '—') return '?';
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  /** Semantic pill class for approval workflow status. */
  leaveStatusClass(status: unknown): string {
    const raw = String(status ?? '')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '_');
    if (raw === 'approved') return 'ep-status ep-status--ok';
    if (raw === 'pending' || raw === 'recommended') return 'ep-status ep-status--warn';
    if (raw === 'rejected' || raw === 'self_declined') return 'ep-status ep-status--bad';
    if (raw === 'cancelled' || raw === 'canceled') return 'ep-status ep-status--muted';
    return 'ep-status ep-status--neutral';
  }

  selfDecline(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id) return;
    this.decliningId = id;
    this.api.selfDeclineLeave(id).subscribe({
      next: () => {
        this.decliningId = null;
        this.notyf.success('Leave declined successfully.');
        this.loadList();
      },
      error: (e: Error) => {
        this.decliningId = null;
        this.notyf.error(e.message || 'Could not decline leave.');
      },
    });
  }

  recommendLeave(row: unknown): void {
    console.log(row,"::row");

    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id) return;
    this.recommendingId = id;
    this.api.recommendLeave(id).subscribe({
      next: () => {
        this.recommendingId = null;
        this.notyf.success('Leave recommended successfully.');
        this.loadList();
      },
      error: (e: Error) => {
        this.recommendingId = null;
        this.notyf.error(e.message || 'Could not recommend leave.');
      },
    });
  }

  approveLeave(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id) return;
    this.approvingId = id;
    this.api.approveLeave(id).subscribe({
      next: () => {
        this.approvingId = null;
        this.notyf.success('Leave approved successfully.');
        this.loadList();
      },
      error: (e: Error) => {
        this.approvingId = null;
        this.notyf.error(e.message || 'Could not approve leave.');
      },
    });
  }

  declineLeave(row: unknown): void {
    const r = row as Record<string, unknown>;
    const id = String(r['id'] ?? '');
    if (!id) return;
    this.decliningTeamId = id;
    this.api.declineLeave(id).subscribe({
      next: () => {
        this.decliningTeamId = null;
        this.notyf.success('Leave declined successfully.');
        this.loadList();
      },
      error: (e: Error) => {
        this.decliningTeamId = null;
        this.notyf.error(e.message || 'Could not decline leave.');
      },
    });
  }

  /** Stable row key for *ngFor. */
  trackLeaveRow(index: number, row: unknown): string {
    const r = row as Record<string, unknown>;
    const id = r['id'];
    if (id != null && String(id) !== '') return String(id);
    const k = [r['employeeId'], r['fromDate'], r['toDate'], r['appliedOn']].join('-');
    if (k !== '---') return k;
    return `leave-row-${index}`;
  }

  setListTab(tab: 'my' | 'team'): void {
    this.listTab = tab;
    this.currentPage = 1;
    this.searchQuery = '';
    this.selectedLeaveTypeFilter = '';
  }

  onBranchChange(): void {
    this.currentPage = 1;
    this.loadList();
  }

  loadList(): void {
    this.loading = true;
    this.api.getAppliedLeaves(this.month, this.year, this.selectedBranchId || undefined).subscribe({
      next: (res) => {
        this.loading = false;
        const data = res['data'];
        if (res['status'] === true && Array.isArray(data)) this.leavesAll = data;
        else this.leavesAll = [];
        this.currentPage = 1;
        if (!this.showTeamTab && this.listTab === 'team') this.listTab = 'my';
      },
      error: () => {
        this.loading = false;
        this.leavesAll = [];
      },
    });
  }

  /** Clears the apply-leave form (also used after a successful submit). */
  resetForm(): void {
    this.selectedCompOffIds = [];
    this.compOffList = [];
    this.form.reset({
      leaveTypeId: '',
      fromDate: '',
      toDate: '',
      duration_type: 'full',
      to_duration_type: 'full',
      reason: '',
    });
  }

  // ── Team tab visibility ──────────────────────────────────────────────

  /** Set from the team-attendance API: true when the user has reportees. */
  private hasReportees = false;

  /** Leads / managers / directors / project managers can have a team. */
  private get canHaveTeam(): boolean {
    return this.isTeamLead || this.isApprover || this.isProjectManager;
  }

  /** Looks up whether this user has any team members (only for roles that can have one). */
  private checkTeamMembers(): void {
    if (!this.canHaveTeam) return;
    this.api.getTeamsAttendance(this.isDirectorOrManager ? 'All' : undefined).subscribe({
      next: (rows) => (this.hasReportees = Array.isArray(rows) && rows.length > 0),
      error: () => (this.hasReportees = false),
    });
  }

  /** "Team Leaves" tab only when the user actually has team members. */
  get showTeamTab(): boolean {
    if (this.hasReportees) return true;
    if (!this.empId) return false;
    return this.leavesAll.some(
      (r) => String((r as Record<string, unknown>)['employeeId']) !== this.empId,
    );
  }

  /** My own leave counts for the selected period (hero stats). */
  get myStatusSummary(): { pending: number; approved: number; rejected: number; days: number } {
    const acc = { pending: 0, approved: 0, rejected: 0, days: 0 };
    for (const r of this.leavesAll) {
      const row = r as Record<string, unknown>;
      if (String(row['employeeId']) !== this.empId) continue;
      const s = String(row['status'] ?? '').toLowerCase().trim().replace(/\s+/g, '_');
      if (s === 'pending' || s === 'recommended') acc.pending++;
      else if (s === 'approved') {
        acc.approved++;
        acc.days += Number(row['days']) || 0;
      } else if (s === 'rejected' || s === 'self_declined') acc.rejected++;
    }
    return acc;
  }

  /** Remaining share of the quota, for the ring on each balance card. */
  balanceLeftPct(b: { available_leave: number; total_leave: number }): number {
    const total = Number(b.total_leave) || 0;
    if (total <= 0) return Number(b.available_leave) > 0 ? 100 : 0;
    return Math.min(100, Math.max(0, ((Number(b.available_leave) || 0) / total) * 100));
  }

  // ── UI helpers (balance cards ↔ form, summaries) ─────────────────────

  /** Leave type (form option) that matches a balance card, by code or name. */
  typeForBalance(b: { name: string; code: string }): { value: string; label: string } | undefined {
    const code = String(b.code ?? '').toLowerCase().trim();
    const name = String(b.name ?? '').toLowerCase().trim();
    return (
      this.types.find((t) => code && String(t.leaveCode ?? '').toLowerCase().trim() === code) ||
      this.types.find((t) => String(t.label ?? '').toLowerCase().trim() === name)
    );
  }

  /** Balance card for the leave type chosen in the form. */
  get selectedBalance(): { name: string; available_leave: number; total_leave: number; used_leave?: number } | null {
    const id = String(this.form.get('leaveTypeId')?.value || '');
    if (!id) return null;
    return this.leaveBalances.find((b) => String(this.typeForBalance(b)?.value ?? '') === id) ?? null;
  }

  isBalanceSelected(b: { name: string; code: string }): boolean {
    const id = String(this.form.get('leaveTypeId')?.value || '');
    return !!id && String(this.typeForBalance(b)?.value ?? '') === id;
  }

  /** Clicking a balance card picks that leave type in the form. */
  pickBalance(b: { name: string; code: string }): void {
    const t = this.typeForBalance(b);
    if (!t) return;
    this.form.get('leaveTypeId')?.setValue(String(t.value));
    this.form.get('leaveTypeId')?.markAsTouched();
  }

  balanceUsedPct(b: { total_leave: number; used_leave?: number }): number {
    const total = Number(b.total_leave) || 0;
    if (total <= 0) return 0;
    return Math.min(100, Math.max(0, ((Number(b.used_leave) || 0) / total) * 100));
  }

  /** True when requested days are more than the selected type's balance (non comp-off). */
  get exceedsBalance(): boolean {
    const b = this.selectedBalance;
    if (!b || this.isCompOffSelected) return false;
    const d = this.computedLeaveDays;
    return d > 0 && d > (Number(b.available_leave) || 0);
  }

  /** "Mon, Dec 21 → Tue, Dec 22" once both dates are picked. */
  get dateRangeSummary(): string {
    const from = String(this.form.get('fromDate')?.value || '');
    const to = String(this.form.get('toDate')?.value || '');
    if (!from || !to) return '';
    const fmt = (iso: string) => {
      const [y, m, d] = iso.split('-').map(Number);
      return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    };
    return from === to ? fmt(from) : `${fmt(from)} → ${fmt(to)}`;
  }

  get reasonLength(): number {
    return String(this.form.get('reason')?.value || '').length;
  }

  /** Status counts for the rows currently in the table (tab + filters). */
  get statusSummary(): { pending: number; approved: number; rejected: number } {
    const acc = { pending: 0, approved: 0, rejected: 0 };
    for (const r of this.displayLeaves) {
      const s = String((r as Record<string, unknown>)['status'] ?? '').toLowerCase().trim().replace(/\s+/g, '_');
      if (s === 'pending' || s === 'recommended') acc.pending++;
      else if (s === 'approved') acc.approved++;
      else if (s === 'rejected' || s === 'self_declined') acc.rejected++;
    }
    return acc;
  }

  /** Accent colour per leave-balance card (cycles). */
  balanceTone(i: number): string {
    return ['green', 'blue', 'amber', 'violet', 'teal', 'rose'][i % 6];
  }

  submit(): void {
    this.form.updateValueAndValidity();
    if (this.form.invalid || !this.empId) {
      this.form.markAllAsTouched();
      if (this.form.errors?.['fromInPast']) {
        this.notyf.error('You cannot apply leave for past dates.');
      } else if (this.form.errors?.['toBeforeFrom']) {
        this.notyf.error('To date must be on or after from date.');
      } else {
        this.notyf.error('Fill all fields.');
      }
      return;
    }
    if (this.isCompOffSelected && this.selectedCompOffIds.length === 0) {
      this.notyf.error('Please select a comp-off earned date.');
      return;
    }
    if (this.isCompOffSelected && this.selectedCompOffDays + 0.001 < this.computedLeaveDays) {
      this.notyf.error('Selected comp-off balance is less than the leave days.');
      return;
    }
    const v = this.form.getRawValue();
    const pickedIds = this.compOffList
      .filter((c) => this.selectedCompOffIds.includes(c.id))
      .map((c) => c.id);
    this.submitting = true;
    this.api
      .applyLeave({
        employeeId: this.empId,
        leaveTypeId: v.leaveTypeId!,
        fromDate: v.fromDate!,
        toDate: v.toDate!,
        reason: v.reason!,
        duration_type: v.duration_type,
        to_duration_type: v.to_duration_type,
        compOffId: this.isCompOffSelected ? pickedIds : null,
      })
      .subscribe({
        next: () => {
          this.submitting = false;
          this.notyf.success('Leave submitted.');
          this.resetForm();
          this.loadList();
        },
        error: (e: Error) => {
          this.submitting = false;
          this.notyf.error(e.message || 'Submit failed');
        },
      });
  }
}
