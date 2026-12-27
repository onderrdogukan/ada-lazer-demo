import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';
import { getOrderStatusLabel, getOrderStatusClass } from '../../utils/order-status.util';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit {
  private http = inject(HttpClient);
  auth = inject(AuthService);

  user = signal(this.auth.getUser());
  orders = signal<any[]>([]);
  ledger = signal<{ totalDebit: number; totalCredit: number; balance: number } | null>(null);

  private readonly apiUrl = 'http://localhost:5078/api';

  getStatusLabel = getOrderStatusLabel;
  getStatusClass = getOrderStatusClass;

  ngOnInit(): void {
    this.http.get<any[]>(`${this.apiUrl}/orders`).subscribe({
      next: (data) => this.orders.set(data ?? []),
      error: (err) => console.error('Siparişler alınamadı', err)
    });

    this.http.get<any>(`${this.apiUrl}/ledger`).subscribe({
      next: (data) => this.ledger.set(data),
      error: (err) => console.error('Cari özet alınamadı', err)
    });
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