import { Injectable } from '@angular/core';
import { Observable, Subject, filter, fromEvent, interval, map, merge } from 'rxjs';

/**
 * Keeps AI Agent list screens (Leads, CRM, Handoffs, Demos) in sync.
 *
 * Emits whenever data may have changed:
 *  - notify() called by a screen after it saved something (same tab)
 *  - another browser tab called notify() (storage event)
 *  - periodic refresh every POLL_MS while the tab is visible (other users)
 *  - tab becomes visible again
 *
 * Subscribers should only reload their list data. They must not overwrite
 * the open detail form, so unsaved edits are not lost.
 */
const STORAGE_KEY = 'aiAgent:dataChanged';
const POLL_MS = 20000;

@Injectable({ providedIn: 'root' })
export class AiAgentSyncService {
  private local$ = new Subject<void>();

  readonly changed$: Observable<void> = merge(
    this.local$,
    fromEvent<StorageEvent>(window, 'storage').pipe(
      filter((e) => e.key === STORAGE_KEY),
      map(() => undefined)
    ),
    interval(POLL_MS).pipe(
      filter(() => document.visibilityState === 'visible'),
      map(() => undefined)
    ),
    fromEvent(document, 'visibilitychange').pipe(
      filter(() => document.visibilityState === 'visible'),
      map(() => undefined)
    )
  );

  notify(): void {
    try {
      // storage event fires only in OTHER tabs, so this tab is not reloaded twice
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
    } catch {
      // ignore (private mode / storage disabled)
    }
    this.local$.next();
  }
}
