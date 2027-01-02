import { Component, ElementRef, HostListener, OnDestroy, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

export interface NotificationItem {
  id: number;
  orderId?: number | null;
  title: string;
  subtitle: string;
  type: 'pending' | 'approved' | 'info';
  isRead: boolean;
  createdAt: string;
}

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.scss'
})
export class MainLayout implements OnInit, OnDestroy {
  auth = inject(AuthService);
  private http = inject(HttpClient);
  private platformId = inject(PLATFORM_ID);
  private elementRef = inject(ElementRef);
  private readonly apiUrl = environment.apiUrl;

  private notifTimer: any;

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  isDark = signal(false);
  isSidebarCollapsed = signal(false);
  isUserMenuOpen = signal(false);
  isNotifOpen = signal(false);

  notifications = signal<NotificationItem[]>([]);
  notifCount = computed(() => this.notifications().length);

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

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadNotifications();
      this.notifTimer = setInterval(() => {
        this.loadNotifications();
      }, 30000);
    }
  }

  ngOnDestroy(): void {
    if (this.notifTimer) {
      clearInterval(this.notifTimer);
    }
  }

  loadNotifications(): void {
    this.http.get<NotificationItem[]>(`${this.apiUrl}/notifications`).subscribe({
      next: (items) => {
        this.notifications.set(items ?? []);
      },
      error: () => {
        // Sessiz geç — layout'u bozmasın
      }
    });
  }

  onNotificationClick(n: NotificationItem): void {
    this.notifications.update(list => list.filter(x => x.id !== n.id));
    this.http.patch(`${this.apiUrl}/notifications/${n.id}/read`, {}).subscribe({
      error: () => {
        // Sessiz geç
      }
    });
    this.closeNotifMenu();
  }

  toggleNotifMenu(): void {
    const next = !this.isNotifOpen();
    this.isNotifOpen.set(next);
    if (next) {
      this.isUserMenuOpen.set(false);
      this.loadNotifications();
    }
  }

  closeNotifMenu(): void {
    this.isNotifOpen.set(false);
  }

  toggleUserMenu(): void {
    const next = !this.isUserMenuOpen();
    this.isUserMenuOpen.set(next);
    if (next) {
      this.isNotifOpen.set(false);
    }
  }

  closeUserMenu(): void {
    this.isUserMenuOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const insideUser = this.elementRef.nativeElement
      .querySelector('.user-menu-wrapper')
      ?.contains(event.target);
    const insideNotif = this.elementRef.nativeElement
      .querySelector('.notif-wrapper')
      ?.contains(event.target);

    if (!insideUser) {
      this.isUserMenuOpen.set(false);
    }
    if (!insideNotif) {
      this.isNotifOpen.set(false);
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
    this.isUserMenuOpen.set(false);
    this.isNotifOpen.set(false);
    this.auth.logout();
  }
}