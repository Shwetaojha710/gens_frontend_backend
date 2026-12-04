import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';
import FileSaver from 'file-saver';
import { Notyf } from 'notyf';
import { AttendanceService } from '../../services/attendance.service';
import { MasterService } from '../../services/master.service';
import { StatusService } from '../../services/status.service';
import * as XLSX from 'xlsx';
import id from '@angular/common/locales/id';
import Swal from 'sweetalert2';
import { ActivatedRoute } from '@angular/router';
@Component({
  selector: 'app-date-wise-attendance',
  imports: [FormsModule, CommonModule, NgSelectModule,],
  templateUrl: './date-wise-attendance.component.html',
  styleUrl: './date-wise-attendance.component.css'
})

export class DateWiseAttendanceComponent {
  obj: any = {}
  notyf: Notyf;
  monthList = [
    { value: '01', label: 'January' },
    { value: '02', label: 'February' },
    { value: '03', label: 'March' },
    { value: '04', label: 'April' },
    { value: '05', label: 'May' },
    { value: '06', label: 'June' },
    { value: '07', label: 'July' },
    { value: '08', label: 'August' },
    { value: '09', label: 'September' },
    { value: '10', label: 'October' },
    { value: '11', label: 'November' },
    { value: '12', label: 'December' }
  ];

  checkUncheckAll() {
    // Header checkbox applies to full list (all pages), not just current page
    (this.originalList || this.AttendanceMasterList).forEach(
      (item: any) => (item.editable = this.masterSelected),
    );
  }
  masterSelected: boolean = false;

  isAllSelected() {
    const list = this.originalList?.length
      ? this.originalList
      : this.AttendanceMasterList;
    this.masterSelected =
      list.length > 0 && list.every((item: any) => item.editable);
  }

  getMin(a: number, b: number): number {
    return Math.min(a, b);
  }
  onItemsPerPageChange(value: number | string) {
    this.itemsPerPage = Number(value) || 10;
    this.currentPage = 1;
    this.applyListFilters();
  }
  dayList: string[] = [];

  generateDayList(startDate: string | Date, endDate: string | Date): void {
    const start = new Date(startDate);
    const end = new Date(endDate);

    this.dayList = [];

    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      console.error('Invalid date range');
      return;
    }

    let current = new Date(start);

    while (current <= end) {
      const day = current.getDate().toString().padStart(2, '0');
      const month = (current.getMonth() + 1).toString().padStart(2, '0'); // Months are 0-based
      const year = current.getFullYear();
      const weekday = current.toLocaleDateString('en-US', { weekday: 'short' });
      this.dayList.push(`${day} ${month} ${weekday}`);


      current.setDate(current.getDate() + 1);
    }

    console.log(this.dayList);
  }
  status: any = [{ value: 'active', label: 'ACTIVE' }, { value: 'inactive', label: 'INACTIVE' }]

  // onSubmit() {
  //    console.log(this.obj)
  // }
  AttendanceMasterList: any = [];
  filteredList: any[] = [];
  editingId: number | null = null;
  minDate: any
  fromDashboard: any = 'false'
  dashboardStatusFilter: string = '';
  constructor(
    private master: MasterService,
    private attendanceService: AttendanceService,
    public statusService: StatusService,
    private router: Router,
    private route: ActivatedRoute
  ) {
    // Check if we came from the dashboard, e.g., via a query param
    this.fromDashboard = this.route.snapshot.queryParamMap.get('fromDashboard');
    this.dashboardStatusFilter = this.route.snapshot.queryParamMap.get('status') || '';
    const today1 = new Date();
    if (this.fromDashboard == 'true') {
      this.obj['emp_id'] = 'All';

      const today = new Date();
      const year = today.getFullYear();
      const month = (today.getMonth() + 1).toString().padStart(2, '0');
      const day = today.getDate().toString().padStart(2, '0');
      // Use the date selected in the dashboard date filter, if any
      const dashboardDate = this.route.snapshot.queryParamMap.get('date') || '';
      const selectedDay = /^\d{4}-\d{2}-\d{2}$/.test(dashboardDate) ? dashboardDate : `${year}-${month}-${day}`;

      this.obj['startDate'] = selectedDay;
      this.obj['endDate'] = selectedDay;
      this.fetchAttendance();


    } else {
      this.fromDashboard = 'false'
    }
    this.minDate = today1.toISOString().split('T')[0]; // today
    this.notyf = new Notyf();
  }
  setMinToDate() {
    if (this.obj['startDate']) {
      const fromDate = new Date(this.obj['startDate']);

      if (!isNaN(fromDate.getTime())) {  // ✅ valid date check
        this.minDate = fromDate.toISOString().split('T')[0]; // YYYY-MM-DD
      }
    }

  }
  getToDateMin(): string {
    return this.newObj['startDate'] || this.minDate;
  }
  yearList: any = [];
  EmpList: any = []
  AttendanceList: any = []
  searchText: any = ''
  originalList: any = []
  currentPage = 1;
  itemsPerPage = 10;
  totalPages = 1;
  pageNumbers: number[] = [];

  /** Recompute filtered rows + page slice + page numbers */
  applyListFilters(): void {
    const q = String(this.searchText || '').trim().toLowerCase();
    if (!q) {
      this.filteredList = [...(this.originalList || [])];
    } else {
      this.filteredList = (this.originalList || []).filter((item: any) =>
        item.employee_name?.toLowerCase().includes(q) ||
        (item.date && String(item.date).toLowerCase().includes(q)) ||
        (item.status && String(item.status).toLowerCase().includes(q)) ||
        (item.checkIn && String(item.checkIn).toLowerCase().includes(q)) ||
        (item.checkOut && String(item.checkOut).toLowerCase().includes(q))
      );
    }

    this.totalPages = Math.max(1, Math.ceil(this.filteredList.length / this.itemsPerPage) || 1);
    if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
    if (this.currentPage < 1) this.currentPage = 1;
    this.pageNumbers = Array.from({ length: this.totalPages }, (_, i) => i + 1);
    this.slicePage();
    this.updateVisiblePages();
  }

  slicePage(): void {
    const start = (this.currentPage - 1) * this.itemsPerPage;
    this.AttendanceMasterList = this.filteredList.slice(start, start + this.itemsPerPage);
  }

  updateDisplayedList() {
    this.applyListFilters();
  }

  goToPage(page: number, event?: Event) {
    event?.preventDefault();
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.slicePage();
    this.updateVisiblePages();
  }

  applyFilter(event: any) {
    this.searchText = event?.target?.value || '';
    this.currentPage = 1;
    this.applyListFilters();
  }

  async ngOnInit() {

    await this.empList();
    await this.getYear();
    this.applyListFilters();

  }

  fetchAttendance() {
    this.AttendanceList = []
    this.originalList = []
    // console.log(this.AttendanceMasterList, "Attendance master list 111")
    this.attendanceService.getdateWiseAttendance(this.obj).subscribe((response: any) => {

      let message = response.message ? response.message : 'Data found Successfully';
      let status = this.statusService.handleResponseStatus(response.status, message);
      if (status == true) {
        const rows = response.data || [];
        if (rows.length) {
          this.notyf.success(response.message || 'Employees loaded successfully');
        }
        this.AttendanceMasterList = [];
        this.AttendanceMasterList = rows;
        const statusMap: Record<string, string> = {
          'Week Off': 'WO',
          'Present': 'P',
          'Absent': 'Absent',
          'Restricted Holiday': 'RH',
          'Gazetted Holiday': 'GH',
          'Holiday': 'GH',
          'Full Day Leave': 'Leave Applied - Full Day',
          'On Leave': 'Leave Applied - Full Day',
          'First Half': 'Leave Applied - First Half',
          'Second Half': 'Leave Applied - Second Half',
          'First Half Leave': 'Leave Applied - First Half',
          'Second Half Leave': 'Leave Applied - Second Half',
          'Leave Applied - Full Day': 'Leave Applied - Full Day',
          'Leave Applied - First Half': 'Leave Applied - First Half',
          'Leave Applied - Second Half': 'Leave Applied - Second Half',
        };
        this.AttendanceMasterList = this.AttendanceMasterList.map((item: any) => ({
          ...item,
          status: statusMap[item.status] || item.status,
          // UI shows HH:mm only (no seconds)
          checkIn: this.toTimeWithoutSeconds(item.checkIn),
          checkOut: this.toTimeWithoutSeconds(item.checkOut),
        }));

        // When navigating from dashboard with a status filter, keep only matching rows
        if (this.fromDashboard === 'true' && this.dashboardStatusFilter) {
          const filterMap: Record<string, string> = { present: 'P', absent: 'A', leave: 'L' };
          const target = filterMap[this.dashboardStatusFilter.toLowerCase()];
          if (target) {
            const before = this.AttendanceMasterList.length;
            this.AttendanceMasterList = this.AttendanceMasterList.filter((item: any) => {
              if (target === 'A') return item.status === 'A' || item.status === 'Absent';
              if (target === 'L') return item.status === 'L' || String(item.status).startsWith('Leave Applied');
              return item.status === target;
            });
            if (before > 0 && this.AttendanceMasterList.length === 0) {
              this.notyf.error(
                target === 'P'
                  ? 'No employees are Present for this date'
                  : target === 'A'
                    ? 'No employees are Absent for this date'
                    : 'No matching attendance records for this date',
              );
            }
          }
        }

        if (!(response.data || []).length) {
          this.notyf.error(
            response.message ||
              'No active approved employees found for this branch. Add or approve employees first.',
          );
        }

        this.originalList = [...this.AttendanceMasterList];
        this.filteredList = [...this.originalList];
        this.searchText = '';
        this.currentPage = 1;
        this.masterSelected = false;
        this.generateDayList(this.obj['startDate'], this.obj['endDate']);
        this.applyListFilters();
      } else if (status == false) {
        this.originalList = [];
        this.filteredList = [];
        this.AttendanceMasterList = [];
        this.applyListFilters();
        this.notyf.error(response.message)
      }
      else if (status == 'expired') {
        this.AttendanceMasterList = [];
        this.router.navigate(['login'])
      }
    },
      (error: any) => {
        this.originalList = [];
        this.filteredList = [];
        this.AttendanceMasterList = [];
        this.applyListFilters();
        console.error('Error loading employees:', error);
        this.notyf.error(error?.error?.message || 'Failed to load employees. Please try again.');
      }
    );

  }

  export(): void {
    const exportData: any[] = [];

    this.AttendanceMasterList.forEach((employee: any) => {
      const row: any = {};
      row['Employee'] = employee.employee_name;

      this.dayList.forEach(day => {
        const dayNum = day.slice(0, 2); // "01", "02", ...
        const match = employee.data.find((entry: any) =>
          entry.date.endsWith(`-${dayNum}`)
        );

        row[day] = this.mapStatus(match?.status || '');
      });

      exportData.push(row);
    });

    const worksheet: XLSX.WorkSheet = XLSX.utils.json_to_sheet(exportData);
    const workbook: XLSX.WorkBook = {
      Sheets: { 'Attendance': worksheet },
      SheetNames: ['Attendance']
    };

    const excelBuffer: any = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8'
    });

    FileSaver.saveAs(blob, 'Monthly_Attendance.xlsx');
  }

  mapStatus(status: string): string {
    const map: any = {
      'Present': 'P',
      'Absent': 'A',
      'Leave': 'L',
      'Holiday': 'H',
      'Off Day': 'O',
      'Week Off': 'WO'
    };
    return map[status] || status;
  }

  // Optional: map full status to short code
  getShortStatus(status: string): string {
    const map: any = {
      'Present': 'P',
      'Absent': 'A',
      'Leave': 'L',
      'Holiday': 'H',
      'Off Day': 'O',
      'Week Off': 'WO'
    };
    return map[status] || status;
  }



  async empList() {
    this.EmpList = []
    this.master.getemployeeList().subscribe((data: { [x: string]: any; data: any; }) => {
      console.log(data)
      if (data['status'] == true) {
        // Keep "All" so date-wise can load every employee in the branch
        const list = data.data || [];
        const hasAll = list.some(
          (item: any) => item?.value === 'All' || item?.label === 'All',
        );
        this.EmpList = hasAll
          ? list
          : [{ label: 'All', value: 'All' }, ...list];
        if (!this.obj['emp_id']) {
          this.obj['emp_id'] = 'All';
        }
      }
      else if (data['status'] == 'expired') {
        this.router.navigate(['login'])
      }
      else {
        this.notyf.error(data['message']);
      }
    });

  }
  async getYear() {
    this.yearList = []
    this.master.getAttendanceYear().subscribe((data: { [x: string]: any; data: any; }) => {
      console.log(data)
      if (data['status'] == true) {
        // this.notyf.success(data['message']);
        this.yearList = data.data;
        console.log(this.EmpList, "attendance master list");

      }
      else if (data['status'] == 'expired') {
        this.router.navigate(['login'])
      }
      else {
        this.notyf.error(data['message']);
      }
    });

  }
  getStatusClass(status: any): string {
    switch (status) {
      case 'pending': return 'bg-light-warning';
      case 'cancelled': return 'bg-light-danger';
      case 'completed': return 'bg-light-success';
      default: return 'bg-light-secondary';
    }
  }


  validateField(value: any, fieldName: string): boolean {
    if (!value || value.toString().trim() === '') {
      this.notyf.error(`Please enter a valid ${fieldName}`);
      return false;
    }
    return true;
  }
  newObj: any = {}
  updateFlag: boolean = false;
  applyUpdate(item: any) {
    //     Swal.fire({
    //       title: "Are you sure?",
    //       text: "Do you Want to Enable this",
    //       icon: "warning",
    //       showCancelButton: true,
    //       confirmButtonText: "Yes, Enable it!",
    //       cancelButtonText: "No, cancel!",
    //       reverseButtons: true
    //     }).then((result) => {
    //       if (result.isConfirmed) {
    //          item.editable = true // toggle enable/disable

    //       } else if (result.dismiss === Swal.DismissReason.cancel) {
    //  item.editable = false
    //       }
    //     });
    item.editable = true
  }

  update(data: any) {
    Swal.fire({
      title: "Are you sure?",
      text: "Do you Want to Update this",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, Update it!",
      cancelButtonText: "No, cancel!",
      reverseButtons: true
    }).then((result) => {
      if (result.isConfirmed) {

        this.newObj = { ...data };
        this.editingId = data.id;
        this.newObj.checkIn = this.toDateTimeWithSeconds(data?.date, data?.checkIn);
        this.newObj.checkOut = this.toDateTimeWithSeconds(data?.date, data?.checkOut);
        this.newObj.startDate = new Date(data.startDate);
        this.newObj.endDate = new Date(data.endDate);
        this.generateDayList(this.newObj.startDate, this.newObj.endDate);
        this.UpdateAttendance()
        // Swal.fire({
        //   title: "Deleted!",
        //   text: "Your file has been deleted.",
        //   icon: "success"
        // });
      } else if (result.dismiss === Swal.DismissReason.cancel) {

      }
    });

  }

  openupdate() {
    this.updateFlag = true;

  }

  UpdateAttendance() {
    this.attendanceService.updateAttendance(this.newObj).subscribe((data: {
      [x: string]: any;
    }) => {
      if (data['status'] == true) {
        this.notyf.success(data['message']);
        this.fetchAttendance();
        this.updateFlag = false;
      } else if (data['status'] == 'expired') {
        this.router.navigate(['login'])
      }
      else {
        this.notyf.error(data['message']);
      }
    },
      (error: any) => {
        this.notyf.error('Failed to update attendance. Please try again.');
      }
    );

  }


  /** Display / bind as HH:mm (drop seconds for type=time step=60). */
  toTimeWithoutSeconds(time: string | null | undefined): string {
    if (!time || time === '--') return '';
    const raw = String(time).trim();
    // "YYYY-MM-DD HH:mm:ss" or "HH:mm:ss" / "HH:mm"
    const m = raw.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?/);
    if (!m) return raw;
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  }

  /** Build "YYYY-MM-DD HH:mm:ss" (adds :00 if seconds missing). */
  toDateTimeWithSeconds(date: string, time: string | null | undefined): string | null {
    if (!time || time === '--') return null;
    const raw = String(time).trim();
    if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(raw)) {
      const [d, t] = raw.split(/\s+/);
      if (/^\d{2}:\d{2}:\d{2}/.test(t)) return `${d} ${t.slice(0, 8)}`;
      if (/^\d{2}:\d{2}$/.test(t)) return `${d} ${t}:00`;
      return `${d} ${t}`;
    }
    if (/^\d{2}:\d{2}:\d{2}/.test(raw)) return `${date} ${raw.slice(0, 8)}`;
    if (/^\d{2}:\d{2}$/.test(raw)) return `${date} ${raw}:00`;
    return `${date} ${raw}`;
  }

  correctAll() {
    // All pages: only rows whose checkbox is checked
    const selectedEmployees = (this.originalList || this.AttendanceMasterList)
      .filter((item: any) => item.editable === true)
      .map((item: any) => ({
        ...item,
        checkIn: this.toDateTimeWithSeconds(item.date, item.checkIn) ?? '--',
        checkOut: this.toDateTimeWithSeconds(item.date, item.checkOut) ?? '--',
      }));
    if (selectedEmployees.length == 0) {
      this.notyf.error('Please Select CheckBox');
      return;
    }
    this.attendanceService.BulkUpdateAttendance(selectedEmployees).subscribe((data: {
      [x: string]: any;
    }) => {
      if (data['status'] == true) {
        this.notyf.success(data['message']);
        this.fetchAttendance();
        this.updateFlag = false;
      } else if (data['status'] == 'expired') {
        this.router.navigate(['login'])
      }
      else {
        this.notyf.error(data['message']);
      }
    },
      (error: any) => {
        this.notyf.error('Failed to update attendance. Please try again.');
      }
    );

  }

  back() {
    this.updateFlag = false;
  }

  delete(item: any) {
    this.attendanceService.deleteAttendance(item).subscribe((data: { [x: string]: any; data: any; }) => {
      if (data['status'] == true) {
        this.notyf.success(data['message']);
        this.originalList = this.originalList.filter((row: any) => row.id !== item.id);
        this.applyListFilters();
      } else if (data['status'] == 'expired') {
        this.router.navigate(['login'])
      } else {
        this.notyf.error(data['message']);
      }
    })
  }
  visiblePages: number[] = [];
  updateVisiblePages() {
    if (!this.totalPages || this.totalPages < 1) {
      this.visiblePages = [];
      return;
    }
    const chunkSize = 5;
    const startPage = Math.floor((this.currentPage - 1) / chunkSize) * chunkSize + 1;
    const endPage = Math.min(startPage + chunkSize - 1, this.totalPages);

    this.visiblePages = [];
    for (let i = startPage; i <= endPage; i++) {
      this.visiblePages.push(i);
    }
  }


}
