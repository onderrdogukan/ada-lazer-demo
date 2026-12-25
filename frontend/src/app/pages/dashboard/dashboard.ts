import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';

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

  ngOnInit(): void {
    this.http.get<any[]>(`${this.apiUrl}/orders`).subscribe({
      next: (data) => this.orders.set(data),
      error: (err) => console.error('Siparişler alınamadı', err)
    });

    this.http.get<any>(`${this.apiUrl}/ledger`).subscribe({
      next: (data) => this.ledger.set(data),
      error: (err) => console.error('Cari özet alınamadı', err)
    });
  }

  logout(): void {
    this.auth.logout();
  }
}