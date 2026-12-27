import { Component, inject, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (confirmService.isOpen()) {
      <div class="confirm-backdrop" (click)="confirmService.cancel()">
        <div class="confirm-card" (click)="$event.stopPropagation()">
          <div class="confirm-header">
            <h3>{{ confirmService.options().title }}</h3>
            <button type="button" class="confirm-close" (click)="confirmService.cancel()">×</button>
          </div>

          <div class="confirm-body">
            <div class="confirm-icon" [class.danger]="confirmService.options().danger">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
                <line x1="12" y1="9" x2="12" y2="13"></line>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
            </div>
            <p class="confirm-message">{{ confirmService.options().message }}</p>
          </div>

          <div class="confirm-footer">
            <button type="button" class="btn-cancel" (click)="confirmService.cancel()">
              {{ confirmService.options().cancelText }}
            </button>
            <button type="button" class="btn-confirm" [class.danger]="confirmService.options().danger"
              (click)="confirmService.accept()">
              {{ confirmService.options().confirmText }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .confirm-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.55);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      padding: 1rem;
    }

    .confirm-card {
      background: #ffffff;
      border-radius: 12px;
      width: 100%;
      max-width: 420px;
      overflow: hidden;
      box-shadow: 0 20px 40px rgba(15, 23, 42, 0.25);
      animation: confirmPop 0.14s ease-out;
    }

    @keyframes confirmPop {
      from { transform: scale(0.95); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }

    .confirm-header {
      background: #0f172a;
      color: #ffffff;
      padding: 1rem 1.25rem;
      display: flex;
      align-items: center;
      justify-content: space-between;

      h3 {
        margin: 0;
        font-size: 1rem;
        font-weight: 600;
      }
    }

    .confirm-close {
      background: rgba(255, 255, 255, 0.1);
      border: none;
      color: #e2e8f0;
      width: 28px;
      height: 28px;
      border-radius: 6px;
      font-size: 1.2rem;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;

      &:hover { background: rgba(255, 255, 255, 0.2); }
    }

    .confirm-body {
      padding: 1.5rem 1.25rem;
      display: flex;
      align-items: flex-start;
      gap: 1rem;
    }

    .confirm-icon {
      flex-shrink: 0;
      width: 44px;
      height: 44px;
      border-radius: 10px;
      background: #e0f2fe;
      color: #0284c7;
      display: flex;
      align-items: center;
      justify-content: center;

      &.danger {
        background: #fee2e2;
        color: #dc2626;
      }
    }

    .confirm-message {
      margin: 0.25rem 0 0;
      font-size: 0.94rem;
      color: #334155;
      line-height: 1.5;
    }

    .confirm-footer {
      padding: 0.9rem 1.25rem;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: flex-end;
      gap: 0.6rem;
    }

    .btn-cancel {
      padding: 0.5rem 1rem;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 0.875rem;
      font-weight: 500;
      cursor: pointer;

      &:hover { background: #f1f5f9; }
    }

    .btn-confirm {
      padding: 0.5rem 1.1rem;
      border-radius: 8px;
      border: none;
      background: #0284c7;
      color: #ffffff;
      font-size: 0.875rem;
      font-weight: 600;
      cursor: pointer;

      &:hover { opacity: 0.92; }

      &.danger {
        background: #dc2626;
        &:hover { background: #b91c1c; }
      }
    }
  `]
})
export class ConfirmDialogComponent {
  confirmService = inject(ConfirmService);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirmService.isOpen()) {
      this.confirmService.cancel();
    }
  }
}