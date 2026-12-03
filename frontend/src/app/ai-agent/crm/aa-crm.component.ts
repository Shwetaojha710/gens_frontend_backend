import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Notyf } from 'notyf';
import { Subscription } from 'rxjs';
import { AiAgentService } from '../../services/ai-agent.service';
import { AiAgentSyncService } from '../../services/ai-agent-sync.service';

@Component({
  selector: 'app-aa-crm',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './aa-crm.component.html',
})
export class AaCrmComponent implements OnInit, OnDestroy {
  private notyf = new Notyf();
  private syncSub?: Subscription;
  data: any = null;
  running = false;
  lastRun: any = null;

  constructor(private api: AiAgentService, private sync: AiAgentSyncService) {}

  ngOnInit(): void {
    this.load();
    this.syncSub = this.sync.changed$.subscribe(() => this.load());
  }

  ngOnDestroy(): void {
    this.syncSub?.unsubscribe();
  }

  load(): void {
    this.api.crmDashboard().subscribe((res: any) => {
      if (res?.status === true) this.data = res.data;
    });
  }

  /** Dry run: reports due leads without sending anything. */
  checkDue(): void {
    this.runFollowUps(true);
  }

  /** Sends WhatsApp follow-ups for all due leads, after confirmation. */
  sendDue(): void {
    const dueCount = this.data?.dueFollowUpCount || 0;
    const ok = confirm(
      `Send WhatsApp follow-up to ${dueCount} due lead(s) now?\n\nThis cannot be undone.`
    );
    if (!ok) return;
    this.runFollowUps(false);
  }

  private runFollowUps(dryRun: boolean): void {
    this.running = true;
    this.api.runFollowUps(dryRun).subscribe({
      next: (res: any) => {
        this.running = false;
        if (res?.status === true) {
          this.lastRun = res.data;
          this.notyf.success(
            dryRun
              ? `Dry run: ${res.data?.dueCount ?? 0} due, nothing sent`
              : `Sent ${res.data?.sent ?? 0}, skipped ${res.data?.skipped ?? 0}`
          );
          if (!dryRun) {
            this.load();
            this.sync.notify();
          }
        } else this.notyf.error(res?.message || 'Follow-up run failed');
      },
      error: () => {
        this.running = false;
        this.notyf.error('Follow-up run failed');
      },
    });
  }

  dispClass(d: string | null): string {
    if (d === 'interested') return 'bg-success';
    if (d === 'not_ready') return 'bg-warning text-dark';
    if (d === 'declined') return 'bg-secondary';
    return 'bg-light text-dark';
  }

  dispLabel(d: string | null): string {
    if (d === 'interested') return 'Interested';
    if (d === 'not_ready') return 'Not ready';
    if (d === 'declined') return 'Declined';
    return '—';
  }
}
