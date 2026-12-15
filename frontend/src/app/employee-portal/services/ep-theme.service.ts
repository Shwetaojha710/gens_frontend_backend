import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export type EpTheme = 'light' | 'dark';

const EP_THEME_KEY = 'empPortalTheme';

/** Light / dark theme for the employee portal (persisted in localStorage). */
@Injectable({ providedIn: 'root' })
export class EpThemeService {
  private readonly theme$$ = new BehaviorSubject<EpTheme>(this.readStored());
  readonly theme$ = this.theme$$.asObservable();

  get theme(): EpTheme {
    return this.theme$$.value;
  }

  get isDark(): boolean {
    return this.theme$$.value === 'dark';
  }

  toggle(): void {
    this.set(this.isDark ? 'light' : 'dark');
  }

  set(theme: EpTheme): void {
    try {
      localStorage.setItem(EP_THEME_KEY, theme);
    } catch {
      /* ignore */
    }
    this.theme$$.next(theme);
  }

  private readStored(): EpTheme {
    try {
      return localStorage.getItem(EP_THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }
}
