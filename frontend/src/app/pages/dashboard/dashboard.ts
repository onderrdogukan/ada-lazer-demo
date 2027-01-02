import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { getOrderStatusLabel, getOrderStatusClass } from '../../utils/order-status.util';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit {
  private http = inject(HttpClient);
  auth = inject(AuthService);

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  orders = signal<any[]>([]);
  activeQueueOrders = computed(() =>
    this.orders()
      .filter(o => o.status === 'InQueue' || o.status === 'Cutting')
      .sort((a, b) => (a.queuePosition ?? Number.MAX_SAFE_INTEGER) - (b.queuePosition ?? Number.MAX_SAFE_INTEGER))
  );

  selectedOrderInfo = signal<any | null>(null);
  ledger = signal<{ totalDebit: number; totalCredit: number; balance: number } | null>(null);

  private readonly apiUrl = environment.apiUrl;
  private platformId = inject(PLATFORM_ID);


  getStatusLabel = getOrderStatusLabel;
  getStatusClass = getOrderStatusClass;

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.http.get<any[]>(`${this.apiUrl}/orders`).subscribe({
        next: (data) => this.orders.set(data ?? []),
        error: (err) => console.error('Siparişler alınamadı', err)
      });

      this.http.get<any>(`${this.apiUrl}/ledger`).subscribe({
        next: (data) => this.ledger.set(data),
        error: (err) => console.error('Cari özet alınamadı', err)
      });
    }
  }

  openOrderInfo(order: any): void {
    this.selectedOrderInfo.set(order);
  }

  closeOrderInfo(): void {
    this.selectedOrderInfo.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedOrderInfo()) {
      this.closeOrderInfo();
    }
  }

  formatDuration(seconds: number): string {
    if (!seconds || seconds <= 0) return '-';
    const mins = Math.ceil(seconds / 60);
    if (mins < 60) return `${mins} dk`;
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hours} sa ${rem} dk` : `${hours} sa`;
  }

  logout(): void {
    this.auth.logout();
  }
}