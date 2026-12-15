import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

/**
 * Gradient page header used across the employee portal.
 *
 * Usage:
 *   <ep-page-hero title="Reports" icon="ri-bar-chart-box-line" subtitle="…">
 *     <span hero-sub>…extra subtitle markup…</span>
 *     <div hero-actions>…filters / buttons…</div>
 *   </ep-page-hero>
 */
@Component({
  selector: 'ep-page-hero',
  standalone: true,
  imports: [CommonModule],
  template: `
    <header class="ep-ph">
      <div class="ep-ph__bg" aria-hidden="true"></div>
      <div class="ep-ph__main">
        <span class="ep-ph__ico" aria-hidden="true"><i class="ri" [ngClass]="icon"></i></span>
        <div class="ep-ph__text">
          <p class="ep-ph__eyebrow" *ngIf="eyebrow">{{ eyebrow }}</p>
          <h1 class="ep-ph__title">{{ title }}</h1>
          <p class="ep-ph__sub">
            <ng-container *ngIf="subtitle">{{ subtitle }}</ng-container>
            <ng-content select="[hero-sub]"></ng-content>
          </p>
        </div>
      </div>
      <div class="ep-ph__actions">
        <ng-content select="[hero-actions]"></ng-content>
      </div>
    </header>
  `,
  styles: [
    `
      /* Same look as the dashboard greeting banner (light blue wash, dark text). */
      :host {
        display: block;
        margin-bottom: 1rem;
      }

      .ep-ph {
        position: relative;
        overflow: hidden;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 1rem 1.5rem;
        padding: 1.1rem 1.35rem;
        border-radius: 16px;
        font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
        color: #0f2942;
        background: linear-gradient(100deg, #eef7fd 0%, #dff0fb 40%, #e9f5fd 75%, #f3f9fe 100%);
        border: 1px solid #dbeafe;
        box-shadow: 0 4px 18px rgba(15, 41, 66, 0.06);
      }

      .ep-ph__bg {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background:
          radial-gradient(ellipse 45% 70% at 45% 120%, rgba(56, 189, 248, 0.28), transparent 60%),
          radial-gradient(ellipse 30% 60% at 60% -10%, rgba(125, 211, 252, 0.35), transparent 60%),
          radial-gradient(ellipse 25% 50% at 20% 110%, rgba(186, 230, 253, 0.6), transparent 60%);
      }

      :host-context(.ep-dark) .ep-ph {
        color: #f1f5f9;
        background: linear-gradient(100deg, #0f1d42 0%, #132a5c 45%, #1b2a66 70%, #101d40 100%);
        border-color: rgba(99, 102, 241, 0.25);
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
      }

      :host-context(.ep-dark) .ep-ph__bg {
        background:
          radial-gradient(ellipse 45% 70% at 50% 120%, rgba(56, 189, 248, 0.25), transparent 60%),
          radial-gradient(ellipse 35% 60% at 65% -10%, rgba(139, 92, 246, 0.3), transparent 60%),
          radial-gradient(ellipse 25% 50% at 25% 110%, rgba(14, 165, 233, 0.2), transparent 60%);
      }

      .ep-ph > *:not(.ep-ph__bg) {
        position: relative;
      }

      .ep-ph__main {
        display: flex;
        align-items: center;
        gap: 0.95rem;
        flex: 1 1 20rem;
        min-width: 0;
      }

      .ep-ph__ico {
        width: 3.3rem;
        height: 3.3rem;
        flex-shrink: 0;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 1.5rem;
        color: #fff;
        background: linear-gradient(145deg, #0d9488 0%, #14b8a6 100%);
        border: 3px solid rgba(255, 255, 255, 0.9);
        box-shadow: 0 4px 14px rgba(13, 148, 136, 0.25);
      }

      :host-context(.ep-dark) .ep-ph__ico {
        border-color: rgba(45, 212, 191, 0.55);
        box-shadow: 0 0 0 3px rgba(45, 212, 191, 0.15), 0 4px 16px rgba(13, 148, 136, 0.45);
      }

      .ep-ph__text {
        min-width: 0;
      }

      .ep-ph__eyebrow {
        margin: 0 0 0.1rem;
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.1em;
        color: #0d9488;
      }

      :host-context(.ep-dark) .ep-ph__eyebrow {
        color: #5eead4;
      }

      .ep-ph__title {
        margin: 0 0 0.2rem;
        font-size: clamp(1.15rem, 2vw, 1.4rem);
        font-weight: 700;
        line-height: 1.25;
        letter-spacing: -0.01em;
        color: #0f2942;
      }

      .ep-ph__sub {
        margin: 0;
        font-size: 0.86rem;
        font-weight: 500;
        line-height: 1.45;
        color: #334155;
      }

      :host-context(.ep-dark) .ep-ph__title {
        color: #f1f5f9;
      }

      :host-context(.ep-dark) .ep-ph__sub {
        color: #cbd5e1;
      }

      .ep-ph__sub:empty {
        display: none;
      }

      .ep-ph__actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
      }

      .ep-ph__actions:empty {
        display: none;
      }

      /* Projected content */
      :host ::ng-deep .ep-ph__sub a {
        color: #0d9488;
        font-weight: 600;
      }

      :host-context(.ep-dark) ::ng-deep .ep-ph__sub a {
        color: #5eead4;
      }

      :host ::ng-deep .ep-ph__actions .form-select,
      :host ::ng-deep .ep-ph__actions .form-control {
        min-height: 2.35rem;
        border-radius: 10px;
        font-size: 0.84rem;
      }

      :host ::ng-deep .ep-ph__actions .btn {
        min-height: 2.35rem;
        border-radius: 999px;
        font-weight: 600;
        font-size: 0.84rem;
      }

      :host ::ng-deep .ep-ph__actions .btn-outline-primary,
      :host ::ng-deep .ep-ph__actions .btn-outline-secondary {
        color: #0d9488;
        background: rgba(255, 255, 255, 0.9);
        border: 1px solid #b7e4de;
      }

      :host ::ng-deep .ep-ph__actions .btn-outline-primary:hover:not(:disabled),
      :host ::ng-deep .ep-ph__actions .btn-outline-secondary:hover:not(:disabled) {
        color: #fff;
        background: #0d9488;
        border-color: #0d9488;
      }

      :host-context(.ep-dark) ::ng-deep .ep-ph__actions .btn-outline-primary,
      :host-context(.ep-dark) ::ng-deep .ep-ph__actions .btn-outline-secondary {
        color: #5eead4;
        background: rgba(15, 28, 58, 0.85);
        border-color: rgba(45, 212, 191, 0.4);
      }
    `,
  ],
})
export class EpPageHeroComponent {
  @Input() title = '';
  @Input() subtitle = '';
  @Input() icon = 'ri-dashboard-line';
  @Input() eyebrow = '';
}
