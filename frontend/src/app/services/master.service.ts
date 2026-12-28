import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
@Injectable({
  providedIn: 'root'
})
export class MasterService {

  private baseUrl = environment.apiUrl || 'http://192.168.23.11:3001/api/';

  constructor(private http: HttpClient) { }

  // getDepartments(): Observable<any> {
  //   return this.http.get(`${this.baseUrl}/departments`);
  // }
  getBaseUrl(): string {
    const PORT = localStorage.getItem('PORT')?.replace(/["\\,]/g, '') || '3002';
    return window.location.hostname == 'localhost'
      ? localStorage.getItem('base_url')?.replace(/["\\,]/g, '') || ''
      : localStorage.getItem('base_url')?.replace(/["\\,]/g, '') || '';
  }
  getHeaderNotifications(body: any = {}): Observable<any> {
    return this.http.post(`${this.baseUrl}header-notifications`, body || {});
  }
  markHeaderNotificationsRead(body: any): Observable<any> {
    return this.http.post(`${this.baseUrl}mark-header-notifications-read`, body || {});
  }
  getImageUrl(filename: string): string {
    const base = this.getBaseUrl()
    return `${base}upload/${filename}`;
  }

  getDesignations(): Observable<any> {
    return this.http.post(`${this.baseUrl}getDesignations`, {});
  }
  AppEmpList(): Observable<any> {
    return this.http.post(`${this.baseUrl}app-emp-list`, {});
  }
  getEmploymentTypes(obj:any): Observable<any> {
    return this.http.post(`${this.baseUrl}getEmpTypeDD`, obj);
  }
  addDepartment(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createDepartment`, dept);
  }

  updateDepartment(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateDepartment`, dept);
  }
  getDepartments(): Observable<any> {
    return this.http.post(`${this.baseUrl}getDepartments`, {});
  }


  Departmentsdd(obj:any): Observable<any> {
    return this.http.post(`${this.baseUrl}department-dd`, obj);
  }
  designationDD(obj: any): Observable<any> {
    return this.http.post(`${this.baseUrl}designation-dd`, obj);
  }

  deleteDepartment(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteDepartment`, data);
  }
  deletedesignation(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteDesignation`, data);
  }
  adddesignation(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createDesignation`, dept);
  }
  updatedesignation(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateDesignation`, dept);
  }



  getEmployee(): Observable<any> {
    return this.http.post(`${this.baseUrl}getEmpTypes`, {});
  }

  addEmployee(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createEmpType`, dept);
  }

  updateEmployee(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}editEmpType`, dept);
  }

  deleteEmployee(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteEmpType`, data);
  }
  getshifts(): Observable<any> {
    return this.http.post(`${this.baseUrl}getShift`, {});
  }

  createShift(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createShift`, dept);
  }

  updateShift(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateShift`, dept);
  }

  deleteShift(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteShift`, data);
  }



  getDocument(obj: any): Observable<any> {
    return this.http.post(`${this.baseUrl}getDocument`, obj);
  }
  getDocumentType(): Observable<any> {
    return this.http.post(`${this.baseUrl}getDocumentType`, {});
  }

  addDocumenttype(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createDocumentType`, dept);
  }

  addDocument(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createDocument`, dept);
  }

  updateDocument(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}editDocument`, dept);
  }
  updateDocumentType(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateDocumentType`, dept);
  }

  deleteDocument(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteDocument`, data);
  }
  deleteDocumentType(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteDocumentType`, data);
  }

  getDocumentDD(): Observable<any> {
    return this.http.post(`${this.baseUrl}getDocumentDD`, {});
  }

  /** Employee insurance documents (E-Insurance Card / Policy) */
  getInsuranceDocs(obj: any): Observable<any> {
    return this.http.post(`${this.baseUrl}getInsuranceDocs`, obj);
  }
  upsertInsuranceDoc(formData: FormData): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}upsertInsuranceDoc`, formData);
  }
  deleteInsuranceDoc(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteInsuranceDoc`, data);
  }

  addSalaryMaster(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}attendance-setting`, dept);
  }

  updateSalaryMaster(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-attendance-setting`, dept);
  }

  deleteSalaryMaster(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteSalaryMaster`, data);
  }
  getAttendanceSetting(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-attendance-setting`, {});
  }



  createLeave(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}create-leave`, dept);
  }
  getLeaveList(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-leaves`, {});
  }

  getLeaveCreditSetting(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-leave-credit-setting`, {});
  }

  saveLeaveCreditSetting(setting: any): Observable<any> {
    return this.http.post(`${this.baseUrl}save-leave-credit-setting`, setting);
  }

  updateLeave(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-leaves`, dept);
  }

  deleteLeave(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}delete-leaves`, data);
  }

  getemployeeList(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-emp-list`, {});
  }
  /** Same endpoint but includes inactive employees — used only by Generated Salary page. */
  getEmployeeListAll(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-emp-list`, { includeInactive: true });
  }
  getAttendanceYear(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-attendance-year`, {});
  }
  getLeaveTypeList(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-leave-type-dd`, {});
  }
  ApplyLeave(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}apply-leave`, dept);
  }
  UpdateAppliedLeave(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-applied-leave`, dept);
  }
  UpdateApplyLeaveStatus(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-apply-leave-status`, dept);
  }
  getapplyLeaveList(obj:any): Observable<any> {
    return this.http.post(`${this.baseUrl}get-applied-leaves`, obj);
  }


  getHolidayType(): Observable<any> {
    return this.http.post(`${this.baseUrl}getHolidayTypes`, {});
  }

  addHolidayType(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createHolidayType`, dept);
  }

  updateHolidayType(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}editHolidayType`, dept);
  }

  deleteHolidayType(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteHolidayType`, data);
  }
  getHolidayTypeDD(): Observable<any> {
    return this.http.post(`${this.baseUrl}getHolidayTypeDD`, {});
  }

  addPrefix(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}add-prefix`, dept);
  }

  updatePrefix(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-prefix`, dept);
  }

  deletePrefix(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}delete-prefix`, data);
  }
  getPrefix(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-prefix`, {});
  }

  addComponent(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}create-component`, dept);
  }

  updateComponent(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateComponent`, dept);
  }
  getComponent(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-component`, {});
  }
  fetchComponentsMaster(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-component`, {});
  }
  deleteSalaryComponent(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}delete-component`, data);
  }
  updateSalaryComponent(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-component`, dept);
  }
  addCurrency(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}add-Currency`, dept);
  }

  updateCurrency(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}update-Currency`, dept);
  }

  deleteCurrency(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}delete-Currency`, data);
  }
  getCurrency(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-Currency`, {});
  }

  getSalaryOrder(): Observable<any> {
    return this.http.post(`${this.baseUrl}getSalaryOrder`, {});
  }

  addSalaryOrder(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createSalaryOrder`, dept);
  }

  updateSalaryOrder(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}editSalaryOrder`, dept);
  }

  deleteSalaryOrder(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteSalaryOrder`, data);
  }

  getRegularizeList(obj: any): Observable<any> {
    return this.http.post(`${this.baseUrl}pending-regularize-list`, obj);
  }
  UpdateApplyRegularizeStatus(obj: any): Observable<any> {
    return this.http.post(`${this.baseUrl}update-status`, obj);
  }


  addBranch(dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createBranch`, dept);
  }

  addBranchWithImage(formData: FormData): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}createBranch`, formData);
  }

  updateBranchWithImage(formData: FormData): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateBranch`, formData);
  }

  updateBranch(id: any, dept: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}updateBranch`, dept);
  }
  getBranchs(): Observable<any> {
    return this.http.post(`${this.baseUrl}getBranch`, {});
  }


  BranchDD(): Observable<any> {
    return this.http.post(`${this.baseUrl}branch-dd`, {});
  }

  deleteBranch(data: any): Observable<any> {
    return this.http.post(`${this.baseUrl}deleteBranch`, data);
  }

  copyBranchMasterData(data: { sourceBranchId: string; targetBranchId: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}copy-branch-master-data`, data);
  }

  getContractualEmployees(): Observable<any> {
    return this.http.get(`${this.baseUrl}contractual-employees`);
  }

  getContractualAttendanceList(body: any): Observable<any> {
    return this.http.post(`${this.baseUrl}contractual-attendance-list`, body);
  }

  approveContractualDay(body: { approvalId: string; status: string; remark?: string }): Observable<any> {
    return this.http.post(`${this.baseUrl}contractual-approve`, body);
  }

  getBrandColors(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-brand-colors`, {});
  }

  saveBrandColors(colors: any): Observable<any> {
    return this.http.post(`${this.baseUrl}save-brand-colors`, colors);
  }

  getAppConfig(body: { branchId?: string | null } = {}): Observable<any> {
    return this.http.post(`${this.baseUrl}get-app-config`, body || {});
  }

  /** body: { branchId?, isEnabled?, values: { imageQuality: '80', ... } } */
  saveAppConfig(body: {
    branchId?: string | null;
    isEnabled?: boolean;
    values?: Record<string, string | number>;
    imageQuality?: number;
  }): Observable<any> {
    return this.http.post(`${this.baseUrl}save-app-config`, body);
  }

  getCompanyProfile(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-company-profile`, {});
  }

  /** HR Document Templates (Phase 1) */
  getHrTemplateVariables(): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-variables`, {});
  }
  listHrTemplates(body: any = {}): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-list`, body);
  }
  getHrTemplate(id: string): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-get`, { id });
  }
  createHrTemplate(body: any): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-create`, body);
  }
  updateHrTemplate(body: any): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-update`, body);
  }
  deleteHrTemplate(id: string): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-delete`, { id });
  }
  previewHrTemplate(body: any): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-preview`, body);
  }
  saveHrGenerated(body: any): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-save-generated`, body);
  }
  listHrGenerated(body: any = {}): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-generated-list`, body);
  }
  getHrGenerated(id: string): Observable<any> {
    return this.http.post(`${this.baseUrl}hr-template-generated-get`, { id });
  }
  deleteHrGenerated(ids: string | string[]): Observable<any> {
    const list = Array.isArray(ids) ? ids : [ids];
    return this.http.post(`${this.baseUrl}hr-template-generated-delete`, { ids: list });
  }

  getCompanyLogo(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-company-logo`, {});
  }

  /**
   * Header profile edit: companyName, name, optional password + logo file.
   * FormData keys: companyName, name, currentPassword?, newPassword?, logo?
   */
  updateCompanyProfile(formData: FormData): Observable<any> {
    return this.http.post(`${this.baseUrl}update-company-profile`, formData);
  }

  /** variant 'dark' = logo for dark backgrounds */
  uploadCompanyLogo(file: File, variant: 'light' | 'dark' = 'light'): Observable<any> {
    const formData = new FormData();
    formData.append(variant === 'dark' ? 'logoDark' : 'logo', file);
    return this.http.post(`${this.baseUrl}upload-company-logo`, formData);
  }

  removeCompanyLogo(variant: 'light' | 'dark' = 'light'): Observable<any> {
    return this.http.post(`${this.baseUrl}remove-company-logo`, { variant });
  }

  getLetterhead(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-letterhead`, {});
  }

  uploadLetterhead(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('letterhead', file);
    return this.http.post(`${this.baseUrl}upload-letterhead`, formData);
  }

  getHandbook(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-handbook`, {});
  }

  uploadHandbook(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('handbook', file);
    return this.http.post(`${this.baseUrl}upload-handbook`, formData);
  }

  getInsurancePolicy(): Observable<any> {
    return this.http.post(`${this.baseUrl}get-insurance-policy`, {});
  }

  uploadInsurancePolicy(file: File): Observable<any> {
    const formData = new FormData();
    formData.append('insurancePolicy', file);
    return this.http.post(`${this.baseUrl}upload-insurance-policy`, formData);
  }
}
