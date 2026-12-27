import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ConfirmService {
  isOpen = signal(false);
  options = signal<ConfirmOptions>({
    title: 'Silme Onayı',
    message: '',
    confirmText: 'Evet, Sil',
    cancelText: 'İptal',
    danger: true
  });

  private resolver: ((value: boolean) => void) | null = null;

  confirm(options: ConfirmOptions): Promise<boolean> {
    this.options.set({
      title: options.title ?? 'Silme Onayı',
      message: options.message,
      confirmText: options.confirmText ?? 'Evet, Sil',
      cancelText: options.cancelText ?? 'İptal',
      danger: options.danger ?? true
    });
    this.isOpen.set(true);

    return new Promise<boolean>((resolve) => {
      this.resolver = resolve;
    });
  }

  accept(): void {
    this.isOpen.set(false);
    this.resolver?.(true);
    this.resolver = null;
  }

  cancel(): void {
    this.isOpen.set(false);
    this.resolver?.(false);
    this.resolver = null;
  }
}