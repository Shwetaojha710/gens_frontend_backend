import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Notyf } from 'notyf';
import Swal from 'sweetalert2';
import { PayrollService } from '../../services/payroll.service';
import { MasterService } from '../../services/master.service';
import { AttendanceService } from '../../services/attendance.service';
import { StatusService } from '../../services/status.service';
import { PermissionService, UserRole } from '../../services/permission.service';

/**
 * Monthly Deduction tracker (Generate Salary → Salary List).
 *
 * Shows WHY and WHEN salary is deducted, date by date, straight from the salary attendance
 * engine (`salary-deduction-breakdown`, preview mode), with the exact source record of each
 * date (attendance row / leave application / regularization request) and actions that reuse
 * the EXISTING APIs — nothing is changed without an explicit click + confirmation:
 *   • Leave          → update-apply-leave-status   (approve / reject)
 *   • Regularization → update-status               (approve / reject)
 *   • Attendance     → update-attendance           (correct check-in / check-out)
 * Every one of those APIs already writes its own audit log. After an action the breakdown is
 * reloaded and `changed` is emitted so the Salary List recalculates that employee's row.
 */
@Component({
  selector: 'app-deduction-tracker',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './deduction-tracker.component.html',
  styleUrl: './deduction-tracker.component.css',
})
export class DeductionTrackerComponent implements OnInit {
  /** Salary List row: employeeId, empCode, employeeName, totalDeduction, penaltyAmount… */
  @Input() row: any;
  @Input() month: any;
  @Input() year: any;
  @Output() closed = new EventEmitter<void>();
  /** Fired after a successful correction / approval so the parent can recalculate the row. */
  @Output() changed = new EventEmitter<string>();

  loading = true;
  error = '';
  data: any = null;
  /** Date of the expanded row (source record + actions). */
  openDate: string | null = null;
  categoryFilter: string | null = null;
  busy = false;
  /** Attendance correction form for the expanded date. */
  edit: { date: string; checkIn: string; checkOut: string } | null = null;

  private notyf = new Notyf();
  private role: UserRole = 'hr';

  constructor(
    private payroll: PayrollService,
    private master: MasterService,
    private attendanceService: AttendanceService,
    private statusService: StatusService,
    private permSvc: PermissionService,
    private router: Router,
  ) {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      this.role = (user?.role as UserRole) || 'hr';
    } catch {
      this.role = 'hr';
    }
  }

  ngOnInit(): void {
    this.load();
  }

  // ── Permissions (role-based, same keys as the sidebar) ────────────────
  get canLeave(): boolean {
    return this.permSvc.can('att.leaves', this.role);
  }
  get canRegularize(): boolean {
    return this.permSvc.can('att.regularize', this.role);
  }
  get canAttendance(): boolean {
    return this.permSvc.can('att.logs', this.role) || this.permSvc.can('att.datewise', this.role);
  }

  // ── Data ──────────────────────────────────────────────────────────────
  load(keepOpen = false): void {
    this.loading = true;
    this.error = '';
    if (!keepOpen) this.openDate = null;
    this.edit = null;
    this.payroll
      .getSalaryDeductionBreakdown({
        employeeId: this.row?.employeeId,
        month: this.month,
        year: this.year,
        preview: true,
      })
      .subscribe({
        next: (res: any) => {
          this.loading = false;
          const status = this.statusService.handleResponseStatus(res?.status, res?.message || '');
          if (status === true) {
            this.data = res.data || null;
          } else if (status === 'expired') {
            this.router.navigate(['login']);
          } else {
            this.error = res?.message || 'Could not load the deduction details';
          }
        },
        error: (err: any) => {
          this.loading = false;
          this.error = err?.error?.message || 'Could not load the deduction details';
        },
      });
  }

  get items(): any[] {
    const all = this.data?.items || [];
    return this.categoryFilter ? all.filter((i: any) => i.category === this.categoryFilter) : all;
  }

  /** Penalty applied on the Salary List row (client-side, applied at Generate Salary). */
  get rowPenalty(): number {
    return Number(this.row?.penaltyAmount || 0);
  }

  get dateWiseTotal(): number {
    return Number(this.data?.summary?.dateWiseTotal || 0);
  }

  /** Total of the rows shown in the table (follows the category filter). */
  get visibleTotal(): number {
    return Math.round(this.items.reduce((sum: number, i: any) => sum + Number(i?.amount || 0), 0) * 100) / 100;
  }

  /** Label of the active category chip, for the table footer. */
  get filterLabel(): string {
    const cat = (this.data?.categories || []).find((c: any) => c.key === this.categoryFilter);
    return cat?.label || 'selected category';
  }

  get grandTotal(): number {
    return Math.round((this.dateWiseTotal + this.rowPenalty) * 100) / 100;
  }

  /** Salary List value differs from the engine now (data changed after the list was calculated). */
  get listIsStale(): boolean {
    const listValue = Number(this.row?.totalDeduction);
    return Number.isFinite(listValue) && Math.abs(listValue - this.dateWiseTotal) >= 1;
  }

  toggle(item: any): void {
    this.edit = null;
    this.openDate = this.openDate === item.date ? null : item.date;
  }

  setFilter(key: string | null): void {
    this.categoryFilter = this.categoryFilter === key ? null : key;
  }

  // ── Labels / classes ──────────────────────────────────────────────────
  categoryClass(key: string): string {
    switch (key) {
      case 'absent': return 'dt-cat--absent';
      case 'halfday': return 'dt-cat--half';
      case 'late': return 'dt-cat--late';
      case 'leave': return 'dt-cat--leave';
      case 'exit': return 'dt-cat--exit';
      default: return 'dt-cat--other';
    }
  }

  statusClass(status: string): string {
    const s = String(status || '').toLowerCase();
    if (s === 'approved') return 'dt-st--ok';
    if (s === 'rejected' || s === 'self_declined') return 'dt-st--bad';
    return 'dt-st--warn';
  }

  durationLabel(d: string): string {
    return d === 'first_half' ? 'First half' : d === 'second_half' ? 'Second half' : 'Full day';
  }

  timeOnly(v: any): string {
    if (!v) return '';
    const m = String(v).match(/(\d{1,2}:\d{2})/);
    return m ? (m[1].length === 4 ? '0' + m[1] : m[1]) : '';
  }

  /** What fixes this date (shown when the row is expanded). */
  fixHint(item: any): string {
    const leave = item.source?.type === 'leave' ? item.source : null;
    const st = String(leave?.status || '').toLowerCase();
    if (item.category === 'exit') return 'Not a deduction to fix — salary is pro-rated to the employment period.';
    if (leave && (st === 'pending' || st === 'recommended')) return 'Leave is waiting for approval. Approve it to make the day paid (if leave balance is available).';
    if (leave && st === 'rejected') return 'Leave was rejected, so the day is unpaid. Correct attendance if the employee actually worked.';
    if (leave && st === 'approved') return 'Leave is approved but unpaid (no balance / sandwich rule). Assign leave balance in the Leave module if this should be paid.';
    if (item.regularization?.status === 'pending') return 'A regularization request is pending for this date. Approving it updates the attendance.';
    if (item.category === 'late') return 'Late mark from check-in time. Correct the check-in time if it is wrong.';
    if (item.category === 'halfday') return 'Half-day from the punches (missing / early check-out). Correct the punch times if they are wrong.';
    return 'No attendance and no leave for this date. Add the correct attendance, or apply / approve a leave.';
  }

  isLeaveActionable(item: any): boolean {
    const st = String(item?.source?.status || '').toLowerCase();
    return item?.source?.type === 'leave' && (st === 'pending' || st === 'recommended');
  }

  // ── Actions (existing APIs; confirmation required) ────────────────────
  private finalizedWarning(): string {
    return this.data?.alreadyGenerated
      ? '<p style="color:#b45309;margin-top:8px"><b>Salary for this month is already generated.</b> The saved salary will not change automatically — revert and regenerate it to apply the change.</p>'
      : '';
  }

  private afterChange(message: string): void {
    this.notyf.success(message);
    this.changed.emit(this.row?.employeeId);
    this.load(true);
  }

  leaveAction(item: any, status: 'approved' | 'rejected'): void {
    if (!this.canLeave || this.busy) return;
    const leave = item.source;
    Swal.fire({
      // render above this modal (its overlay is z-index 1080+; SweetAlert defaults to 1060)
      customClass: { container: 'dt-swal-top' },
      title: status === 'approved' ? 'Approve leave?' : 'Reject leave?',
      html: `${leave.leaveType} · ${leave.fromDate} → ${leave.toDate} (${this.durationLabel(leave.duration)})${this.finalizedWarning()}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: status === 'approved' ? 'Yes, approve' : 'Yes, reject',
      reverseButtons: true,
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.busy = true;
      this.master.UpdateApplyLeaveStatus({ id: leave.id, status }).subscribe({
        next: (res: any) => {
          this.busy = false;
          if (res?.status === true) this.afterChange(res?.message || `Leave ${status}`);
          else if (res?.status === 'expired') this.router.navigate(['login']);
          else this.notyf.error(res?.message || 'Could not update the leave');
        },
        error: (err: any) => {
          this.busy = false;
          this.notyf.error(err?.error?.message || 'Could not update the leave');
        },
      });
    });
  }

  regularizationAction(reg: any, status: 'approved' | 'rejected'): void {
    if (!this.canRegularize || this.busy || !reg?.id) return;
    Swal.fire({
      // render above this modal (its overlay is z-index 1080+; SweetAlert defaults to 1060)
      customClass: { container: 'dt-swal-top' },
      title: status === 'approved' ? 'Approve regularization?' : 'Reject regularization?',
      html:
        `Requested In <b>${this.timeOnly(reg.inTimeRequested) || '—'}</b> · Out <b>${this.timeOnly(reg.outTimeRequested) || '—'}</b>` +
        `<br><small>${String(reg.reason || '').replace(/[<>]/g, '')}</small>${this.finalizedWarning()}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: status === 'approved' ? 'Yes, approve' : 'Yes, reject',
      reverseButtons: true,
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.busy = true;
      this.master.UpdateApplyRegularizeStatus({ ids: [reg.id], status }).subscribe({
        next: (res: any) => {
          this.busy = false;
          if (res?.status === true) this.afterChange(res?.message || `Regularization ${status}`);
          else if (res?.status === 'expired') this.router.navigate(['login']);
          else this.notyf.error(res?.message || 'Could not update the regularization');
        },
        error: (err: any) => {
          this.busy = false;
          this.notyf.error(err?.error?.message || 'Could not update the regularization');
        },
      });
    });
  }

  startEdit(item: any): void {
    if (!this.canAttendance) return;
    this.edit = {
      date: item.date,
      checkIn: item.attendance?.checkIn || '',
      checkOut: item.attendance?.checkOut || '',
    };
  }

  saveAttendance(): void {
    const e = this.edit;
    if (!e || this.busy || !this.canAttendance) return;
    if (!e.checkIn) {
      this.notyf.error('Check-in time is required');
      return;
    }
    if (e.checkOut && e.checkOut <= e.checkIn) {
      // overnight shifts are aligned by the backend (alignShiftCheckout); warn only
      this.notyf.open({ type: 'warning', message: 'Check-out is before check-in — treated as next day if it is an overnight shift.' } as any);
    }
    Swal.fire({
      // render above this modal (its overlay is z-index 1080+; SweetAlert defaults to 1060)
      customClass: { container: 'dt-swal-top' },
      title: 'Correct attendance?',
      html: `${e.date}: In <b>${e.checkIn}</b> · Out <b>${e.checkOut || '—'}</b>${this.finalizedWarning()}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Save attendance',
      reverseButtons: true,
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.busy = true;
      this.attendanceService
        .updateAttendance({
          employeeId: this.row?.employeeId,
          date: e.date,
          checkIn: e.checkIn,
          checkOut: e.checkOut || null,
        })
        .subscribe({
          next: (res: any) => {
            this.busy = false;
            if (res?.status === true) this.afterChange(res?.message || 'Attendance updated');
            else if (res?.status === 'expired') this.router.navigate(['login']);
            else this.notyf.error(res?.message || 'Could not update attendance');
          },
          error: (err: any) => {
            this.busy = false;
            this.notyf.error(err?.error?.message || 'Could not update attendance');
          },
        });
    });
  }

  close(): void {
    this.closed.emit();
  }
}
