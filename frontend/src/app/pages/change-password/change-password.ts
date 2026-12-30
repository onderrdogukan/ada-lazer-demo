import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-change-password',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './change-password.html',
  styleUrl: './change-password.scss'
})
export class ChangePassword {
  private auth = inject(AuthService);
  private router = inject(Router);

  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  loading = false;
  errorMessage = '';
  successMessage = '';

  get isForced(): boolean {
    return this.auth.mustChangePassword();
  }

  onSubmit(): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (!this.currentPassword || !this.newPassword || !this.confirmPassword) {
      this.errorMessage = 'Lütfen tüm alanları doldurun.';
      return;
    }

    if (this.newPassword.length < 8) {
      this.errorMessage = 'Yeni şifre en az 8 karakter olmalıdır.';
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.errorMessage = 'Yeni şifre ile tekrarı uyuşmuyor.';
      return;
    }

    if (this.currentPassword === this.newPassword) {
      this.errorMessage = 'Yeni şifre mevcut şifreyle aynı olamaz.';
      return;
    }

    this.loading = true;

    this.auth.changePassword({
      currentPassword: this.currentPassword,
      newPassword: this.newPassword
    }).subscribe({
      next: (res) => {
        this.loading = false;
        this.successMessage = res.message || 'Şifre güncellendi. Yeniden giriş ekranına yönlendiriliyorsunuz...';
        setTimeout(() => {
          this.auth.logout();
        }, 1200);
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage = err?.error?.message || 'Şifre güncellenirken bir hata oluştu.';
      }
    });
  }

  cancel(): void {
    if (!this.isForced) {
      this.router.navigate(['/']);
    }
  }

  logout(): void {
    this.auth.logout();
  }
}