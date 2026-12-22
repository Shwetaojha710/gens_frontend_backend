import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class FreeFormattingService {
  private base = environment.apiUrl || '';

  constructor(private http: HttpClient) {}

  health() {
    return this.http.post<any>(`${this.base}ffd/health`, {}).pipe(timeout(8000));
  }
  listTemplates() {
    return this.http.post<any>(`${this.base}ffd/templates/list`, {}).pipe(timeout(8000));
  }
  getTemplate(id: string) {
    return this.http.post<any>(`${this.base}ffd/templates/get`, { id }).pipe(timeout(8000));
  }
  createTemplate(form: FormData) {
    return this.http.post<any>(`${this.base}ffd/templates`, form);
  }
  createDraft(form: FormData) {
    return this.http.post<any>(`${this.base}ffd/drafts`, form);
  }
  commitDraft(body: any) {
    return this.http.post<any>(`${this.base}ffd/drafts/commit`, body);
  }
  discardDraft(pythonId: string) {
    return this.http.post<any>(`${this.base}ffd/drafts/discard`, { pythonId });
  }
  downloadDraftFile(pythonId: string, kind: 'pdf' | 'docx', inline = false): Observable<Blob> {
    const q = inline ? '?inline=1' : '';
    return this.http.get(`${this.base}ffd/drafts/${pythonId}/file/${kind}${q}`, { responseType: 'blob' });
  }
  openDraftEditor(pythonId: string) {
    return this.http.post<any>(`${this.base}ffd/drafts/open-editor`, { pythonId });
  }
  updateLetterhead(form: FormData) {
    return this.http.post<any>(`${this.base}ffd/letterhead`, form).pipe(timeout(180000));
  }
  saveAsNewTemplate(body: any) {
    return this.http.post<any>(`${this.base}ffd/templates/save-as-new`, body);
  }
  updateTemplate(body: any) {
    return this.http.post<any>(`${this.base}ffd/templates/update`, body);
  }
  deleteTemplate(id: string) {
    return this.http.post<any>(`${this.base}ffd/templates/delete`, { id });
  }
  downloadTemplateFile(id: string, kind: 'pdf' | 'docx', inline = false): Observable<Blob> {
    const q = inline ? '?inline=1' : '';
    return this.http.get(`${this.base}ffd/templates/${id}/file/${kind}${q}`, { responseType: 'blob' });
  }
  openEditor(id: string, employees: any[] = []) {
    return this.http.post<any>(`${this.base}ffd/open-editor`, { id, employees });
  }
  previewValues(id: string, employeeId: string) {
    return this.http.post<any>(`${this.base}ffd/preview-values`, { id, employeeId }).pipe(timeout(15000));
  }
  generate(id: string, employeeId: string, values?: Record<string, string>, overlay?: any) {
    return this.http
      .post<any>(`${this.base}ffd/generate`, { id, employeeId, values, overlay })
      .pipe(timeout(120000));
  }
  previewDocument(id: string, employeeId: string, values?: Record<string, string>, overlay?: any): Observable<Blob> {
    return this.http
      .post(`${this.base}ffd/preview-document`, { id, employeeId, values, overlay }, { responseType: 'blob' })
      .pipe(timeout(120000));
  }
  listRuns(templateId?: string) {
    return this.http.post<any>(`${this.base}ffd/runs/list`, templateId ? { templateId } : {});
  }
  deleteRun(id: string) {
    return this.http.post<any>(`${this.base}ffd/runs/delete`, { id });
  }
  download(id: string, kind: 'pdf' | 'docx'): Observable<Blob> {
    return this.http.get(`${this.base}ffd/download/${id}/${kind}`, { responseType: 'blob' });
  }
  editorSrc(path: string): string {
    return `${this.base}${path.replace(/^\//, '')}`;
  }
}
