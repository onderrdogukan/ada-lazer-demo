import { Component, PLATFORM_ID, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss'
})
export class MainLayout {
  auth = inject(AuthService);
  private platformId = inject(PLATFORM_ID);

  user = signal(this.auth.getUser());
  isDark = signal(false);
  isSidebarCollapsed = signal(false);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.isSidebarCollapsed.set(
        window.innerWidth <= 768
          ? true
          : localStorage.getItem('sidebarCollapsed') === 'true'
      );

      const savedTheme = localStorage.getItem('landing-theme');
      const dark = savedTheme === 'dark';
      this.isDark.set(dark);
      document.body.classList.toggle('dark-mode', dark);
    }
  }

  toggleTheme(): void {
    const next = !this.isDark();
    this.isDark.set(next);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem('landing-theme', next ? 'dark' : 'light');
      document.body.classList.toggle('dark-mode', next);
    }
  }

  toggleSidebar(): void {
    const next = !this.isSidebarCollapsed();
    this.isSidebarCollapsed.set(next);
    if (isPlatformBrowser(this.platformId) && window.innerWidth > 768) {
      localStorage.setItem('sidebarCollapsed', String(next));
    }
  }

  closeOnMobile(): void {
    if (isPlatformBrowser(this.platformId) && window.innerWidth <= 768) {
      this.isSidebarCollapsed.set(true);
    }
  }

  logout(): void {
    this.auth.logout();
  }
}