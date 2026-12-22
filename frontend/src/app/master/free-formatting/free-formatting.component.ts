import { CommonModule } from '@angular/common';
import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { Notyf } from 'notyf';
import { Subscription } from 'rxjs';
import Swal from 'sweetalert2';
import { MasterService } from '../../services/master.service';
import { DocumentTemplateComponent } from '../document-template/document-template.component';
import { FreeFormattingService } from './free-formatting.service';

@Component({
  selector: 'app-free-formatting',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, DocumentTemplateComponent],
  templateUrl: './free-formatting.component.html',
  styleUrl: './free-formatting.component.css',
})
export class FreeFormattingComponent implements OnInit, OnDestroy {
  @ViewChild('bodyEditor') bodyEditor?: DocumentTemplateComponent;
  @ViewChild('ffdFrame') ffdFrame?: ElementRef<HTMLIFrameElement>;
  private framePath = '';
  private pendingEditWait: ((ok: boolean) => void) | null = null;
  notyf = new Notyf();
  templates: any[] = [];
  runs: any[] = [];
  employees: any[] = [];
  employeeTab: 'active' | 'inactive' = 'active';
  loading = false;
  saving = false;
  serviceOk: boolean | null = null;
  serviceMsg = '';
  libreofficeOk = false;

  showUpload = false;
  uploadName = '';
  uploadCategory = 'custom';
  uploadEngine = 'lo';
  uploadDoc: File | null = null;
  uploadRef: File | null = null;

  showGenerate = false;
  genTemplateId = '';
  genEmployeeId: string | null = null;
  genPreview: Record<string, string> | null = null;
  genMapped: string[] = [];
  genFields: { key: string; label: string; original: string; value: string }[] = [];
  generating = false;
  previewLoading = false;
  lastGenerated: any = null;
  runPreviewUrl: SafeResourceUrl | null = null;
  runPreviewName = '';
  private runPreviewObjectUrl: string | null = null;
  previewing = false;
  employeesLoading = false;
  empSearch = '';
  showEmpList = false;
  visibleEmps: any[] = [];
  private empFilterTimer: ReturnType<typeof setTimeout> | null = null;
  private previewSub?: Subscription;

  editorUrl: SafeResourceUrl | null = null;
  editorId = '';
  isNewDraft = false;
  draftPythonId = '';
  private draftSaved = false;
  editorView: 'edit' | 'mapper' = 'mapper';
  settingsOpen = false;
  bodyReady = false;
  private pendingDocx: File | null = null;
  private hydrateTimer: ReturnType<typeof setTimeout> | null = null;
  mappedNames: string[] = [];
  letterheadMode: 'image' | 'blank' = 'image';
  letterheadUrl: string | null = null;
  uploadingLetterhead = false;
  letterheadBusy = false;
  removeFooterLetterhead = true;
  private editorUrlRaw = '';
  private companyLetterheadBase64 = '';

  branchList: { id: string; name: string }[] = [];

  categories = [
    { value: 'offer', label: 'Offer' },
    { value: 'appointment', label: 'Appointment' },
    { value: 'nda', label: 'NDA' },
    { value: 'relieving', label: 'Relieving' },
    { value: 'service', label: 'Service Agreement' },
    { value: 'experience', label: 'Experience' },
    { value: 'custom', label: 'Custom' },
  ];

  pageSizeOptions = [
    { id: 'A4', label: 'A4 (210×297 mm)' },
    { id: 'Letter', label: 'Letter (8.5×11 in)' },
    { id: 'Legal', label: 'Legal (8.5×14 in)' },
    { id: 'A5', label: 'A5 (148×210 mm)' },
  ];
  topPadOptions = [0, 2, 4, 5, 8, 10, 12, 15, 18, 20, 22, 25, 28, 30, 35, 40];
  bottomPadOptions = [0, 5, 8, 10, 12, 15, 18, 20, 25, 30, 35, 40];
  lhBandOptions = Array.from({ length: 81 }, (_, i) => 10 + i);
  hfFontSizes = ['8pt', '9pt', '10pt', '11pt', '12pt', '14pt'];
  fontFamilies = ['Times New Roman', 'Calibri', 'Arial', 'Georgia', 'Cambria'];
  fontSizes = ['10pt', '11pt', '12pt', '13pt', '14pt'];

  studioVariables = [
    { key: 'Employee_Name', label: 'Employee name' },
    { key: 'Employee_ID', label: 'Employee ID' },
    { key: 'Employee_Code', label: 'Employee code' },
    { key: 'Father_Name', label: 'Father name' },
    { key: 'Address', label: 'Address' },
    { key: 'Email', label: 'Email' },
    { key: 'Mobile', label: 'Mobile' },
    { key: 'Date_of_Birth', label: 'Date of birth' },
    { key: 'Designation', label: 'Designation' },
    { key: 'Department', label: 'Department' },
    { key: 'Joining_Date', label: 'Joining date' },
    { key: 'Work_Location', label: 'Work location' },
    { key: 'Reporting_Manager', label: 'Reporting manager' },
    { key: 'Letter_Date', label: 'Issue date' },
    { key: 'Monthly_Salary', label: 'Monthly CTC' },
    { key: 'Annual_CTC', label: 'Annual CTC' },
    { key: 'Basic_Salary', label: 'Basic' },
    { key: 'HRA', label: 'HRA' },
    { key: 'Allowance', label: 'Special allowance' },
    { key: 'Net_Salary', label: 'In-hand monthly' },
    { key: 'Fixed_Cost', label: 'Fixed cost' },
    { key: 'Recruitment_Cost', label: 'Recruitment cost (60%)' },
    { key: 'Training_Cost', label: 'Training cost (40%)' },
    { key: 'Salary_Per_Day', label: 'Salary per day' },
    { key: 'Computer_Time_Per_Day', label: 'Computer time per day (50%)' },
    { key: 'Company_Name', label: 'Company name' },
    { key: 'Company_Address', label: 'Company address' },
    { key: 'Authorized_Signatory', label: 'HR / signatory' },
    { key: 'employee_name', label: 'Employee Name (first + last)' },
    { key: 'first_name', label: 'First Name' },
    { key: 'last_name', label: 'Last Name' },
    { key: 'employee_id', label: 'Employee ID / Code' },
    { key: 'designation', label: 'Designation' },
    { key: 'department', label: 'Department' },
    { key: 'joining_date', label: 'Joining Date' },
    { key: 'employment_type', label: 'Employment Type' },
    { key: 'contractual', label: 'Contractual Employee (Yes / No)' },
    { key: 'role', label: 'Role' },
    { key: 'reporting_manager', label: 'Reporting Person' },
    { key: 'branch', label: 'Branch' },
    { key: 'work_location', label: 'Work Location' },
    { key: 'shift_name', label: 'Shift Name' },
    { key: 'shift_timing', label: 'Shift Timing' },
    { key: 'basic_salary', label: 'Basic Salary (monthly)' },
    { key: 'hra', label: 'HRA (monthly)' },
    { key: 'special_allowance', label: 'Special / Misc Allowance (monthly)' },
    { key: 'gross_salary', label: 'Gross Remuneration (monthly)' },
    { key: 'gross_annual', label: 'Gross Remuneration (annual)' },
    { key: 'in_hand', label: 'In Hand Remuneration (annual)' },
    { key: 'in_hand_monthly', label: 'In Hand Remuneration (monthly)' },
    { key: 'monthly_ctc', label: 'Monthly CTC' },
    { key: 'annual_ctc', label: 'Annual CTC' },
    { key: 'employee_pf', label: 'Employee PF (monthly)' },
    { key: 'employer_pf', label: 'Employer PF (monthly)' },
    { key: 'ctc_in_words', label: 'Annual CTC in Words' },
    { key: 'salary_table', label: 'Salary Table' },
    { key: 'salary_annexure', label: 'Salary Annexure' },
    { key: 'salary_annexure_table', label: 'Salary Annexure table only' },
    { key: 'fixed_cost', label: 'Fixed cost (monthly CTC)' },
    { key: 'recruitment_cost', label: 'Recruitment cost (60% of monthly CTC)' },
    { key: 'training_cost', label: 'Training cost (40% of monthly CTC)' },
    { key: 'salary_per_day', label: 'Salary per day' },
    { key: 'computer_time_per_day', label: 'Computer time per day' },
    { key: 'calendar_days_month', label: 'Calendar days / month' },
    { key: 'working_days_month', label: 'Working days / month' },
    { key: 'gender', label: 'Gender' },
    { key: 'gender_title', label: 'Mr. / Ms.' },
    { key: 'relation', label: 'S/O or D/O' },
    { key: 'father_name', label: 'Father Name' },
    { key: 'mother_name', label: 'Mother Name' },
    { key: 'date_of_birth', label: 'Date of Birth' },
    { key: 'age', label: 'Age' },
    { key: 'blood_group', label: 'Blood Group' },
    { key: 'marital_status', label: 'Marital Status' },
    { key: 'nationality', label: 'Nationality' },
    { key: 'pan_no', label: 'PAN No' },
    { key: 'aadhaar_no', label: 'Aadhaar Number' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone Number' },
    { key: 'alternate_phone', label: 'Alternate Phone Number' },
    { key: 'permanent_address', label: 'Permanent Address' },
    { key: 'current_address', label: 'Current Address' },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State' },
    { key: 'pin_code', label: 'PIN Code' },
    { key: 'country', label: 'Country' },
    { key: 'guarantor_name', label: 'Guarantor Name' },
    { key: 'guarantor_age', label: 'Guarantor Age' },
    { key: 'guarantor_relation', label: 'Guarantor Relation' },
    { key: 'guarantor_address', label: 'Guarantor Address' },
    { key: 'company_name', label: 'Company Name' },
    { key: 'company_address', label: 'Company Address' },
    { key: 'hr_name', label: 'HR Name' },
    { key: 'issue_date', label: 'Issue Date' },
  ];

  form: any = this.blankForm();

  constructor(
    private ffd: FreeFormattingService,
    private master: MasterService,
    private sanitizer: DomSanitizer,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.checkHealth();
    this.loadTemplates();
    this.loadBranches();
    this.loadLetterhead();
    window.addEventListener('message', this.onMapperMessage);
    this.route.paramMap.subscribe((p) => {
      const id = p.get('id');
      if (id === 'new') this.startNewEditor();
      else if (id) {
        this.isNewDraft = false;
        this.openEditor(id);
      }       else {
        this.isNewDraft = false;
        this.editorUrl = null;
        this.editorId = '';
      }
    });
  }

  blankForm() {
    return {
      id: '',
      name: '',
      category: 'custom',
      activeStatus: 'active',
      status: '',
      pageCount: null,
      hasMapping: false,
      engine: 'lo',
      branchIds: [] as string[],
      assignAllBranches: true,
      letterheadBlank: false,
      letterheadPages: 'all',
      letterheadHeaderMm: 28,
      letterheadFooterMm: 40,
      pageSize: 'A4',
      topPaddingMm: null as number | null,
      bottomPaddingMm: null as number | null,
      includeSalaryAnnexure: false,
      defaultFontFamily: 'Times New Roman',
      defaultFontSize: '12pt',
      headerFooter: this.emptyHf(),
      bodyHtml: '',
    };
  }

  emptyHf() {
    return {
      header: { enabled: false, text: '', align: 'center', fontSize: '10pt', bold: false, offsetMm: 8 },
      footer: {
        enabled: false,
        text: '',
        align: 'center',
        fontSize: '10pt',
        bold: false,
        offsetMm: 8,
        pageNumber: false,
      },
      pages: 'all',
    };
  }

  normalizeHf(raw: any) {
    const d = this.emptyHf();
    if (!raw || typeof raw !== 'object') return d;
    return {
      header: { ...d.header, ...(raw.header || {}) },
      footer: { ...d.footer, ...(raw.footer || {}) },
      pages: raw.pages || 'all',
    };
  }

  get effectiveTopPadMm(): number {
    if (this.form.topPaddingMm != null) return this.form.topPaddingMm;
    return this.letterheadMode === 'image' && this.letterheadUrl ? 28 : 20;
  }

  get autoBottomPadMm(): number {
    return 18;
  }

  checkHealth(): void {
    this.ffd.health().subscribe({
      next: (res) => {
        this.serviceOk = !!res?.data?.ok && res?.status === true;
        this.libreofficeOk = !!res?.data?.libreoffice;
        this.serviceMsg = res?.message || '';
      },
      error: () => {
        this.serviceOk = false;
        this.libreofficeOk = false;
        this.serviceMsg = 'Start python-service\\START_FFD.bat and click Retry.';
      },
    });
  }

  loadTemplates(): void {
    this.loading = true;
    this.ffd.listTemplates().subscribe({
      next: (res) => {
        this.loading = false;
        if (res?.status === true) this.templates = res.data || [];
        else this.notyf.error(res?.message || 'Failed to load templates');
      },
      error: () => {
        this.loading = false;
        this.notyf.error('Failed to load templates');
      },
    });
  }

  loadEmployees(): void {
    if (this.employeesLoading) return;
    this.employeesLoading = true;
    this.master.getEmployeeListAll().subscribe({
      next: (res: any) => {
        this.employeesLoading = false;
        if (res?.status === true) {
          const list = Array.isArray(res.data) ? res.data : [];
          this.employees = list
            .filter((e: any) => e && e.value && e.value !== 'All')
            .map((e: any) => {
              const rawLabel = String(e.label || '').trim();
              const inactive = /\(Inactive\)\s*$/i.test(rawLabel);
              const label = rawLabel.replace(/\s*\(Inactive\)\s*$/i, '');
              const codeMatch = label.match(/\(([^)]+)\)\s*$/) || label.match(/[-–]\s*([A-Za-z0-9]+)\s*$/);
              const name = label
                .replace(/\s*\([^)]+\)\s*$/, '')
                .replace(/\s*[-–]\s*[A-Za-z0-9]+\s*$/, '')
                .trim();
              const parts = name.split(/\s+/);
              return {
                id: e.value,
                label,
                empCode: codeMatch ? codeMatch[1] : '',
                firstName: parts[0] || name,
                lastName: parts.slice(1).join(' '),
                status: inactive ? 'inactive' : 'active',
              };
            });
        } else {
          this.employees = [];
          this.notyf.error(res?.message || 'Could not load employees');
        }
      },
      error: () => {
        this.employeesLoading = false;
        this.notyf.error('Could not load employees');
      },
    });
  }

  searchEmployee = (term: string, e: any): boolean => {
    const hay = [e.label, e.empCode, e.email, e.mobile, e.firstName, e.lastName]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return term
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .every((w) => hay.includes(w));
  };

  private empId(v: any): string {
    if (!v) return '';
    if (typeof v === 'object') return String(v.id || v.employeeId || '').trim();
    return String(v).trim();
  }

  loadBranches(): void {
    this.master.BranchDD().subscribe({
      next: (res: any) => {
        if (res?.status) {
          const raw = Array.isArray(res.data) ? res.data : res.data?.branches || [];
          this.branchList = (raw || [])
            .map((b: any) => ({ id: b.id, name: b.name || b.branchName || 'Branch' }))
            .filter((b: any) => !!b.id);
        }
      },
      error: () => {},
    });
  }

  loadLetterhead(): void {
    this.master.getLetterhead().subscribe({
      next: (res: any) => {
        if (res?.status) {
          this.letterheadUrl = res.data?.url || null;
          this.companyLetterheadBase64 = res.data?.base64 || '';
        }
      },
      error: () => {},
    });
  }

  onDoc(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0] || null;
    this.uploadDoc = f;
    if (f && !this.uploadName) this.uploadName = f.name.replace(/\.(docx?|DOCX?)$/, '');
  }
  onRef(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const f = input.files?.[0] || null;
    if (f && !/\.pdf$/i.test(f.name)) {
      this.notyf.error('Reference is optional — use a .pdf, or leave it empty.');
      input.value = '';
      this.uploadRef = null;
      return;
    }
    this.uploadRef = f;
  }

  openNewEditor(): void {
    this.router.navigate(['/layout/master/free-formatting/editor', 'new']);
  }

  private onMapperMessage = (event: MessageEvent): void => {
    if (event?.data?.type === 'ffd-location') {
      this.framePath = String(event.data.path || '');
      return;
    }
    if (event?.data?.type === 'ffd-pending-applied') {
      if (this.pendingEditWait) {
        const done = this.pendingEditWait;
        this.pendingEditWait = null;
        done(event.data.ok !== false);
      }
      return;
    }
    if (event?.data?.type !== 'ffd-template-saved') return;
    if (!this.isNewDraft || !this.draftPythonId) return;
    if (event.data.id && String(event.data.id) !== this.draftPythonId) return;
    if (this.saving) return;
    if (!String(this.form.name || '').trim()) {
      this.form.name = this.uploadDoc?.name?.replace(/\.(docx?|DOCX?)$/, '') || 'Template';
    }
    this.saveTemplate();
  };

  startNewEditor(): void {
    const savedDraft = this.readStoredDraft();
    if (savedDraft?.pythonId) {
      this.isNewDraft = true;
      this.draftPythonId = savedDraft.pythonId;
      this.draftSaved = false;
      this.editorId = 'new';
      this.editorView = 'mapper';
      this.form = { ...this.blankForm(), ...(savedDraft.form || {}), name: savedDraft.name || savedDraft.form?.name || '' };
      this.loadDraftDocument();
      return;
    }
    this.isNewDraft = true;
    this.draftPythonId = '';
    this.draftSaved = false;
    this.editorId = 'new';
    this.editorView = 'mapper';
    this.editorUrl = null;
    this.bodyReady = false;
    this.pendingDocx = null;
    this.uploadDoc = null;
    this.uploadRef = null;
    this.form = this.blankForm();
    this.mappedNames = [];
  }

  submitUpload(): void {
    if (!this.uploadDoc) {
      this.notyf.error('Choose a Word file');
      return;
    }
    const name = String(this.form.name || '').trim() || this.uploadDoc.name.replace(/\.(docx?|DOCX?)$/, '');
    this.form.name = name;
    const fd = new FormData();
    fd.append('name', name);
    fd.append('engine', this.uploadEngine);
    fd.append('category', this.form.category || 'custom');
    fd.append('doc', this.uploadDoc);
    if (this.uploadRef) fd.append('ref', this.uploadRef);
    if (this.draftPythonId) fd.append('previousPythonId', this.draftPythonId);
    const localFile = this.uploadDoc;
    this.loading = true;
    this.ffd.createDraft(fd).subscribe({
      next: (res) => {
        this.loading = false;
        if (res?.status === true && res.data?.pythonId) {
          this.draftPythonId = res.data.pythonId;
          this.storeDraft();
          this.form.pageCount = res.data.pageCount;
          this.notyf.success('Document uploaded. Click Save Template to save it.');
          this.pendingDocx = localFile.name.toLowerCase().endsWith('.docx') ? localFile : null;
          this.bodyReady = false;
          this.loadDraftDocument();
        } else this.notyf.error(res?.message || 'Upload failed');
      },
      error: (err) => {
        this.loading = false;
        this.notyf.error(err?.error?.message || 'Upload failed');
      },
    });
  }

  private loadDraftDocument(): void {
    const pythonId = this.draftPythonId;
    if (!pythonId) return;
    if (!this.pendingDocx) {
      this.ffd.downloadDraftFile(pythonId, 'docx').subscribe({
        next: (blob) => {
          if (blob && !blob.type.includes('json')) {
            this.pendingDocx = new File([blob], `${this.form.name || 'template'}.docx`, {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            });
          }
          this.hydrateBody();
        },
        error: () => this.hydrateBody(),
      });
    } else {
      this.hydrateBody();
    }
    this.ffd.openDraftEditor(pythonId).subscribe({
      next: (res) => {
        if (res?.status === true && res.data?.editorPath) {
          this.editorUrlRaw = this.ffd.editorSrc(res.data.editorPath);
          this.editorUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.editorUrlRaw);
        }
      },
      error: () => {},
    });
  }

  private storeDraft(): void {
    if (!this.draftPythonId) return;
    try {
      sessionStorage.setItem(
        'ffd_unsaved_draft',
        JSON.stringify({ pythonId: this.draftPythonId, name: this.form.name, form: this.form }),
      );
    } catch (_) {}
  }

  private readStoredDraft(): any {
    try {
      const raw = sessionStorage.getItem('ffd_unsaved_draft');
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  private clearStoredDraft(): void {
    try {
      sessionStorage.removeItem('ffd_unsaved_draft');
    } catch (_) {}
  }

  private discardUnsavedDraft(): void {
    if (this.isNewDraft && this.draftPythonId && !this.draftSaved) {
      this.ffd.discardDraft(this.draftPythonId).subscribe({ error: () => {} });
    }
    this.clearStoredDraft();
    this.draftPythonId = '';
  }

  applyTemplate(data: any): void {
    this.form = {
      ...this.blankForm(),
      ...data,
      branchIds: Array.isArray(data?.branchIds) ? data.branchIds : [],
      assignAllBranches: data?.assignAllBranches !== false,
      headerFooter: this.normalizeHf(data?.headerFooter),
    };
    this.letterheadMode = this.form.letterheadBlank ? 'blank' : 'image';
    this.mappedNames = Array.isArray(data?.mappedNames) ? data.mappedNames : [];
  }

  openEditor(id: string): void {
    this.editorId = id;
    this.editorView = 'mapper';
    this.bodyReady = false;
    this.pendingDocx = null;
    this.ffd.getTemplate(id).subscribe({
      next: (res) => {
        if (res?.status === true) {
          this.applyTemplate(res.data);
          this.hydrateBody();
        } else this.notyf.error(res?.message || 'Template not found');
      },
      error: () => this.notyf.error('Template not found'),
    });
    this.ffd.downloadTemplateFile(id, 'docx').subscribe({
      next: (blob) => {
        this.pendingDocx = new File([blob], `${this.form.name || 'template'}.docx`, {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        this.hydrateBody();
      },
      error: () => this.hydrateBody(),
    });
    const studioEmps = this.employees.slice(0, 200).map((e) => ({
      Employee_ID: e.empCode || e.id,
      Employee_Name: `${e.firstName || ''} ${e.lastName || ''}`.trim(),
    }));
    this.ffd.openEditor(id, studioEmps).subscribe({
      next: (res) => {
        if (res?.status === true && res.data?.editorPath) {
          const url = this.ffd.editorSrc(res.data.editorPath);
          this.editorUrlRaw = url;
          this.editorUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
        }
      },
      error: () => {},
    });
  }

  private hydrateBody(): void {
    if (this.hydrateTimer) clearTimeout(this.hydrateTimer);
    this.hydrateTimer = setTimeout(() => {
      const editor = this.bodyEditor;
      if (!editor || !this.editorId) {
        this.bodyReady = true;
        return;
      }
      const saved = String(this.form.bodyHtml || '').trim();
      if (saved.length > 20) {
        editor.loadSavedHtml(saved);
        this.bodyReady = true;
        return;
      }
      if (this.pendingDocx) {
        editor.importFromFile(this.pendingDocx, { notify: false }).then(() => {
          this.bodyReady = true;
        });
        this.pendingDocx = null;
      }
    }, 0);
  }

  closeEditor(): void {
    const frame = this.ffdFrame?.nativeElement;
    const settings = this.framePath.match(/\/edit\/([0-9a-f-]{36})/i);
    if (frame && settings) {
      const current = frame.getAttribute('src') || frame.src || '';
      const next = current.replace(/\/edit\/[0-9a-f-]{36}/i, `/designer/${settings[1]}`);
      if (next && next !== current) {
        this.framePath = next;
        frame.src = next;
        return;
      }
    }
    this.discardUnsavedDraft();
    this.isNewDraft = false;
    this.editorUrl = null;
    this.editorId = '';
    this.bodyReady = false;
    this.showGenerate = false;
    this.router.navigate(['/layout/master/free-formatting']);
    this.loadTemplates();
  }

  private applyPendingEditorChanges(): Promise<boolean> {
    const frame = this.ffdFrame?.nativeElement;
    if (!frame?.contentWindow || /\/edit\//i.test(this.framePath)) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingEditWait = null;
        resolve(true);
      }, 15000);
      this.pendingEditWait = (ok) => {
        clearTimeout(timer);
        resolve(ok);
      };
      frame.contentWindow?.postMessage({ type: 'ffd-apply-pending' }, '*');
    });
  }

  async saveTemplate(): Promise<void> {
    if (!this.form.name?.trim()) {
      this.notyf.error('Enter a template name');
      return;
    }
    this.saving = true;
    const pendingOk = await this.applyPendingEditorChanges();
    if (!pendingOk) {
      this.saving = false;
      this.notyf.error('The edited text could not be saved. Check the document editor.');
      return;
    }
    this.form.letterheadBlank = this.letterheadMode === 'blank';
    const bodyHtml = this.bodyEditor?.getBodyHtml() || this.form.bodyHtml || '';
    this.form.bodyHtml = bodyHtml;
    if (this.isNewDraft) {
      if (!this.draftPythonId) {
        this.saving = false;
        this.notyf.error('Upload a Word document before saving');
        return;
      }
      this.ffd
        .commitDraft({
          pythonId: this.draftPythonId,
          name: this.form.name.trim(),
          bodyHtml,
          category: this.form.category,
          activeStatus: this.form.activeStatus,
          branchIds: this.form.assignAllBranches ? [] : this.form.branchIds,
          assignAllBranches: this.form.assignAllBranches,
          letterheadBlank: this.form.letterheadBlank,
          letterheadPages: this.form.letterheadPages,
          letterheadHeaderMm: this.form.letterheadHeaderMm,
          letterheadFooterMm: this.form.letterheadFooterMm,
          pageSize: this.form.pageSize,
          topPaddingMm: this.form.topPaddingMm,
          bottomPaddingMm: this.form.bottomPaddingMm,
          includeSalaryAnnexure: this.form.includeSalaryAnnexure,
          headerFooter: this.form.headerFooter,
          defaultFontFamily: this.form.defaultFontFamily,
          defaultFontSize: this.form.defaultFontSize,
        })
        .subscribe({
          next: (res) => {
            this.saving = false;
            if (res?.status === true && res.data?.id) {
              this.draftSaved = true;
              this.isNewDraft = false;
              this.draftPythonId = '';
              this.clearStoredDraft();
              this.notyf.success('Template saved');
              this.router.navigate(['/layout/master/free-formatting/editor', res.data.id]);
            } else this.notyf.error(res?.message || 'Save failed');
          },
          error: () => {
            this.saving = false;
            this.notyf.error('Save failed');
          },
        });
      return;
    }
    this.ffd
      .updateTemplate({
        id: this.editorId,
        name: this.form.name.trim(),
        bodyHtml,
        category: this.form.category,
        activeStatus: this.form.activeStatus,
        branchIds: this.form.assignAllBranches ? [] : this.form.branchIds,
        assignAllBranches: this.form.assignAllBranches,
        letterheadBlank: this.form.letterheadBlank,
        letterheadPages: this.form.letterheadPages,
        letterheadHeaderMm: this.form.letterheadHeaderMm,
        letterheadFooterMm: this.form.letterheadFooterMm,
        pageSize: this.form.pageSize,
        topPaddingMm: this.form.topPaddingMm,
        bottomPaddingMm: this.form.bottomPaddingMm,
        includeSalaryAnnexure: this.form.includeSalaryAnnexure,
        headerFooter: this.form.headerFooter,
        defaultFontFamily: this.form.defaultFontFamily,
        defaultFontSize: this.form.defaultFontSize,
      })
      .subscribe({
        next: (res) => {
          this.saving = false;
          if (res?.status === true) {
            this.notyf.success('Template updated');
            this.applyTemplate({ ...this.form, ...res.data });
            this.reloadEditorFrame();
          } else this.notyf.error(res?.message || 'Update failed');
        },
        error: () => {
          this.saving = false;
          this.notyf.error('Update failed');
        },
      });
  }

  async saveAsNewTemplate(): Promise<void> {
    const name = String(this.form.name || '').trim();
    if (!name) {
      this.notyf.error('Enter a template name');
      return;
    }
    if (!this.editorId || this.isNewDraft) return;
    this.saving = true;
    const pendingOk = await this.applyPendingEditorChanges();
    if (!pendingOk) {
      this.saving = false;
      this.notyf.error('The edited text could not be saved. Check the document editor.');
      return;
    }
    this.form.letterheadBlank = this.letterheadMode === 'blank';
    const bodyHtml = this.bodyEditor?.getBodyHtml() || this.form.bodyHtml || '';
    this.ffd
      .saveAsNewTemplate({
        id: this.editorId,
        name,
        bodyHtml,
        category: this.form.category,
        activeStatus: this.form.activeStatus,
        branchIds: this.form.assignAllBranches ? [] : this.form.branchIds,
        assignAllBranches: this.form.assignAllBranches,
        letterheadBlank: this.form.letterheadBlank,
        letterheadPages: this.form.letterheadPages,
        letterheadHeaderMm: this.form.letterheadHeaderMm,
        letterheadFooterMm: this.form.letterheadFooterMm,
        pageSize: this.form.pageSize,
        topPaddingMm: this.form.topPaddingMm,
        bottomPaddingMm: this.form.bottomPaddingMm,
        includeSalaryAnnexure: this.form.includeSalaryAnnexure,
        headerFooter: this.form.headerFooter,
        defaultFontFamily: this.form.defaultFontFamily,
        defaultFontSize: this.form.defaultFontSize,
      })
      .subscribe({
        next: (res) => {
          this.saving = false;
          if (res?.status === true && res.data?.id) {
            this.notyf.success('New template saved');
            this.router.navigate(['/layout/master/free-formatting/editor', res.data.id]);
            this.loadTemplates();
          } else this.notyf.error(res?.message || 'New template could not be saved');
        },
        error: () => {
          this.saving = false;
          this.notyf.error('New template could not be saved');
        },
      });
  }

  listPreviewUrl: SafeResourceUrl | null = null;
  listPreviewName = '';
  private listPreviewObjectUrl: string | null = null;

  previewUploadRef(): void {
    if (!this.uploadRef) {
      this.notyf.error('Choose a reference PDF to preview it');
      return;
    }
    this.setListPreview(this.uploadRef, this.uploadRef.name);
  }

  previewListTemplate(t: any): void {
    if (!t?.id) return;
    this.ffd.downloadTemplateFile(t.id, 'pdf', true).subscribe({
      next: async (blob) => {
        if (!blob || blob.type.includes('json') || blob.size < 5) {
          this.notyf.error('Preview not available');
          return;
        }
        const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        this.setListPreview(pdf, t.name || 'Template');
      },
      error: () => this.notyf.error('Preview failed — is the formatting service running?'),
    });
  }

  closeListPreview(): void {
    if (this.listPreviewObjectUrl) {
      URL.revokeObjectURL(this.listPreviewObjectUrl);
      this.listPreviewObjectUrl = null;
    }
    this.listPreviewUrl = null;
    this.listPreviewName = '';
  }

  private setListPreview(blob: Blob, name: string): void {
    this.closeListPreview();
    const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
    this.listPreviewObjectUrl = URL.createObjectURL(pdf);
    this.listPreviewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.listPreviewObjectUrl);
    this.listPreviewName = name;
  }

  previewTemplate(): void {
    if (this.isNewDraft && !this.draftPythonId) {
      this.notyf.error('Upload a Word document first');
      return;
    }
    const source = this.isNewDraft && this.draftPythonId
      ? this.ffd.downloadDraftFile(this.draftPythonId, 'pdf', true)
      : this.editorId && this.editorId !== 'new'
        ? this.ffd.downloadTemplateFile(this.editorId, 'pdf', true)
        : null;
    if (!source) return;
    source.subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error: () => this.notyf.error('Preview failed — is the formatting service running?'),
    });
  }

  private printFrame: HTMLIFrameElement | null = null;
  private printObjectUrl: string | null = null;

  printTemplate(): void {
    if (this.isNewDraft && !this.draftPythonId) {
      this.notyf.error('Upload a Word document first');
      return;
    }
    const source = this.isNewDraft && this.draftPythonId
      ? this.ffd.downloadDraftFile(this.draftPythonId, 'pdf', true)
      : this.editorId && this.editorId !== 'new'
        ? this.ffd.downloadTemplateFile(this.editorId, 'pdf', true)
        : null;
    if (!source) return;
    source.subscribe({
      next: (blob) => this.printPdfBlob(blob),
      error: () => this.notyf.error('Print failed — is the formatting service running?'),
    });
  }

  printListTemplate(t: any): void {
    if (!t?.id) return;
    this.ffd.downloadTemplateFile(t.id, 'pdf', true).subscribe({
      next: (blob) => this.printPdfBlob(blob),
      error: () => this.notyf.error('Print failed — is the formatting service running?'),
    });
  }

  printRun(run: any): void {
    if (!run) return;
    const html = run.filledHtml || (run.status === 'html' ? run.html : '');
    if (html && !run.id) {
      this.printHtml(html);
      return;
    }
    if (!run.id) {
      if (html) this.printHtml(html);
      return;
    }
    this.ffd.download(run.id, 'pdf').subscribe({
      next: async (blob) => {
        if (!blob || blob.type.includes('json') || blob.size < 5) {
          if (run.filledHtml) {
            this.printHtml(run.filledHtml);
            return;
          }
          this.notyf.error('Print not available');
          return;
        }
        const head = await blob.slice(0, 4).text();
        if (!head.startsWith('%PDF')) {
          if (run.filledHtml) {
            this.printHtml(run.filledHtml);
            return;
          }
          this.notyf.error('Print not available');
          return;
        }
        this.printPdfBlob(blob);
      },
      error: () => {
        if (run.filledHtml) {
          this.printHtml(run.filledHtml);
          return;
        }
        this.notyf.error('Print failed');
      },
    });
  }

  printOpenPreview(which: 'list' | 'run'): void {
    const selector = which === 'list'
      ? 'iframe.ffd-run-preview-frame[title="Template preview"]'
      : 'iframe.ffd-run-preview-frame[title="Generated document preview"]';
    const frame = document.querySelector(selector) as HTMLIFrameElement | null;
    try {
      if (frame?.contentWindow) {
        frame.contentWindow.focus();
        frame.contentWindow.print();
        return;
      }
    } catch (_) {}
    this.notyf.error('Open the preview before printing');
  }

  private printHtml(html: string): void {
    const page = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:'Times New Roman',serif;margin:16mm}</style></head><body>${html}</body></html>`;
    this.openPrintFrame(URL.createObjectURL(new Blob([page], { type: 'text/html' })));
  }

  private async printPdfBlob(blob: Blob): Promise<void> {
    if (!blob || blob.type.includes('json') || blob.size < 5) {
      this.notyf.error('Print not available');
      return;
    }
    const head = await blob.slice(0, 4).text();
    if (!head.startsWith('%PDF')) {
      this.notyf.error('Print not available');
      return;
    }
    const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
    this.openPrintFrame(URL.createObjectURL(pdf));
  }

  private openPrintFrame(url: string): void {
    if (this.printFrame) {
      this.printFrame.remove();
      this.printFrame = null;
    }
    if (this.printObjectUrl) URL.revokeObjectURL(this.printObjectUrl);
    this.printObjectUrl = url;
    const frame = document.createElement('iframe');
    frame.setAttribute('title', 'Print document');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '1px';
    frame.style.height = '1px';
    frame.style.opacity = '0';
    frame.style.border = '0';
    frame.onload = () => {
      setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch (_) {
          window.open(url, '_blank');
        }
      }, 500);
    };
    frame.src = url;
    document.body.appendChild(frame);
    this.printFrame = frame;
  }

  exportTemplate(kind: 'pdf' | 'docx'): void {
    const source = this.isNewDraft && this.draftPythonId
      ? this.ffd.downloadDraftFile(this.draftPythonId, kind)
      : this.editorId && this.editorId !== 'new'
        ? this.ffd.downloadTemplateFile(this.editorId, kind)
        : null;
    if (!source) {
      this.notyf.error('Upload a Word document first');
      return;
    }
    source.subscribe({
      next: (blob) => this.saveBlob(blob, `${(this.form.name || 'template').replace(/\s+/g, '_')}.${kind}`),
      error: () => this.notyf.error(`Could not download ${kind.toUpperCase()}`),
    });
  }

  onLetterheadFile(ev: Event): void {
    const file = (ev.target as HTMLInputElement).files?.[0];
    (ev.target as HTMLInputElement).value = '';
    if (!file) return;
    this.uploadingLetterhead = true;
    this.master.uploadLetterhead(file).subscribe({
      next: (res: any) => {
        this.uploadingLetterhead = false;
        if (res?.status) {
          this.notyf.success('Letterhead uploaded');
          this.letterheadMode = 'image';
          this.form.letterheadBlank = false;
          this.loadLetterhead();
        } else this.notyf.error(res?.message || 'Upload failed');
      },
      error: () => {
        this.uploadingLetterhead = false;
        this.notyf.error('Letterhead upload failed');
      },
    });
  }

  syncLetterheadMode(): void {
    this.form.letterheadBlank = this.letterheadMode === 'blank';
  }

  get letterheadTargetReady(): boolean {
    return !!(this.draftPythonId || (this.editorId && this.editorId !== 'new') || this.form?.pythonId);
  }

  onTemplateLetterheadFile(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.changeDocumentLetterhead('replace', file);
  }

  useCompanyLetterhead(): void {
    if (!this.companyLetterheadBase64) {
      this.notyf.error('No company letterhead is uploaded yet');
      return;
    }
    const [meta, data] = this.companyLetterheadBase64.split(',');
    const mime = /data:([^;]+)/.exec(meta || '')?.[1] || 'image/png';
    const binary = atob(data || '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
    this.changeDocumentLetterhead('replace', new File([bytes], `company-letterhead.${ext}`, { type: mime }));
  }

  changeDocumentLetterhead(action: 'remove' | 'replace' | 'restore', file?: File): void {
    if (!this.letterheadTargetReady) {
      this.notyf.error('Upload a Word document first');
      return;
    }
    const form = new FormData();
    form.append('action', action);
    form.append('removeFooter', this.removeFooterLetterhead ? '1' : '0');
    form.append('letterheadPages', ['1', '2', 'all'].includes(String(this.form.letterheadPages)) ? String(this.form.letterheadPages) : 'all');
    if (this.isNewDraft && this.draftPythonId) form.append('pythonId', this.draftPythonId);
    else if (this.editorId && this.editorId !== 'new') form.append('id', this.editorId);
    if (this.form?.pythonId) form.append('pythonId', this.form.pythonId);
    if (file) form.append('image', file, file.name);
    this.letterheadBusy = true;
    this.ffd.updateLetterhead(form).subscribe({
      next: (res) => {
        this.letterheadBusy = false;
        if (res?.status) {
          this.notyf.success(res.message || 'Letterhead updated');
          if (action === 'remove') {
            this.letterheadMode = 'blank';
            this.form.letterheadBlank = true;
          } else if (action === 'replace') {
            this.letterheadMode = 'image';
            this.form.letterheadBlank = false;
          }
          this.reloadEditorFrame();
        } else {
          this.notyf.error(res?.message || 'Letterhead could not be updated');
        }
      },
      error: (err) => {
        this.letterheadBusy = false;
        this.notyf.error(err?.error?.message || 'Letterhead could not be updated');
      },
    });
  }

  private reloadEditorFrame(): void {
    if (!this.editorUrlRaw) return;
    const base = this.editorUrlRaw.replace(/([?&])lh=\d+/, '').replace(/[?&]$/, '');
    const url = `${base}${base.includes('?') ? '&' : '?'}lh=${Date.now()}`;
    this.editorUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
  }

  toggleAssignAllBranches(all: boolean): void {
    this.form.assignAllBranches = all;
    if (all) this.form.branchIds = [];
  }

  toggleBranch(id: string, checked: boolean): void {
    this.form.assignAllBranches = false;
    const set = new Set<string>(this.form.branchIds || []);
    if (checked) set.add(id);
    else set.delete(id);
    this.form.branchIds = Array.from(set);
  }

  isBranchSelected(id: string): boolean {
    if (this.form.assignAllBranches) return false;
    return (this.form.branchIds || []).includes(id);
  }

  setHfAlign(part: 'header' | 'footer', align: string): void {
    this.form.headerFooter[part].align = align;
  }

  insertHfVariable(part: 'header' | 'footer', key: string, sel: HTMLSelectElement): void {
    if (!key) return;
    const token = `{{${key}}}`;
    this.form.headerFooter[part].text = (this.form.headerFooter[part].text || '') + (this.form.headerFooter[part].text ? ' ' : '') + token;
    sel.value = '';
  }

  nudgeLhBand(which: 'header' | 'footer', delta: number): void {
    const key = which === 'header' ? 'letterheadHeaderMm' : 'letterheadFooterMm';
    const next = Math.min(90, Math.max(10, Number(this.form[key] || 28) + delta));
    this.form[key] = next;
  }

  nudgeHfOffset(part: 'header' | 'footer', delta: number): void {
    const cur = Number(this.form.headerFooter[part].offsetMm || 8);
    this.form.headerFooter[part].offsetMm = Math.min(40, Math.max(0, cur + delta));
  }

  askDelete(row: any): void {
    Swal.fire({
      title: 'Delete template?',
      text: row.name,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Delete',
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.ffd.deleteTemplate(row.id).subscribe({
        next: (res) => {
          if (res?.status === true) {
            this.notyf.success('Deleted');
            this.loadTemplates();
          } else this.notyf.error(res?.message || 'Delete failed');
        },
        error: () => this.notyf.error('Delete failed'),
      });
    });
  }

  get generateDocumentName(): string {
    const row = this.templates.find((t: any) => String(t.id) === String(this.genTemplateId));
    if (row?.name) return row.name;
    if (this.editorId && String(this.editorId) === String(this.genTemplateId) && this.form?.name) return this.form.name;
    const fromRun = this.runs.find((r: any) => r.templateName);
    return fromRun?.templateName || '';
  }

  startGenerate(row?: any): void {
    this.previewSub?.unsubscribe();
    this.genTemplateId = row?.id || this.editorId;
    this.genEmployeeId = null;
    this.genPreview = null;
    this.genMapped = [];
    this.genFields = [];
    this.previewing = false;
    this.empSearch = '';
    this.showEmpList = false;
    this.visibleEmps = [];
    this.lastGenerated = null;
    this.closeRunPreview();
    this.showGenerate = true;
    if (!this.employees.length && !this.employeesLoading) this.loadEmployees();
    this.loadRuns(this.genTemplateId);
    this.loadMappedFields(this.genTemplateId);
    setTimeout(() => {
      const panel = document.getElementById('ffdEditorGenerate');
      panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const input = panel?.querySelector('input') as HTMLInputElement | null;
      input?.focus({ preventScroll: true });
    }, 0);
  }

  trackEmp = (_: number, e: any) => e?.id || e?.label;

  employeeCount(status: 'active' | 'inactive'): number {
    return this.employees.filter((e) => (e.status || 'active') === status).length;
  }

  setEmployeeTab(tab: 'active' | 'inactive'): void {
    if (this.employeeTab === tab) return;
    this.employeeTab = tab;
    this.empSearch = '';
    this.genEmployeeId = null;
    this.genPreview = null;
    this.visibleEmps = [];
    this.showEmpList = false;
  }

  onEmpType(term: string): void {
    this.empSearch = term;
    this.genEmployeeId = null;
    this.genPreview = null;
    if (this.empFilterTimer) clearTimeout(this.empFilterTimer);
    const q = String(term || '').trim().toLowerCase();
    if (q.length < 2) {
      this.showEmpList = false;
      this.visibleEmps = [];
      return;
    }
    this.empFilterTimer = setTimeout(() => {
      this.visibleEmps = this.employees
        .filter((e) => (e.status || 'active') === this.employeeTab && this.searchEmployee(q, e))
        .slice(0, 8);
      this.showEmpList = true;
    }, 120);
  }

  pickEmployee(emp: any, ev?: Event): void {
    ev?.preventDefault();
    ev?.stopPropagation();
    if (this.empFilterTimer) clearTimeout(this.empFilterTimer);
    this.showEmpList = false;
    this.visibleEmps = [];
    this.genEmployeeId = emp?.id ? String(emp.id) : null;
    this.empSearch = emp?.label || '';
    this.genFields.forEach((f) => {
      f.value = '';
    });
    this.genPreview = this.previewFromEmp(emp);
    this.applyEmpToFields(this.genPreview);
    this.loadEmployeeValues(this.genEmployeeId);
  }

  private loadEmployeeValues(employeeId: string | null): void {
    this.previewSub?.unsubscribe();
    if (!employeeId) return;
    this.previewSub = this.ffd.previewValues(this.genTemplateId, employeeId).subscribe({
      next: (res) => {
        if (String(this.genEmployeeId) !== String(employeeId)) return;
        if (res?.status !== true || !res.data?.employee) return;
        const extra: Record<string, string> = {};
        Object.keys(res.data.employee).forEach((k) => {
          const v = res.data.employee[k];
          if (v != null && String(v).trim() && !/^_+$/.test(String(v).trim()) && !/<[a-z][\s\S]*>/i.test(String(v))) extra[k] = String(v).trim();
        });
        this.genPreview = { ...(this.genPreview || {}), ...extra };
        this.applyEmpToFields(this.genPreview);
      },
      error: () => {},
    });
  }

  previewFromEmp(emp: any): Record<string, string> {
    if (!emp) return {};
    const fmt = (v: any) => {
      if (v == null || v === '') return '';
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) return String(v);
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
    };
    const name = `${emp.firstName || ''} ${emp.lastName || ''}`.trim();
    const desig = typeof emp.designation === 'object' ? emp.designation?.name : emp.designation;
    const dept = typeof emp.department === 'object' ? emp.department?.name : emp.department;
    return {
      Employee_Name: name,
      Employee_ID: emp.empCode || '',
      Father_Name: emp.fatherName || '',
      Address: emp.permanentAddress || emp.address || emp.currentAddress || '',
      Email: emp.email || '',
      Mobile: emp.mobile || '',
      Date_of_Birth: fmt(emp.dateOfBirth),
      Designation: desig || '',
      Department: dept || '',
      Joining_Date: fmt(emp.joiningDate),
      Work_Location: emp.city || emp.state || '',
      Reporting_Manager: '',
      Reference_Number: emp.empCode || '',
      Letter_Date: fmt(new Date()),
      Monthly_Salary: '',
      Annual_CTC: '',
      Basic_Salary: '',
      HRA: '',
      Allowance: '',
      Net_Salary: '',
      Company_Name: '',
      Company_Address: '',
      Authorized_Signatory: '',
    };
  }

  onGenEmployee(): void {
    const employeeId = this.empId(this.genEmployeeId);
    this.previewSub?.unsubscribe();
    this.previewing = false;
    if (!this.genTemplateId || !employeeId) {
      this.genPreview = null;
      this.genMapped = [];
      return;
    }
    const emp =
      (typeof this.genEmployeeId === 'object' && this.genEmployeeId) ||
      this.employees.find(
        (e) => String(e.id) === employeeId || String(e.empCode || '') === employeeId,
      );
    this.genPreview = this.previewFromEmp(emp);
    this.applyEmpToFields(this.genPreview);
  }

  ngOnDestroy(): void {
    window.removeEventListener('message', this.onMapperMessage);
    if (this.isNewDraft && this.draftPythonId && !this.draftSaved) this.storeDraft();
    if (this.empFilterTimer) clearTimeout(this.empFilterTimer);
    this.previewSub?.unsubscribe();
    this.closeRunPreview();
    this.closeListPreview();
  }

  runGenerate(): void {
    if (!this.genTemplateId || !this.genEmployeeId) {
      this.notyf.error('Select employee');
      return;
    }
    const values: Record<string, string> = { ...(this.genPreview || {}) };
    this.genFields.forEach((f) => {
      values[f.key] = String(f.value || '').trim();
    });
    this.generating = true;
    this.ffd
      .generate(this.genTemplateId, this.genEmployeeId, values, {
        letterheadBlank: this.letterheadMode === 'blank',
        letterheadPages: this.form.letterheadPages,
        headerFooter: this.form.headerFooter,
        bodyHtml: this.bodyEditor?.getBodyHtml() || this.form.bodyHtml || '',
      })
      .subscribe({
      next: (res) => {
        this.generating = false;
        if (res?.status === true) {
          this.notyf.success('Document generated');
          this.lastGenerated = res.data || null;
          this.loadRuns(this.genTemplateId);
          if (res.data?.html) {
            this.showHtmlPreview(res.data.html, res.data.employeeName || this.empSearch);
          } else if (res.data?.id) {
            this.previewRun(res.data);
          }
        } else {
          this.hydrateMappedFromError(res?.data);
          this.notyf.error(res?.message || 'Generate failed');
        }
      },
      error: () => {
        this.generating = false;
        this.notyf.error('Generate failed');
      },
    });
  }

  loadRuns(templateId?: string): void {
    this.ffd.listRuns(templateId).subscribe({
      next: (res) => {
        if (res?.status === true) this.runs = res.data || [];
      },
      error: () => {},
    });
  }

  previewGenerated(): void {
    if (!this.genTemplateId || !this.genEmployeeId) {
      this.notyf.error('Select employee');
      return;
    }
    const values: Record<string, string> = { ...(this.genPreview || {}) };
    this.genFields.forEach((f) => {
      values[f.key] = String(f.value || '').trim();
    });
    this.previewLoading = true;
    this.ffd
      .previewDocument(this.genTemplateId, this.genEmployeeId, values, {
        letterheadBlank: this.letterheadMode === 'blank',
        letterheadPages: this.form.letterheadPages,
        headerFooter: this.form.headerFooter,
        bodyHtml: this.bodyEditor?.getBodyHtml() || this.form.bodyHtml || '',
      })
      .subscribe({
        next: async (blob) => {
          this.previewLoading = false;
          if (!blob) {
            this.notyf.error('Preview not available');
            return;
          }
          const head = await blob.slice(0, 5).text();
          if (head.startsWith('%PDF')) {
            this.closeRunPreview();
            const pdf = new Blob([blob], { type: 'application/pdf' });
            this.runPreviewObjectUrl = URL.createObjectURL(pdf);
            this.runPreviewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.runPreviewObjectUrl);
            this.runPreviewName = this.empSearch || '';
            return;
          }
          try {
            const data = JSON.parse(await blob.text());
            if (data?.status === true && data?.data?.html) {
              this.showHtmlPreview(data.data.html, data.data.employeeName || this.empSearch);
              return;
            }
            this.notyf.error(data?.message || 'Preview not available');
          } catch (_) {
            this.notyf.error('Preview not available');
          }
        },
        error: () => {
          this.previewLoading = false;
          this.notyf.error('Preview failed');
        },
      });
  }

  previewRun(run: any): void {
    if (!run) return;
    if (run.filledHtml || (run.status === 'html' && run.filledHtml)) {
      this.showHtmlPreview(run.filledHtml, run.employeeName);
      return;
    }
    if (!run.id) return;
    this.previewLoading = true;
    this.ffd.download(run.id, 'pdf').subscribe({
      next: async (blob) => {
        this.previewLoading = false;
        if (!blob || blob.type.includes('json')) {
          let message = 'Preview not available';
          try {
            const data = JSON.parse(await blob.text());
            message = data?.message || message;
          } catch (_) {}
          if (run.filledHtml) {
            this.showHtmlPreview(run.filledHtml, run.employeeName);
            return;
          }
          this.notyf.error(message);
          return;
        }
        this.closeRunPreview();
        const pdf = blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
        this.runPreviewObjectUrl = URL.createObjectURL(pdf);
        this.runPreviewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.runPreviewObjectUrl);
        this.runPreviewName = run.employeeName || '';
      },
      error: () => {
        this.previewLoading = false;
        if (run.filledHtml) {
          this.showHtmlPreview(run.filledHtml, run.employeeName);
          return;
        }
        this.notyf.error('Preview failed');
      },
    });
  }

  closeRunPreview(): void {
    if (this.runPreviewObjectUrl) {
      URL.revokeObjectURL(this.runPreviewObjectUrl);
      this.runPreviewObjectUrl = null;
    }
    this.runPreviewUrl = null;
    this.runPreviewName = '';
  }

  private showHtmlPreview(html: string, name?: string): void {
    this.closeRunPreview();
    const page = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:'Times New Roman',serif;margin:16mm}</style></head><body>${html}</body></html>`;
    this.runPreviewObjectUrl = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
    this.runPreviewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.runPreviewObjectUrl);
    this.runPreviewName = name || '';
  }

  download(run: any, kind: 'pdf' | 'docx'): void {
    this.ffd.download(run.id, kind).subscribe({
      next: async (blob) => {
        if (!blob || blob.type.includes('json')) {
          let message = 'Download failed';
          try {
            const data = JSON.parse(await blob.text());
            message = data?.message || message;
          } catch (_) {}
          this.notyf.error(message);
          return;
        }
        const head = await blob.slice(0, 4).text();
        const valid = kind === 'pdf' ? head.startsWith('%PDF') : head.startsWith('PK');
        if (!valid) {
          this.notyf.error(`Downloaded ${kind.toUpperCase()} is not a valid document`);
          return;
        }
        const docName = String(run.templateName || this.generateDocumentName || '').replace(/\s+/g, '_');
        const empName = String(run.employeeName || 'document').replace(/\s+/g, '_');
        this.saveBlob(blob, `${[docName, empName].filter(Boolean).join('_')}.${kind}`);
      },
      error: () => this.notyf.error('Download failed'),
    });
  }

  deleteRun(run: any): void {
    if (!run?.id) return;
    Swal.fire({
      title: 'Delete generated document?',
      text: run.employeeName || 'This generated document will be removed from history.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Delete',
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.ffd.deleteRun(run.id).subscribe({
        next: (res) => {
          if (res?.status === true) {
            this.runs = this.runs.filter((item) => item.id !== run.id);
            if (this.lastGenerated?.id === run.id) this.lastGenerated = null;
            if (this.runPreviewName && this.runPreviewName === run.employeeName) this.closeRunPreview();
            this.notyf.success('Document deleted');
          } else this.notyf.error(res?.message || 'Delete failed');
        },
        error: () => this.notyf.error('Delete failed'),
      });
    });
  }

  trackField = (_: number, f: { key: string }) => f.key;

  mappedEntries(): { key: string; value: string }[] {
    return this.genFields.map((f) => ({ key: f.key, value: f.value || '' }));
  }

  private hydrateMappedFromError(data: any): void {
    const names: string[] = Array.isArray(data?.mappedNames) ? data.mappedNames : [];
    if (!names.length) return;
    const originals: Record<string, string> = {};
    (Array.isArray(data?.mappedFields) ? data.mappedFields : []).forEach((f: any) => {
      if (f?.name) originals[String(f.name)] = String(f.original || '');
    });
    this.genMapped = names;
    this.ensureGenFields(names, originals);
    if (this.genPreview) this.applyEmpToFields(this.genPreview);
  }

  private loadMappedFields(id: string): void {
    if (!id) return;
    this.ffd.getTemplate(id).subscribe({
      next: (res) => {
        const names: string[] = Array.isArray(res?.data?.mappedNames) ? res.data.mappedNames : [];
        const originals: Record<string, string> = {};
        (Array.isArray(res?.data?.mappedFields) ? res.data.mappedFields : []).forEach((f: any) => {
          if (f?.name) originals[String(f.name)] = String(f.original || '');
        });
        this.genMapped = names;
        const keys = names.length ? names : this.studioVariables.map((v) => v.key);
        this.ensureGenFields(keys, originals);
        if (this.genPreview) this.applyEmpToFields(this.genPreview);
      },
      error: () => {
        this.genMapped = [];
        this.ensureGenFields(this.studioVariables.map((v) => v.key));
        if (this.genPreview) this.applyEmpToFields(this.genPreview);
      },
    });
  }

  private fieldLabel(key: string): string {
    const v = this.studioVariables.find((x) => x.key === key);
    return v ? v.label : key.replace(/_/g, ' ');
  }

  private ensureGenFields(keys: string[], originals: Record<string, string> = {}): void {
    const prev = new Map(this.genFields.map((f) => [f.key, f.value]));
    this.genFields = keys.map((key) => ({
      key,
      label: this.fieldLabel(key),
      original: originals[key] || '',
      value: prev.get(key) || '',
    }));
  }

  private applyEmpToFields(empVals: Record<string, string>): void {
    if (!this.genFields.length) {
      this.ensureGenFields(this.studioVariables.map((v) => v.key));
    }
    for (const f of this.genFields) {
      if (!String(f.value || '').trim()) f.value = this.valueForField(f.key, empVals);
    }
  }

  private valueForField(key: string, bag: Record<string, string>): string {
    if (bag[key] && !/^_+$/.test(String(bag[key]).trim())) return bag[key];
    const lower = String(key).toLowerCase();
    const normalized = lower.replace(/[^a-z0-9]/g, '');
    const same = Object.keys(bag).find((k) =>
      (k.toLowerCase() === lower || k.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized)
      && String(bag[k] || '').trim()
      && !/^_+$/.test(String(bag[k]).trim()),
    );
    if (same) return bag[same];
    if (!normalized.startsWith('sal')) {
      const salaryKey = Object.keys(bag).find((k) =>
        k.toLowerCase().replace(/[^a-z0-9]/g, '') === 'sal' + normalized
        && String(bag[k] || '').trim()
        && !/^_+$/.test(String(bag[k]).trim()),
      );
      if (salaryKey) return bag[salaryKey];
    }
    const aliases: Record<string, string[]> = {
      emp_code: ['Employee_ID', 'employee_id', 'empCode'],
      empcode: ['Employee_ID', 'employee_id', 'empCode'],
      employee_code: ['Employee_Code', 'Employee_ID', 'employee_id', 'empCode'],
      employeecode: ['Employee_Code', 'Employee_ID', 'employee_id', 'empCode'],
      employee_id: ['Employee_ID', 'empCode'],
      employee_name: ['Employee_Name'],
      serial_number: ['Reference_Number'],
      reference_number: ['Employee_ID', 'employee_id'],
      father_name: ['Father_Name', 'fatherName'],
      permanent_address: ['Address', 'permanentAddress'],
      phone: ['Mobile', 'mobile'],
      mobile: ['phone', 'Mobile'],
      alternate_phone: ['alternateMobile'],
      alternatemobile: ['alternate_phone'],
      aadhaar_no: ['adhaarNo'],
      adhaarno: ['aadhaar_no'],
      marital_status: ['martialStatus'],
      martialstatus: ['marital_status'],
      s_o_or_d_o: ['relation'],
      allowance: ['special_allowance', 'sal_misc_allowance'],
      special_allowance: ['Allowance'],
      annual_ctc: ['Annual_CTC'],
      monthly_salary: ['Monthly_Salary', 'monthly_ctc'],
    };
    for (const a of aliases[key] || aliases[lower] || []) {
      if (bag[a]) return bag[a];
    }
    if (key.toLowerCase() === 'year') return String(new Date().getFullYear());
    return '';
  }

  private openHtmlPreview(html: string): void {
    const w = window.open('', '_blank');
    if (!w) {
      this.notyf.error('Allow pop-ups to preview the generated letter');
      return;
    }
    w.document.write(
      `<!doctype html><html><head><title>${this.form.name || 'Letter'}</title>
      <style>body{font-family:'Times New Roman',serif;margin:16mm}</style></head>
      <body>${html}</body></html>`,
    );
    w.document.close();
  }

  categoryLabel(value: string): string {
    return this.categories.find((c) => c.value === value)?.label || value || 'Custom';
  }

  private saveBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}
