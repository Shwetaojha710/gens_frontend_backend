import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { Notyf } from 'notyf';
import Swal from 'sweetalert2';
import { environment } from '../../../environments/environment';

interface ApprovalItem {
  source: string;
  sourceId: string;
  sourceLabel: string;
  employeeId: string;
  employeeName: string;
  empCode: string;
  designation: string;
  department: string;
  documentName: string;
  generatedAt: string;
  status: 'generated' | 'approved' | 'rejected';
  approved: boolean;
  rejected?: boolean;
  approvedAt: string | null;
  approvedByName: string | null;
  changedAfterApproval: boolean;
  groupKey: string;
  busy?: boolean;
}

interface ApprovalUser {
  id: string;
  employeeName: string;
  empCode: string;
  designation: string;
  department: string;
  status: 'active' | 'inactive' | 'unavailable';
  documents: ApprovalItem[];
  documentCount: number;
  ffdCount: number;
  waiting: number;
  approved: number;
  rejected: number;
}

interface ApprovalGroup {
  key: string;
  documentName: string;
  source: string;
  sourceLabel: string;
  total: number;
  generated: number;
  approved: number;
}

@Component({
  selector: 'app-letter-approval',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './letter-approval.component.html',
  styleUrl: './letter-approval.component.css',
})
export class LetterApprovalComponent implements OnInit, OnDestroy {
  private readonly base = environment.apiUrl;
  private notyf = new Notyf();

  loading = false;
  groups: ApprovalGroup[] = [];
  items: ApprovalItem[] = [];
  sourceFilter = 'ffd';
  statusFilter: 'all' | 'generated' | 'approved' | 'rejected' = 'all';
  userFilter: 'all' | 'active' | 'inactive' = 'all';
  onlyWithDocuments = false;
  search = '';
  page = 1;
  pageSize = 10;
  users: ApprovalUser[] = [];
  userTotals = { users: 0, active: 0, inactive: 0, withDocuments: 0 };
  private expanded = new Set<string>();
  private expansionInitialized = false;

  totals = { documents: 0, generated: 0, approved: 0, employees: 0 };

  previewOpen = false;
  previewLoading = false;
  previewItem: ApprovalItem | null = null;
  previewUrl: SafeResourceUrl | null = null;
  previewKind: 'pdf' | 'html' = 'html';
  variables: { key: string; label: string; original: string; value: string; changed: boolean }[] = [];
  variablesLoading = false;
  variablesSaving = false;
  variablesDirty = false;
  variablesError = '';
  variableSearch = '';
  private previewObjectUrl: string | null = null;
  private previewBlob: Blob | null = null;

  constructor(private http: HttpClient, private sanitizer: DomSanitizer) {}

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    this.releasePreview();
  }

  load(): void {
    this.loading = true;
    this.http.post<any>(`${this.base}letter-approval/list`, {}).subscribe({
      next: (res) => {
        this.loading = false;
        if (!res?.status) {
          this.notyf.error(res?.message || 'Could not load generated documents');
          return;
        }
        this.groups = res.data?.groups || [];
        this.items = res.data?.items || [];
        this.totals = res.data?.totals || this.totals;
        this.users = res.data?.users || [];
        this.userTotals = res.data?.userTotals || this.userTotals;
        if (!this.expansionInitialized) {
          this.users
            .filter((user) => user.documents.some((doc) => doc.source === 'ffd'))
            .forEach((user) => this.expanded.add(user.id));
          this.expansionInitialized = true;
        }
      },
      error: () => {
        this.loading = false;
        this.notyf.error('Could not load generated documents');
      },
    });
  }

  documentsFor(user: ApprovalUser): ApprovalItem[] {
    return (user.documents || []).filter((item) => {
      if (this.sourceFilter !== 'all' && item.source !== this.sourceFilter) return false;
      if (this.statusFilter !== 'all' && item.status !== this.statusFilter) return false;
      return true;
    });
  }

  ffdCount(user: ApprovalUser): number {
    return this.documentsFor(user).filter((item) => item.source === 'ffd').length;
  }

  countStatus(user: ApprovalUser, status: ApprovalItem['status']): number {
    return this.documentsFor(user).filter((item) => item.status === status).length;
  }

  get usersWithDocuments(): number {
    return this.users.filter((user) => user.status !== 'unavailable' && this.documentsFor(user).length > 0).length;
  }

  get userListTitle(): string {
    if (this.userFilter === 'active') return 'Active users';
    if (this.userFilter === 'inactive') return 'Inactive users';
    return 'All users';
  }

  get visibleUsers(): ApprovalUser[] {
    const q = this.search.trim().toLowerCase();
    const documentFilter = this.statusFilter !== 'all' || this.onlyWithDocuments;
    return this.users.filter((user) => {
      if (this.userFilter !== 'all' && user.status !== this.userFilter) return false;
      if (user.status === 'unavailable' && this.documentsFor(user).length === 0) return false;
      const docs = this.documentsFor(user);
      if (documentFilter && docs.length === 0) return false;
      if (!q) return true;
      const userText = `${user.employeeName} ${user.empCode} ${user.department} ${user.designation}`.toLowerCase();
      if (userText.includes(q)) return true;
      return (user.documents || []).some((item) => `${item.documentName} ${item.sourceLabel}`.toLowerCase().includes(q));
    });
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.visibleUsers.length / this.pageSize));
  }

  get currentPage(): number {
    return Math.min(this.page, this.totalPages);
  }

  get pageStart(): number {
    return (this.currentPage - 1) * this.pageSize;
  }

  get pageEnd(): number {
    return Math.min(this.pageStart + this.pageSize, this.visibleUsers.length);
  }

  get visiblePages(): Array<number | '...'> {
    const total = this.totalPages;
    const current = this.currentPage;
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages = new Set<number>([1, total]);
    for (let p = current - 1; p <= current + 1; p++) {
      if (p >= 1 && p <= total) pages.add(p);
    }
    if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
    if (current >= total - 2) [total - 1, total - 2, total - 3].forEach((p) => pages.add(p));
    const sorted = [...pages].sort((a, b) => a - b);
    const result: Array<number | '...'> = [];
    let previous = 0;
    for (const p of sorted) {
      if (previous && p - previous > 1) result.push('...');
      result.push(p);
      previous = p;
    }
    return result;
  }

  goToPage(page: number | '...'): void {
    if (page === '...') return;
    if (page < 1 || page > this.totalPages) return;
    this.page = page;
  }

  get pagedUserGroups(): { label: string; total: number; offset: number; users: ApprovalUser[] }[] {
    const all = this.visibleUsers;
    const pageUsers = all.slice(this.pageStart, this.pageEnd);
    const labels: Record<string, string> = {
      active: 'Active users',
      inactive: 'Inactive users',
      unavailable: 'Documents without an employee record',
    };
    const groups: { label: string; total: number; offset: number; users: ApprovalUser[] }[] = [];
    for (const user of pageUsers) {
      const label = labels[user.status] || 'Users';
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.users.push(user);
        continue;
      }
      const sameStatus = all.filter((candidate) => (labels[candidate.status] || 'Users') === label);
      groups.push({
        label,
        total: sameStatus.length,
        offset: sameStatus.indexOf(user),
        users: [user],
      });
    }
    return groups;
  }

  isExpanded(user: ApprovalUser): boolean {
    if (this.search.trim() && this.documentsFor(user).length) return true;
    return this.expanded.has(user.id);
  }

  toggleUser(user: ApprovalUser): void {
    if (this.expanded.has(user.id)) this.expanded.delete(user.id);
    else this.expanded.add(user.id);
  }

  setUserFilter(filter: 'all' | 'active' | 'inactive'): void {
    this.userFilter = filter;
    this.page = 1;
  }

  toggleWithDocuments(): void {
    this.onlyWithDocuments = !this.onlyWithDocuments;
    this.page = 1;
  }

  clearFilters(): void {
    this.sourceFilter = 'ffd';
    this.statusFilter = 'all';
    this.userFilter = 'all';
    this.onlyWithDocuments = false;
    this.search = '';
    this.page = 1;
  }

  initials(name: string): string {
    return String(name || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
  }

  private fileUrl(item: ApprovalItem, pdf = false): string {
    const query = pdf ? '?format=pdf' : '';
    return `${this.base}letter-approval/file/${encodeURIComponent(item.source)}/${encodeURIComponent(item.sourceId)}${query}`;
  }

  private async fetchFile(item: ApprovalItem, pdf = false): Promise<Blob> {
    const blob = await firstValueFrom(this.http.get(this.fileUrl(item, pdf), { responseType: 'blob' }));
    const head = await blob.slice(0, 5).text();
    if (head.startsWith('{')) {
      const data = JSON.parse(await blob.text());
      throw new Error(data?.message || 'Could not open document');
    }
    return blob;
  }

  private releasePreview(): void {
    if (this.previewObjectUrl) URL.revokeObjectURL(this.previewObjectUrl);
    this.previewObjectUrl = null;
    this.previewUrl = null;
    this.previewBlob = null;
  }

  get visibleVariables() {
    const q = this.variableSearch.trim().toLowerCase();
    if (!q) return this.variables;
    return this.variables.filter((field) =>
      `${field.label} ${field.key} ${field.original} ${field.value}`.toLowerCase().includes(q),
    );
  }

  trackVariable = (_: number, field: { key: string }) => field.key;

  private async loadVariables(item: ApprovalItem): Promise<void> {
    this.variables = [];
    this.variablesError = '';
    this.variablesDirty = false;
    this.variableSearch = '';
    if (item.source !== 'ffd') return;
    this.variablesLoading = true;
    try {
      const res: any = await firstValueFrom(
        this.http.get(`${this.base}letter-approval/variables/${encodeURIComponent(item.source)}/${encodeURIComponent(item.sourceId)}`),
      );
      if (!res?.status) {
        this.variablesError = res?.message || 'Could not load variables';
        return;
      }
      this.variables = (res.data?.fields || []).map((field: any) => ({
        key: String(field.key),
        label: String(field.label || field.key),
        original: String(field.original || ''),
        value: field.value == null ? '' : String(field.value),
        changed: !!field.changed,
      }));
    } catch {
      this.variablesError = 'Could not load variables';
    } finally {
      this.variablesLoading = false;
    }
  }

  resetVariables(): void {
    if (!this.previewItem) return;
    this.loadVariables(this.previewItem);
  }

  async saveVariables(): Promise<void> {
    const item = this.previewItem;
    if (!item) return;
    this.variablesSaving = true;
    try {
      const values: Record<string, string> = {};
      this.variables.forEach((field) => {
        values[field.key] = field.value ?? '';
      });
      const res: any = await firstValueFrom(
        this.http.post(`${this.base}letter-approval/variables`, {
          source: item.source,
          sourceId: item.sourceId,
          values,
        }),
      );
      if (!res?.status) {
        this.notyf.error(res?.message || 'Could not save variables');
        return;
      }
      this.notyf.success(res.message || 'Variables saved');
      this.variablesDirty = false;
      this.variables.forEach((field) => {
        field.changed = true;
      });
      if (item.status === 'approved') {
        item.status = 'generated';
        item.approved = false;
        this.previewItem = { ...item };
      }
      await this.loadPreviewFile(item);
      this.load();
    } catch {
      this.notyf.error('Could not save variables');
    } finally {
      this.variablesSaving = false;
    }
  }

  async view(item: ApprovalItem): Promise<void> {
    this.releasePreview();
    this.previewItem = item;
    this.previewOpen = true;
    this.loadVariables(item);
    await this.loadPreviewFile(item);
  }

  private async loadPreviewFile(item: ApprovalItem): Promise<void> {
    this.releasePreview();
    this.previewLoading = true;
    try {
      const blob = await this.fetchFile(item);
      const head = await blob.slice(0, 5).text();
      this.previewKind = head.startsWith('%PDF') ? 'pdf' : 'html';
      this.previewBlob = this.previewKind === 'pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob;
      this.previewObjectUrl = URL.createObjectURL(
        this.previewKind === 'html' ? new Blob([blob], { type: 'text/html' }) : this.previewBlob,
      );
      this.previewUrl = this.sanitizer.bypassSecurityTrustResourceUrl(this.previewObjectUrl);
    } catch (error: any) {
      this.notyf.error(error?.message || 'Could not open document');
      this.closePreview();
    } finally {
      this.previewLoading = false;
    }
  }

  closePreview(): void {
    this.previewOpen = false;
    this.previewItem = null;
    this.releasePreview();
  }

  private raiseConfirmation(): void {
    const container = Swal.getContainer();
    if (container) container.style.zIndex = '2000';
  }

  async approve(item: ApprovalItem): Promise<void> {
    const result = await Swal.fire({
      title: 'Verify and approve?',
      text: `${item.documentName} for ${item.employeeName || 'this employee'} will be marked approved. After approval it can be printed and the employee can view it.`,
      icon: 'question',
      customClass: { container: 'la-swal' },
      didOpen: () => this.raiseConfirmation(),
      showCancelButton: true,
      confirmButtonText: 'Verify / Approve',
      cancelButtonText: 'Cancel',
    });
    if (!result.isConfirmed) return;
    await this.changeApproval(item, 'approve');
  }

  async reject(item: ApprovalItem): Promise<void> {
    const result = await Swal.fire({
      title: 'Reject this document?',
      text: `${item.documentName} for ${item.employeeName || 'this employee'} will be marked rejected and will not be shown to the employee.`,
      icon: 'warning',
      customClass: { container: 'la-swal' },
      didOpen: () => this.raiseConfirmation(),
      showCancelButton: true,
      confirmButtonText: 'Reject',
      cancelButtonText: 'Cancel',
      confirmButtonColor: '#dc2626',
    });
    if (!result.isConfirmed) return;
    await this.changeApproval(item, 'reject');
  }

  async unapprove(item: ApprovalItem): Promise<void> {
    const result = await Swal.fire({
      title: 'Remove approval?',
      text: `${item.documentName} will return to Generated status and will no longer be shown to the employee.`,
      icon: 'warning',
      customClass: { container: 'la-swal' },
      didOpen: () => this.raiseConfirmation(),
      showCancelButton: true,
      confirmButtonText: 'Remove approval',
      cancelButtonText: 'Cancel',
    });
    if (!result.isConfirmed) return;
    await this.changeApproval(item, 'unapprove');
  }

  private async changeApproval(item: ApprovalItem, action: 'approve' | 'unapprove' | 'reject'): Promise<void> {
    item.busy = true;
    try {
      const res: any = await firstValueFrom(
        this.http.post(`${this.base}letter-approval/approve`, {
          source: item.source,
          sourceId: item.sourceId,
          action,
        }),
      );
      if (!res?.status) {
        this.notyf.error(res?.message || 'Could not update approval');
        return;
      }
      this.notyf.success(
        action === 'approve' ? 'Document approved' : action === 'reject' ? 'Document rejected' : 'Approval removed',
      );
      if (this.previewItem && this.previewItem.sourceId === item.sourceId && this.previewItem.source === item.source) {
        const status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'generated';
        this.previewItem = {
          ...this.previewItem,
          approved: status === 'approved',
          rejected: status === 'rejected',
          status,
        };
      }
      this.load();
    } catch {
      this.notyf.error('Could not update approval');
    } finally {
      item.busy = false;
    }
  }

  async print(item: ApprovalItem): Promise<void> {
    if (!item.approved) {
      this.notyf.error('Approve the document before printing');
      return;
    }
    item.busy = true;
    const win = window.open('', '_blank');
    if (!win) {
      item.busy = false;
      this.notyf.error('Pop-up blocked. Please allow pop-ups.');
      return;
    }
    try {
      const blob = await this.fetchFile(item);
      const head = await blob.slice(0, 5).text();
      if (head.startsWith('%PDF')) {
        const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
        win.location.href = url;
        setTimeout(() => {
          try {
            win.focus();
            win.print();
          } catch (_) {}
        }, 1200);
      } else {
        const html = await blob.text();
        win.document.open();
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(() => win.print(), 700);
      }
    } catch (error: any) {
      win.close();
      this.notyf.error(error?.message || 'Could not print document');
    } finally {
      item.busy = false;
    }
  }

  async download(item: ApprovalItem): Promise<void> {
    if (!item.approved) return;
    item.busy = true;
    try {
      const blob = await this.fetchFile(item, true);
      const head = await blob.slice(0, 5).text();
      const ext = head.startsWith('%PDF') ? 'pdf' : 'html';
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${item.documentName}_${item.employeeName || 'employee'}`.replace(/[^\w\-]+/g, '_') + `.${ext}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error: any) {
      this.notyf.error(error?.message || 'Could not download document');
    } finally {
      item.busy = false;
    }
  }
}
