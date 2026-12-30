import { CommonModule } from '@angular/common';
import { Component, HostListener, ViewChild } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { NgApexchartsModule } from 'ng-apexcharts';
import {
  ApexAxisChartSeries,
  ApexChart,
  ChartComponent,
  ApexDataLabels,
  ApexXAxis,
  ApexPlotOptions,
  ApexLegend,
  ApexNonAxisChartSeries,
  ApexResponsive
} from 'ng-apexcharts';
import { DashboardService } from '../services/dashboard.service';
import { Notyf } from 'notyf';
import { MasterService } from '../services/master.service';
import { NgSelectModule } from '@ng-select/ng-select';
import { FormsModule } from '@angular/forms';
import { EmployeeService } from '../services/employee.service';
import Swal from 'sweetalert2';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

export type ChartOptions = {
  series: ApexAxisChartSeries;
  chart: ApexChart;
  dataLabels: ApexDataLabels;
  plotOptions: ApexPlotOptions;
  xaxis: ApexXAxis;
  colors?: string[];
};

export type DonutChartOptions = {
  series: ApexNonAxisChartSeries;
  chart: ApexChart;
  labels: string[];
  colors: string[];
  dataLabels: ApexDataLabels;
  legend: ApexLegend;
  plotOptions: ApexPlotOptions;
  responsive: ApexResponsive[];
};

@Component({
  selector: 'app-dashboard',
  imports: [RouterModule, NgApexchartsModule, CommonModule, NgSelectModule, FormsModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent {
  [x: string]: any;
  @ViewChild('chart') chart: ChartComponent | undefined;
  @ViewChild('attendanceDonutChart') attendanceDonutChart: ChartComponent | undefined;

  notyf: Notyf = new Notyf();
  public chartOptions!: Partial<ChartOptions>;
  public attendanceDonutOptions!: Partial<DonutChartOptions>;

  branchList: any;
  obj: any = {};
  stats: any[] = [];
  employeeList: any[] = [];
  holidayList: any[] = [];
  leaveList: any[] = [];
  leaveTypes: any[] = [];
  trackingList: any[] = [];
  birthdays: any[] = [];
  anniversaries: any[] = [];
  /** Celebrations card tabs */
  celebrationTab: 'all' | 'upcoming' = 'all';
  /** Today's birthday popup (matches Happy Birthday card design) */
  showBirthdayModal = false;
  birthdayModalPerson: any = null;
  birthdayModalQueue: any[] = [];
  birthdayModalIndex = 0;
  attendanceChart: any = null;
  attendanceByDepartment: any[] = [];
  teamwiseAttendance: any[] = [];
  teamwiseDate: string = '';
  teamwiseIsMultiBranch: boolean = false;
  selectedTeamBranch: string = 'All';
  expandedDepartments: Set<string> = new Set();
  baseurl: any;
  userRole: string = '';
  Event: any = [];
  selectedEmployeeTableRange = 'This Week';
  selectedAttendanceChartRange = 'This Week';
  selectedAttendanceDepartmentRange = 'This Week';
  activeEmployeeSectionTab: 'employee' | 'leave' = 'employee';
  isEmployeeTableRangeOpen = false;
  isAttendanceChartRangeOpen = false;
  isAttendanceDepartmentRangeOpen = false;
  /** Dashboard date filter (YYYY-MM-DD); attendance cards are computed for this day. */
  readonly todayStr = DashboardComponent.toDateStr(new Date());
  selectedDate = this.todayStr;

  static toDateStr(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  get isTodaySelected(): boolean {
    return this.selectedDate === this.todayStr;
  }

  onDashboardDateChange(value: string) {
    // Ignore cleared / future dates; fall back to today
    this.selectedDate = value && value <= this.todayStr ? value : this.todayStr;
    this.loadDashboard();
    if (this.isManagerRole) {
      this.loadTeamwiseAttendance(this.selectedDate);
    }
  }

  openDatePicker(input: HTMLInputElement) {
    try {
      (input as any).showPicker?.();
    } catch {
      input.focus();
    }
  }

  constructor(
    private dashboardService: DashboardService,
    private router: Router,
    public masterService: MasterService,
    private employeeService: EmployeeService
  ) {
    this.getBranchDD();
  }

  ngOnInit(): void {
    this.baseurl = this.masterService.getBaseUrl();
    const user = JSON.parse(localStorage.getItem('user') || '{}');
    this.userRole = user?.role || '';
    this.resetDashboardState();
    this.loadDashboard();
    if (this.isManagerRole) {
      this.loadTeamwiseAttendance();
    }
  }

  get isManagerRole(): boolean {
    return ['admin', 'hr', 'superadmin', 'manager', 'director'].includes(this.userRole);
  }

  get isManagerDirectorRole(): boolean {
    return this.userRole === 'manager' || this.userRole === 'director';
  }

  resetDashboardState() {
    this.stats = [];
    this.Event = [];
    this.employeeList = [];
    this.chartOptions = {};
    this.attendanceDonutOptions = {};
    this.holidayList = [];
    this.leaveList = [];
    this.leaveTypes = [];
    this.trackingList = [];
    this.birthdays = [];
    this.anniversaries = [];
    this.attendanceChart = null;
    this.attendanceByDepartment = [];
    this.teamwiseAttendance = [];
    this.teamwiseIsMultiBranch = false;
    this.selectedTeamBranch = 'All';
  }

  loadTeamwiseAttendance(date?: string) {
    const branchId = this.isManagerDirectorRole ? this.selectedTeamBranch : undefined;
    this.dashboardService.getTeamwiseAttendance(date, branchId).subscribe({
      next: (res: any) => {
        if (res.status === true) {
          this.teamwiseAttendance = res.data?.teamData || [];
          this.teamwiseDate = res.data?.date || '';
          this.teamwiseIsMultiBranch = res.data?.isMultiBranch || false;
        }
      },
      error: () => {}
    });
  }

  setTeamBranch(branchId: string) {
    this.selectedTeamBranch = branchId;
    this.expandedDepartments.clear();
    this.loadTeamwiseAttendance(this.selectedDate);
  }

  get teamwiseBranches(): string[] {
    if (!this.teamwiseIsMultiBranch) return [];
    return [...new Set(this.teamwiseAttendance.map((d: any) => d.branchName).filter(Boolean))];
  }

  get teamBranchItems(): { id: string; name: string }[] {
    return [{ id: 'All', name: 'All Branches' }, ...(this.branchList || [])];
  }

  getDeptsByBranch(branchName: string): any[] {
    return this.teamwiseAttendance.filter((d: any) => d.branchName === branchName);
  }

  toggleDepartment(deptId: string) {
    if (this.expandedDepartments.has(deptId)) {
      this.expandedDepartments.delete(deptId);
    } else {
      this.expandedDepartments.add(deptId);
    }
  }

  isDepartmentExpanded(deptId: string): boolean {
    return this.expandedDepartments.has(deptId);
  }

  getMemberStatusClass(status: string): string {
    if (status === 'Present') return 'text-success';
    if (status === 'On Leave') return 'text-warning';
    return 'text-danger';
  }

  getMemberStatusBadge(status: string): string {
    if (status === 'Present') return 'bg-label-success';
    if (status === 'On Leave') return 'bg-label-warning';
    return 'bg-label-danger';
  }

  loadDashboard() {
    const dashboardRange = this.activeEmployeeSectionTab === 'leave' ? this.selectedEmployeeTableRange : 'All';

    this.dashboardService.getDashboardData(
      dashboardRange, this.activeEmployeeSectionTab, this.selectedDate, this.selectedAttendanceChartRange
    ).subscribe({
      next: (res: any) => {
        if (res.status === true) {
          this.stats = res.data.stats || [];
          this.chartOptions = res.data.chartOptions || {};
          this.employeeList = res.data.employees || [];
          this.leaveList = res.data.leaves || [];
          this.leaveTypes = res.data.leaveMasterList || [];
          this.holidayList = (res.data.holidays || []).map((item: any) => ({
            ...item,
            image: item?.image ? `${this.baseurl}/${item.image}` : 'assets/img/avatars/calendar.png'
          }));
          this.trackingList = res.data.trackingList || [];
          this.birthdays = res.data.birthdays || [];
          this.anniversaries = res.data.anniversaries || [];
          this.attendanceChart = res.data.attendanceChart || null;
          this.attendanceByDepartment = res.data.attendanceByDepartment || [];
          this.Event = res.data;
          this.setAttendanceDonutChart();
          this.maybeShowTodayBirthdayModal();
          return;
        }

        if (res.status === 'expired') {
          this.router.navigate(['login']);
          return;
        }

        this.notyf.error(res.message || 'Something went wrong');
        this.resetDashboardState();
      },
      error: (err: any) => {
        this.notyf.error(err?.error?.message || 'Unable to load dashboard');
        this.resetDashboardState();
      }
    });
  }

  setAttendanceDonutChart() {
    if (!this.attendanceChart?.series?.length) {
      this.attendanceDonutOptions = {};
      return;
    }

    this.attendanceDonutOptions = {
      series: this.attendanceChart.series,
      chart: {
        type: 'donut',
        height: 100
      },
      labels: this.attendanceChart.labels || [],
      colors: this.attendanceChart.colors || [],
      dataLabels: {
        enabled: false
      },
      legend: {
        show: false
      },
      plotOptions: {
        pie: {
          donut: {
            size: '68%'
          }
        }
      },
      responsive: [
        {
          breakpoint: 768,
          options: {
            chart: {
              height: 100
            }
          }
        }
      ]
    };
  }

  getStatValue(index: number): string {
    return this.stats[index]?.value || '0';
  }

  getStat(title: string): any {
    return this.stats.find((item: any) => item.title === title) || null;
  }

  getStatValueByTitle(title: string): string {
    return this.getStat(title)?.value || '0';
  }

  getStatChange(title: string): string {
    return this.getStat(title)?.change || '';
  }

  getStatChangeLabel(title: string): string {
    return this.getStat(title)?.changeLabel || '';
  }

  getStatMicroLabel(title: string, fallback: string): string {
    const label = String(this.getStatChangeLabel(title) || '').trim();
    return label ? `${label.charAt(0).toUpperCase()}${label.slice(1)}` : fallback;
  }

  getStatChangeClass(title: string): string {
    const direction = String(this.getStat(title)?.changeDirection || '').toLowerCase();

    if (direction === 'down') {
      return 'text-danger';
    }

    if (direction === 'warning') {
      return 'text-warning';
    }

    return 'text-success';
  }

  getStatChangeIcon(title: string): string {
    const direction = String(this.getStat(title)?.changeDirection || '').toLowerCase();

    if (direction === 'down') {
      return 'ri-arrow-down-s-fill';
    }

    if (direction === 'warning') {
      return 'ri-subtract-line';
    }

    return 'ri-arrow-up-s-fill';
  }

  getAttendanceBreakdown(label: string): string {
    return this.attendanceChart?.breakdown?.find((item: any) => item.label === label)?.value || '0%';
  }

  getAttendanceTrendLabel(label: string): string {
    const normalizedLabel = String(label || '').toLowerCase();

    if (normalizedLabel === 'present') {
      return 'Up';
    }

    if (normalizedLabel === 'on leave') {
      return 'Less';
    }

    if (normalizedLabel === 'on emergency leave') {
      return 'Often';
    }

    return '';
  }

  get onlineTrackingCount(): number {
    return this.trackingList.filter((item: any) => item.status === 'live').length;
  }

  get offlineTrackingCount(): number {
    return this.trackingList.filter((item: any) => item.status !== 'live').length;
  }

  get celebrationsList(): any[] {
    const list = [
      ...this.birthdays.map((item: any) => ({
        ...item,
        cardTitle: 'Birthday',
        cardKind: 'birthday',
        dateLabel: this.formatCelebrationDate(item),
        dateLong: this.formatCelebrationDateLong(item),
      })),
      ...this.anniversaries.map((item: any) => ({
        ...item,
        cardTitle: 'Anniversary',
        cardKind: 'anniversary',
        dateLabel: this.formatCelebrationDate(item),
        dateLong: this.formatCelebrationDateLong(item),
      })),
    ].sort((a: any, b: any) => (a.daysUntil ?? 999) - (b.daysUntil ?? 999));

    if (this.celebrationTab === 'upcoming') {
      // Today + next 30 days
      return list.filter(
        (item: any) =>
          item.isUpcoming === true ||
          (typeof item.daysUntil === 'number' && item.daysUntil >= 0 && item.daysUntil <= 30),
      );
    }

    // All: celebrations in the current calendar month (past + remaining)
    return list.filter((item: any) => item.inCurrentMonth === true || item.isToday === true);
  }

  get todaysBirthdays(): any[] {
    return (this.birthdays || []).filter(
      (b: any) => b.isToday === true || Number(b.daysUntil) === 0,
    );
  }

  private formatCelebrationDate(item: any): string {
    const raw = item?.nextOccurrence || item?.eventDate || item?.dateOfBirth || item?.joiningDate;
    if (!raw) return 'NA';
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return 'NA';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  }

  formatCelebrationDateLongPublic(item: any): string {
    return this.formatCelebrationDateLong(item);
  }

  private formatCelebrationDateLong(item: any): string {
    // Day/month from next occurrence (or DOB/joining); year must be the person's real year
    const displayRaw =
      item?.nextOccurrence || item?.eventDate || item?.dateOfBirth || item?.joiningDate;
    if (!displayRaw) return '';
    const display = new Date(displayRaw);
    if (Number.isNaN(display.getTime())) return '';

    const yearSourceRaw =
      item?.cardKind === 'anniversary'
        ? item?.joiningDate || item?.eventDate || displayRaw
        : item?.dateOfBirth || item?.eventDate || displayRaw;
    const yearSource = new Date(yearSourceRaw);
    const year = !Number.isNaN(yearSource.getTime())
      ? yearSource.getFullYear()
      : display.getFullYear();

    const day = display.getDate();
    const month = display.toLocaleDateString('en-GB', { month: 'long' });
    return `${day} ${month} ${year}`;
  }

  setCelebrationTab(tab: 'all' | 'upcoming'): void {
    this.celebrationTab = tab;
  }

  /** Show Happy Birthday popup once per day per person (session). */
  maybeShowTodayBirthdayModal(): void {
    const todayKey = new Date().toISOString().slice(0, 10);
    const dismissedRaw = sessionStorage.getItem('bdayModalDismissed') || '{}';
    let dismissed: Record<string, string> = {};
    try {
      dismissed = JSON.parse(dismissedRaw);
    } catch {
      dismissed = {};
    }

    const queue = this.todaysBirthdays.filter((b: any) => {
      const id = String(b.id || b.employeeId || `${b.firstName}-${b.lastName}`);
      return dismissed[id] !== todayKey;
    });

    if (!queue.length) {
      this.showBirthdayModal = false;
      this.birthdayModalPerson = null;
      this.birthdayModalQueue = [];
      return;
    }

    this.birthdayModalQueue = queue;
    this.birthdayModalIndex = 0;
    this.birthdayModalPerson = queue[0];
    this.showBirthdayModal = true;
  }

  closeBirthdayModal(): void {
    const person = this.birthdayModalPerson;
    if (person) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const id = String(person.id || person.employeeId || `${person.firstName}-${person.lastName}`);
      let dismissed: Record<string, string> = {};
      try {
        dismissed = JSON.parse(sessionStorage.getItem('bdayModalDismissed') || '{}');
      } catch {
        dismissed = {};
      }
      dismissed[id] = todayKey;
      sessionStorage.setItem('bdayModalDismissed', JSON.stringify(dismissed));
    }

    const next = this.birthdayModalIndex + 1;
    if (next < this.birthdayModalQueue.length) {
      this.birthdayModalIndex = next;
      this.birthdayModalPerson = this.birthdayModalQueue[next];
      this.showBirthdayModal = true;
    } else {
      this.showBirthdayModal = false;
      this.birthdayModalPerson = null;
      this.birthdayModalQueue = [];
    }
  }

  openBirthdayCelebration(item?: any): void {
    const person = item || this.birthdayModalPerson;
    if (!person) return;
    this.closeBirthdayModal();
    this.celebrationTab = 'all';
  }

  openTodayBirthday(item: any): void {
    if (!item) return;
    this.birthdayModalQueue = [item];
    this.birthdayModalIndex = 0;
    this.birthdayModalPerson = item;
    this.showBirthdayModal = true;
  }

  onImageError(event: Event, data: any, imageType: string) {
    if (imageType === 'holidayImage') {
      const img = event.target as HTMLImageElement;
      img.src = 'assets/img/avatars/calendar.png';
      return;
    }

    // Remember the broken URL so the [src] binding doesn't request it again on every re-render
    if (data?.profileImage) this.failedImageUrls.add(String(data.profileImage));
    const img = event.target as HTMLImageElement;
    img.src = this.genderAvatar(data?.gender);
  }

  /** Default avatar by gender: male / female / neutral when gender is not set. */
  genderAvatar(gender: any): string {
    const g = String(gender || '').trim().toLowerCase();
    if (g === 'male') return 'assets/img/avatars/5.png';
    if (g === 'female') return 'assets/img/avatars/4.png';
    return 'assets/img/avatars/1.png';
  }

  /** Image URLs that failed to load once — fallback avatar is used for them afterwards. */
  private failedImageUrls = new Set<string>();

  getEmployeeAvatar(item: any): string {
    const fallback = this.genderAvatar(item?.gender);
    const url = item?.profileImage;
    if (!url || this.failedImageUrls.has(String(url))) return fallback;
    return url;
  }

  getLeaveStatusClass(status: string): string {
    const s = String(status || '').toLowerCase();
    if (s == 'approved') return 'leave-approved';
    if (s == 'rejected' || s == 'self_declined') return 'leave-rejected';
    if (s == 'recommended') return 'leave-recommended';
    return 'leave-pending'; // pending / escalate etc.
  }

  onBranchChange(branchId: any) {
    localStorage.setItem('branchId', branchId);
  }

  openEmployeeListPage() {
    this.router.navigate(['/layout/employee/joining']);
  }

  openLeaveListPage() {
    this.router.navigate(['/layout/employee/apply-leave']);
  }

  openHolidayPage() {
    this.router.navigate(['/layout/attendance/holiday']);
  }

  openCelebrationPage() {
    this.router.navigate(['/layout/employee/joining']);
  }

  setEmployeeSectionTab(tab: 'employee' | 'leave') {
    this.activeEmployeeSectionTab = tab;
    this.clearTableSelection();
    this.loadDashboard();
  }

  openEmployeeProfile(item: any) {
    this.employeeService.getEmp().subscribe({
      next: (response: any) => {
        if (response?.status !== true) {
          this.notyf.error(response?.message || 'Unable to open employee profile');
          return;
        }

        const formattedEmployees = response?.data?.formattedEmps || [];
        const selectedEmployee =
          formattedEmployees.find((employee: any) => employee.empCode === item?.empCode) ||
          formattedEmployees.find((employee: any) =>
            `${employee?.firstName || ''} ${employee?.lastName || ''}`.trim() === item?.name
          );

        if (!selectedEmployee) {
          this.notyf.error('Selected employee data was not found');
          return;
        }

        localStorage.setItem('employeeId', JSON.stringify(selectedEmployee));
        this.router.navigate(['/layout/employee/add/profile/professional-info/assign-leave']);
      },
      error: (err: any) => {
        this.notyf.error(err?.error?.message || 'Unable to open employee profile');
      }
    });
  }
  deptPct(dept: any, type: 'present' | 'leave' | 'absent'): number {
    const total = Number(dept?.total) || 0;
    if (!total) return 0;
    const n =
      type === 'present' ? Number(dept?.presentCount) || 0 :
      type === 'leave'   ? Number(dept?.onLeaveCount) || 0 :
                           Number(dept?.absentCount) || 0;
    return Math.round((n / total) * 1000) / 10; // e.g. 87.5
  }
  openLeaveApproval(item: any) {
    this.confirmLeaveStatusChange(item, 'approved');
  }

  rejectLeaveApproval(item: any) {
    this.confirmLeaveStatusChange(item, 'rejected');
  }

  confirmLeaveStatusChange(item: any, status: 'approved' | 'rejected') {
    const actionLabel = status === 'approved' ? 'approve' : 'reject';

    Swal.fire({
      title: `Are you sure?`,
      text: `Do you want to ${actionLabel} this leave request?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: status === 'approved' ? 'Yes, approve it' : 'Yes, reject it',
      cancelButtonText: 'Cancel',
      reverseButtons: true
    }).then((result) => {
      if (result.isConfirmed) {
        this.updateLeaveStatus(item, status);
      }
    });
  }

  updateLeaveStatus(item: any, status: 'approved' | 'rejected') {
    const payload = {
      ...item,
      status
    };

    this.masterService.UpdateApplyLeaveStatus(payload).subscribe({
      next: (response: any) => {
        if (response?.status === true) {
          this.notyf.success(response?.message || `Leave ${status} successfully`);
          this.loadDashboard();
          return;
        }

        if (response?.status === 'expired') {
          this.router.navigate(['login']);
          return;
        }

        this.notyf.error(response?.message || `Unable to ${status} leave`);
      },
      error: (err: any) => {
        this.notyf.error(err?.error?.message || `Unable to ${status} leave`);
      }
    });
  }

  setEmployeeTableRange(range: string) {
    this.selectedEmployeeTableRange = range;
    this.isEmployeeTableRangeOpen = false;
    this.loadDashboard();
  }

  toggleEmployeeTableRangeDropdown(event: Event) {
    event.stopPropagation();
    this.isEmployeeTableRangeOpen = !this.isEmployeeTableRangeOpen;
    this.isAttendanceChartRangeOpen = false;
    this.isAttendanceDepartmentRangeOpen = false;
  }

  loadAttendanceChart() {
    this.dashboardService.getAttendanceChart(this.selectedAttendanceChartRange, this.selectedDate).subscribe({
      next: (res: any) => {
        if (res.status === true) {
          this.attendanceChart = res.data || null;
          this.setAttendanceDonutChart();
          return;
        }

        if (res.status === 'expired') {
          this.router.navigate(['login']);
          return;
        }

        this.notyf.error(res.message || 'Unable to load attendance chart');
      },
      error: (err: any) => {
        this.notyf.error(err?.error?.message || 'Unable to load attendance chart');
      }
    });
  }

  setAttendanceChartRange(range: string) {
    this.selectedAttendanceChartRange = range;
    this.isAttendanceChartRangeOpen = false;
    this.loadAttendanceChart();
  }

  toggleAttendanceChartRangeDropdown(event: Event) {
    event.stopPropagation();
    this.isAttendanceChartRangeOpen = !this.isAttendanceChartRangeOpen;
    this.isEmployeeTableRangeOpen = false;
    this.isAttendanceDepartmentRangeOpen = false;
  }

  loadAttendanceByDepartment() {
    this.dashboardService.getAttendanceByDepartment(this.selectedAttendanceDepartmentRange, this.selectedDate).subscribe({
      next: (res: any) => {
        if (res.status === true) {
          this.attendanceByDepartment = res.data || [];
          return;
        }

        if (res.status === 'expired') {
          this.router.navigate(['login']);
          return;
        }

        this.notyf.error(res.message || 'Unable to load attendance by department');
      },
      error: (err: any) => {
        this.notyf.error(err?.error?.message || 'Unable to load attendance by department');
      }
    });
  }

  setAttendanceDepartmentRange(range: string) {
    this.selectedAttendanceDepartmentRange = range;
    this.isAttendanceDepartmentRangeOpen = false;
    this.loadAttendanceByDepartment();
  }

  toggleAttendanceDepartmentRangeDropdown(event: Event) {
    event.stopPropagation();
    this.isAttendanceDepartmentRangeOpen = !this.isAttendanceDepartmentRangeOpen;
    this.isEmployeeTableRangeOpen = false;
    this.isAttendanceChartRangeOpen = false;
  }

  @HostListener('document:click')
  closeDropdowns() {
    this.isEmployeeTableRangeOpen = false;
    this.isAttendanceChartRangeOpen = false;
    this.isAttendanceDepartmentRangeOpen = false;
  }
  gotoTrackingPage(){
    this.router.navigate(['/layout/tracking']);
  }

  getBranchDD() {
    this.branchList = [];
    this.masterService.BranchDD().subscribe((res) => {
      if (res.status === true) {
        this.branchList = res.data;
      } else if (res.status === 'expired') {
        this.router.navigate(['login']);
      } else {
        this.notyf.error(res.message || 'Something went wrong');
      }
    });
  }

// ── Employee table search + pagination ──
tableSearch = '';
currentPage = 1;
pageSize = 10;
readonly Math = Math;

get filteredTableRows(): any[] {
  const q = this.tableSearch.trim().toLowerCase();
  const source =
    this.activeEmployeeSectionTab === 'leave' ? this.leaveList : this.employeeList;
  if (!q) return source || [];
  return (source || []).filter((item: any) =>
    JSON.stringify(item).toLowerCase().includes(q),
  );
}

get pagedTableRows(): any[] {
  const start = (this.currentPage - 1) * this.pageSize;
  return this.filteredTableRows.slice(start, start + this.pageSize);
}

get totalPages(): number {
  return Math.max(1, Math.ceil(this.filteredTableRows.length / this.pageSize) || 1);
}

get pageNumbers(): number[] {
  const total = this.totalPages;
  const pages: number[] = [];
  for (let i = 1; i <= total; i++) pages.push(i);
  return pages;
}

onTableSearch(): void {
  this.currentPage = 1;
}

/* ---------- Employee / Leave table: checkbox selection + bulk actions ---------- */

/** Keys of the selected rows (current tab). */
selectedTableKeys = new Set<string>();
bulkLeaveBusy = false;

tableRowKey(item: any): string {
  const id = item?.id ?? item?.leaveId ?? item?.empCode ?? item?.employeeId;
  return `${this.activeEmployeeSectionTab}:${id != null ? id : JSON.stringify(item)}`;
}

isTableRowSelected(item: any): boolean {
  return this.selectedTableKeys.has(this.tableRowKey(item));
}

toggleTableRow(item: any, checked: boolean): void {
  const key = this.tableRowKey(item);
  if (checked) this.selectedTableKeys.add(key);
  else this.selectedTableKeys.delete(key);
}

/** Header checkbox: every row on the current page is selected. */
get allPageRowsSelected(): boolean {
  const rows = this.pagedTableRows;
  return rows.length > 0 && rows.every((r) => this.isTableRowSelected(r));
}

/** Header checkbox "partly" state. */
get somePageRowsSelected(): boolean {
  const rows = this.pagedTableRows;
  const n = rows.filter((r) => this.isTableRowSelected(r)).length;
  return n > 0 && n < rows.length;
}

/** Header checkbox click: select / clear all rows on the current page. */
toggleSelectAllPage(checked: boolean): void {
  for (const r of this.pagedTableRows) this.toggleTableRow(r, checked);
}

/** Selected rows (across pages, current tab and search). */
get selectedTableRows(): any[] {
  return this.filteredTableRows.filter((r) => this.isTableRowSelected(r));
}

clearTableSelection(): void {
  this.selectedTableKeys.clear();
}

/** Leave rows that can still be approved / rejected. */
private isLeaveActionable(item: any): boolean {
  return !['approved', 'rejected', 'self_declined'].includes(String(item?.status || '').toLowerCase());
}

get selectedActionableLeaves(): any[] {
  return this.selectedTableRows.filter((r) => this.isLeaveActionable(r));
}

/** Export the selected employees as CSV. */
exportSelectedEmployeesCsv(): void {
  const rows = this.selectedTableRows;
  if (!rows.length) return;
  const head = ['Employee', 'Employee ID', 'Gender', 'Department', 'Designation', 'Joining Date'];
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r: any) =>
    [r.name, r.empCode, r.gender, r.departmentName, r.designationName || r.badge || r.role, r.joiningDate]
      .map(esc)
      .join(','),
  );
  const csv = '\ufeff' + [head.map(esc).join(','), ...lines].join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `employees_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  this.notyf.success(`${rows.length} employee(s) exported`);
}

/** Open the profile when exactly one employee is selected. */
viewSelectedEmployee(): void {
  const rows = this.selectedTableRows;
  if (rows.length === 1) this.openEmployeeProfile(rows[0]);
}

/** Approve / reject every selected pending leave (one confirmation, same API as the row buttons). */
bulkLeaveStatus(status: 'approved' | 'rejected'): void {
  const items = this.selectedActionableLeaves;
  if (!items.length || this.bulkLeaveBusy) return;
  const label = status === 'approved' ? 'approve' : 'reject';
  Swal.fire({
    title: 'Are you sure?',
    text: `Do you want to ${label} ${items.length} leave request(s)?`,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: status === 'approved' ? 'Yes, approve all' : 'Yes, reject all',
    cancelButtonText: 'Cancel',
    reverseButtons: true,
  }).then((result) => {
    if (!result.isConfirmed) return;
    this.bulkLeaveBusy = true;
    forkJoin(
      items.map((item) =>
        this.masterService
          .UpdateApplyLeaveStatus({ ...item, status })
          .pipe(catchError((err: any) => of({ status: false, message: err?.error?.message }))),
      ),
    ).subscribe((responses: any[]) => {
      this.bulkLeaveBusy = false;
      if (responses.some((r) => r?.status === 'expired')) {
        this.router.navigate(['login']);
        return;
      }
      const ok = responses.filter((r) => r?.status === true).length;
      const failed = responses.length - ok;
      if (ok) this.notyf.success(`${ok} leave request(s) ${status}`);
      if (failed) {
        const msg = responses.find((r) => r?.status !== true)?.message;
        this.notyf.error(`${failed} could not be ${status}${msg ? ': ' + msg : ''}`);
      }
      this.clearTableSelection();
      this.loadDashboard();
    });
  });
}

goToPage(p: number): void {
  if (p < 1 || p > this.totalPages) return;
  this.currentPage = p;
}

onPageSizeChange(size: any): void {
  this.pageSize = Number(size) || 10;
  this.currentPage = 1;
}
}
