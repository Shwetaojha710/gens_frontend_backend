import { CommonModule } from '@angular/common';
import { Component, HostListener } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Notyf } from 'notyf';
import { Router } from '@angular/router';
import * as XLSX from 'xlsx';
import * as FileSaver from 'file-saver';
import * as pdfMake from 'pdfmake/build/pdfmake';
import * as pdfFonts from 'pdfmake/build/vfs_fonts';
import { registerPdfMakeFonts } from '../../shared/utils/pdfmake-fonts';
import { ReportsService } from '../../services/reports.service';
import { MasterService } from '../../services/master.service';
import { EmployeeService } from '../../services/employee.service';
import { shiftDropdownOptions } from '../../shared/utils/shift-option.util';
import { ShiftSelectComponent } from '../../shared/shift-select/shift-select.component';

const pdfMakeX: any = pdfMake;
registerPdfMakeFonts(pdfMake, pdfFonts); // fonts for every pdfmake version

interface ColumnDef {
  key: string;
  label: string;
}

interface EditOption {
  value: string;
  label: string;
}

const NON_EDITABLE_FIELDS = new Set(['name', 'status', 'branch', 'weekOffDays', 'isContractual']);

const SELECT_FIELDS = new Set([
  'gender',
  'bloodGroup',
  'martialStatus',
  'shift',
  'department',
  'designation',
  'employmentType',
  'role',
  'reportingPerson',
  'country',
]);

@Component({
  selector: 'app-employee',
  imports: [CommonModule, FormsModule, ShiftSelectComponent],
  templateUrl: './employee.component.html',
  styleUrl: './employee.component.css'
})
export class EmployeeComponent {
  notyf: Notyf = new Notyf();

  statusFilter: string = 'active';
  groupBy: 'department' | 'designation' | 'none' = 'none';

  /** Same fields as Employee Joining / Personal Details form */
  allColumns: ColumnDef[] = [
    { key: 'empCode', label: 'Employee Code' },
    { key: 'firstName', label: 'First Name' },
    { key: 'lastName', label: 'Last Name' },
    { key: 'name', label: 'Full Name' },
    { key: 'mobile', label: 'Phone Number' },
    { key: 'alternateMobile', label: 'Alternate Phone Number' },
    { key: 'gender', label: 'Gender' },
    { key: 'email', label: 'Email' },
    { key: 'adhaarNo', label: 'Aadhaar Number' },
    { key: 'panNo', label: 'PAN' },
    { key: 'bloodGroup', label: 'Blood Group' },
    { key: 'martialStatus', label: 'Marital Status' },
    { key: 'joiningDate', label: 'Joining Date' },
    { key: 'education', label: 'Education' },
    { key: 'fatherName', label: 'Father Name' },
    { key: 'motherName', label: 'Mother Name' },
    { key: 'guarantorName', label: 'Guarantor Name' },
    { key: 'guarantorAge', label: 'Guarantor Age' },
    { key: 'guarantorRelation', label: 'Guarantor Relation' },
    { key: 'guarantorAddress', label: 'Guarantor Address' },
    { key: 'nationality', label: 'Nationality' },
    { key: 'dateOfBirth', label: 'DOB' },
    { key: 'age', label: 'Age' },
    { key: 'branch', label: 'Branch' },
    { key: 'shift', label: 'Shift' },
    { key: 'weekOffDays', label: 'Week Off Days' },
    { key: 'department', label: 'Department' },
    { key: 'designation', label: 'Designation' },
    { key: 'employmentType', label: 'Employment Type' },
    { key: 'isContractual', label: 'Contractual Employee' },
    { key: 'hourlyRate', label: 'Hourly Rate' },
    { key: 'role', label: 'Role' },
    { key: 'reportingPerson', label: 'Reporting Person' },
    { key: 'country', label: 'Country' },
    { key: 'pinCode', label: 'PIN Code' },
    { key: 'state', label: 'State' },
    { key: 'city', label: 'City' },
    { key: 'permanentAddress', label: 'Permanent Address' },
    { key: 'currentAddress', label: 'Current Address' },
    { key: 'status', label: 'Status' },
  ];

  /** Default visible set — keep table readable; rest via Select Columns */
  selectedColumns: string[] = [
    'empCode',
    'name',
    'department',
    'designation',
    'gender',
    'email',
    'mobile',
    'joiningDate',
    'status',
  ];
  isColumnMenuOpen = false;

  totalEmployees = 0;
  employees: any[] = [];

  searchText: string = '';
  originalList: any[] = [];
  pagedEmployees: any[] = [];
  currentPage = 1;
  itemsPerPage = 10;
  totalPages = 0;

  editOpen = false;
  editSaving = false;
  editEmployee: any = null;
  editField = '';
  editLabel = '';
  editValue: any = '';
  editOptions: EditOption[] = [];
  editInputType: 'text' | 'date' | 'number' | 'select' = 'text';

  private readonly genderOptions: EditOption[] = [
    { value: 'Male', label: 'Male' },
    { value: 'Female', label: 'Female' },
    { value: 'Other', label: 'Other' },
  ];
  private readonly maritalOptions: EditOption[] = [
    { value: 'Single', label: 'Single' },
    { value: 'Married', label: 'Married' },
    { value: 'Divorced', label: 'Divorced' },
    { value: 'Separated', label: 'Separated' },
    { value: 'Widowed', label: 'Widowed' },
  ];
  private readonly bloodOptions: EditOption[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
    .map((value) => ({ value, label: value }));
  private readonly roleOptions: EditOption[] = [
    { value: 'director', label: 'Director' },
    { value: 'manager', label: 'Manager' },
    { value: 'project_manager', label: 'Project Manager' },
    { value: 'teamLeader', label: 'Team Leader' },
    { value: 'hr', label: 'HR' },
    { value: 'employee', label: 'Employee' },
  ];

  constructor(
    private reportsService: ReportsService,
    private masterService: MasterService,
    private employeeService: EmployeeService,
    private router: Router
  ) {
    this.loadReport();
  }

  isMissing(value: any): boolean {
    const text = String(value ?? '').trim();
    return !text || text === 'N/A' || text === 'Unassigned';
  }

  canEditMissing(member: any, key: string): boolean {
    if (!member || NON_EDITABLE_FIELDS.has(key)) return false;
    return this.isMissing(member[key]);
  }

  openMissingEdit(member: any, col: ColumnDef, event: Event) {
    event.stopPropagation();
    if (!this.canEditMissing(member, col.key)) return;
    if (col.key === 'designation' && !member.departmentId) {
      this.notyf.error('Please set department first');
      return;
    }

    this.editEmployee = member;
    this.editField = col.key;
    this.editLabel = col.label;
    this.editValue = '';
    this.editOptions = [];
    this.editInputType = SELECT_FIELDS.has(col.key)
      ? 'select'
      : col.key === 'joiningDate' || col.key === 'dateOfBirth'
        ? 'date'
        : col.key === 'age' || col.key === 'guarantorAge' || col.key === 'hourlyRate'
          ? 'number'
          : 'text';
    this.editOpen = true;
    this.loadEditOptions(member, col.key);
  }

  closeMissingEdit() {
    if (this.editSaving) return;
    this.editOpen = false;
    this.editEmployee = null;
    this.editField = '';
    this.editValue = '';
    this.editOptions = [];
  }

  saveMissingEdit() {
    const value = typeof this.editValue === 'string' ? this.editValue.trim() : this.editValue;
    if (value === '' || value == null) {
      this.notyf.error('Please enter a value');
      return;
    }
    if (!this.editEmployee?.id || !this.editField) return;

    this.editSaving = true;
    this.reportsService.updateEmployeeReportField({
      employeeId: this.editEmployee.id,
      field: this.editField,
      value,
    }).subscribe({
      next: (res: any) => {
        this.editSaving = false;
        if (res.status === true) {
          this.notyf.success(res.message || 'Updated');
          this.closeMissingEdit();
          this.loadReport();
          return;
        }
        if (res.status === 'expired') {
          this.router.navigate(['login']);
          return;
        }
        this.notyf.error(res.message || 'Unable to update');
      },
      error: (err: any) => {
        this.editSaving = false;
        this.notyf.error(err?.error?.message || 'Unable to update');
      },
    });
  }

  private loadEditOptions(member: any, key: string) {
    if (key === 'gender') this.editOptions = this.genderOptions;
    else if (key === 'martialStatus') this.editOptions = this.maritalOptions;
    else if (key === 'bloodGroup') this.editOptions = this.bloodOptions;
    else if (key === 'role') this.editOptions = this.roleOptions;
    else if (key === 'department') {
      this.masterService.Departmentsdd({}).subscribe((res: any) => {
        this.editOptions = this.toOptions(res?.data, 'value', 'label');
      });
    } else if (key === 'designation') {
      this.masterService.designationDD({ department: member.departmentId }).subscribe((res: any) => {
        this.editOptions = this.toOptions(res?.data, 'value', 'label');
      });
    } else if (key === 'employmentType') {
      this.masterService.getEmployee().subscribe((res: any) => {
        this.editOptions = this.toOptions(res?.data, 'id', 'name');
      });
    } else if (key === 'shift') {
      this.masterService.getshifts().subscribe((res: any) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        this.editOptions = shiftDropdownOptions(rows);
      });
    } else if (key === 'reportingPerson') {
      this.masterService.getemployeeList().subscribe((res: any) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        this.editOptions = rows
          .filter((row: any) => row?.value && row.value !== 'All' && row.value !== member.id)
          .map((row: any) => ({ value: String(row.value), label: String(row.label || '') }));
      });
    } else if (key === 'country') {
      this.employeeService.getCountry().subscribe((res: any) => {
        const rows = Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
        this.editOptions = this.toOptions(rows, 'value', 'label');
      });
    }
  }

  private toOptions(rows: any, valueKey: string, labelKey: string): EditOption[] {
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row: any) => ({
        value: String(row?.[valueKey] ?? row?.value ?? row?.id ?? ''),
        label: String(row?.[labelKey] ?? row?.label ?? row?.name ?? ''),
      }))
      .filter((row: EditOption) => row.value && row.label);
  }

  loadReport() {
    this.reportsService.getEmployeeReport(this.statusFilter).subscribe({
      next: (res: any) => {
        if (res.status === true) {
          this.totalEmployees = res.data?.totalEmployees || 0;
          this.employees = res.data?.employees || [];
          this.applySortAndFilter();
          return;
        }
        if (res.status === 'expired') {
          this.router.navigate(['login']);
          return;
        }
        this.notyf.error(res.message || 'Unable to load employee report');
      },
      error: (err: any) => {
        this.notyf.error(err?.error?.message || 'Unable to load employee report');
      }
    });
  }

  onStatusChange() {
    this.loadReport();
  }

  onGroupByChange() {
    this.applySortAndFilter();
  }

  applySortAndFilter() {
    let list = [...this.employees];

    if (this.groupBy !== 'none') {
      const field = this.groupBy === 'department' ? 'department' : 'designation';
      list.sort((a, b) => String(a[field] || '').localeCompare(String(b[field] || '')));
    }

    if (this.searchText) {
      const search = this.searchText.toLowerCase();
      list = list.filter((item) => JSON.stringify(item).toLowerCase().includes(search));
    }

    this.originalList = list;
    this.currentPage = 1;
    this.updateDisplayedList();
  }

  applyFilter(event: any) {
    this.searchText = (event?.target?.value || '').trim();
    this.applySortAndFilter();
  }

  updateDisplayedList() {
    const start = (this.currentPage - 1) * this.itemsPerPage;
    const end = start + this.itemsPerPage;
    this.pagedEmployees = this.originalList.slice(start, end);
    this.totalPages = Math.ceil(this.originalList.length / this.itemsPerPage);
  }

  onItemsPerPageChange(event: any) {
    this.itemsPerPage = +event.target.value;
    this.currentPage = 1;
    this.updateDisplayedList();
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages) return;
    this.currentPage = page;
    this.updateDisplayedList();
  }

  getMin(a: number, b: number): number {
    return Math.min(a, b);
  }

  getStatusBadge(status: string): string {
    return status === 'active' ? 'bg-label-success' : 'bg-label-danger';
  }

  isColumnSelected(key: string): boolean {
    return this.selectedColumns.includes(key);
  }

  toggleColumn(key: string) {
    if (this.selectedColumns.includes(key)) {
      if (this.selectedColumns.length === 1) {
        this.notyf.error('At least one column must be selected');
        return;
      }
      this.selectedColumns = this.selectedColumns.filter((c) => c !== key);
    } else {
      this.selectedColumns = [...this.selectedColumns, key];
    }
  }

  selectAllColumns(event: Event) {
    event.stopPropagation();
    this.selectedColumns = this.allColumns.map((c) => c.key);
  }

  resetDefaultColumns(event: Event) {
    event.stopPropagation();
    this.selectedColumns = [
      'empCode',
      'name',
      'department',
      'designation',
      'gender',
      'email',
      'mobile',
      'joiningDate',
      'status',
    ];
  }

  get visibleColumns(): ColumnDef[] {
    return this.allColumns.filter((col) => this.selectedColumns.includes(col.key));
  }

  toggleColumnMenu(event: Event) {
    event.stopPropagation();
    this.isColumnMenuOpen = !this.isColumnMenuOpen;
  }

  @HostListener('document:click')
  closeColumnMenu() {
    this.isColumnMenuOpen = false;
  }

  private buildExportRows(): any[] {
    const columns = this.visibleColumns;
    return this.originalList.map((employee) => {
      const row: any = {};
      columns.forEach((col) => {
        row[col.label] = employee[col.key];
      });
      return row;
    });
  }

  exportExcel(): void {
    const exportData = this.buildExportRows();
    if (!exportData.length) {
      this.notyf.error('No data to export');
      return;
    }

    const worksheet: XLSX.WorkSheet = XLSX.utils.json_to_sheet(exportData);
    const workbook: XLSX.WorkBook = {
      Sheets: { 'Employee Report': worksheet },
      SheetNames: ['Employee Report']
    };

    const excelBuffer: any = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8'
    });

    FileSaver.saveAs(blob, 'Employee_Report.xlsx');
  }

  exportPdf(): void {
    const columns = this.visibleColumns;
    const exportData = this.buildExportRows();
    if (!exportData.length) {
      this.notyf.error('No data to export');
      return;
    }

    const body = [
      columns.map((col) => col.label),
      ...exportData.map((row) => columns.map((col) => String(row[col.label] ?? '')))
    ];

    const docDefinition: any = {
      pageOrientation: 'landscape',
      content: [
        { text: 'Employee Report', style: 'header' },
        {
          table: {
            headerRows: 1,
            widths: columns.map(() => '*'),
            body
          },
          fontSize: 8
        }
      ],
      styles: {
        header: { fontSize: 16, bold: true, margin: [0, 0, 0, 10] }
      }
    };

    pdfMake.createPdf(docDefinition).download('Employee_Report.pdf');
  }
}
