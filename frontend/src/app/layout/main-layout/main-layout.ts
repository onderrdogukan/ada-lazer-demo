import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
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
  user = signal(this.auth.getUser());
  isSidebarCollapsed = signal(localStorage.getItem('sidebarCollapsed') === 'true');

  toggleSidebar(): void {
    const next = !this.isSidebarCollapsed();
    this.isSidebarCollapsed.set(next);
    localStorage.setItem('sidebarCollapsed', String(next));
  }

  logout(): void {
    this.auth.logout();
  }
}