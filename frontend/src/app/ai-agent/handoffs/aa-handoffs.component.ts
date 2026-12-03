import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Notyf } from 'notyf';
import { Subscription } from 'rxjs';
import { AiAgentService } from '../../services/ai-agent.service';
import { AiAgentSyncService } from '../../services/ai-agent-sync.service';

@Component({
  selector: 'app-aa-handoffs',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './aa-handoffs.component.html',
})
export class AaHandoffsComponent implements OnInit, OnDestroy {
  private notyf = new Notyf();
  private syncSub?: Subscription;
  rows: any[] = [];
  status = 'pending';
  selected: any = null;
  notes = '';
  resolving = false;

  constructor(
    private api: AiAgentService,
    private sync: AiAgentSyncService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.load();
    this.syncSub = this.sync.changed$.subscribe(() => {
      // Do not touch `selected` here, so an open handoff is not overwritten
      if (!this.selected) this.load();
    });
  }

  ngOnDestroy(): void {
    this.syncSub?.unsubscribe();
  }

  load(): void {
    this.api.listHandovers({ status: this.status || undefined }).subscribe((res: any) => {
      this.rows = res?.status === true ? res.data || [] : [];
    });
  }

  open(row: any): void {
    this.selected = row;
    this.notes = row?.notes || '';
  }

  close(): void {
    this.selected = null;
    this.notes = '';
  }

  resolve(status = 'resolved'): void {
    if (!this.selected?.id) return;
    // Save lead id before close() clears `selected`
    const leadId: string | null = this.selected?.lead?.id || null;
    this.resolving = true;
    this.api.resolveHandover(this.selected.id, status, this.notes).subscribe({
      next: (res: any) => {
        this.resolving = false;
        if (res?.status === true) {
          this.notyf.success(status === 'resolved' ? 'Handoff resolved' : `Marked ${status}`);
          this.close();
          this.sync.notify();
          if (status === 'resolved' && leadId) {
            // Resolved: open the lead in Leads so the user sees the updated status
            this.router.navigate(['/superadmin/ai-agent/leads'], { queryParams: { open: leadId } });
          } else {
            this.load();
          }
        } else this.notyf.error(res?.message || 'Failed');
      },
      error: () => (this.resolving = false),
    });
  }
}
