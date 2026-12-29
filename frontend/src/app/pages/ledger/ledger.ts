import { Component, OnInit, inject, signal, computed, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-ledger',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './ledger.html',
  styleUrl: './ledger.scss'
})
export class Ledger implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  auth = inject(AuthService);
  private readonly apiUrl = 'http://localhost:5078/api';

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  transactions = signal<any[]>([]);
  companies = signal<any[]>([]);

  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  selectedInfo = signal<any | null>(null);

  message = signal('');
  error = signal('');
  modalError = signal('');

  searchQuery = signal('');
  filterCompanyId = signal<number | null>(null);
  filterType = signal<string | null>(null);

  readonly typeOptions = [
    { value: 'Invoice', label: 'Borç / Fatura' },
    { value: 'Payment', label: 'Tahsilat / Ödeme' }
  ];

  readonly paymentMethods = ['Havale / EFT', 'Nakit', 'Kredi Kartı', 'Çek / Senet'];

  form = {
    companyId: null as number | null,
    type: 'Payment',
    referenceNo: '',
    paymentMethod: 'Havale / EFT',
    amount: 0,
    subtotalExclVat: null as number | null,
    description: ''
  };

  totalCount = computed(() => this.transactions().length);

  filteredTransactions = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cid = this.filterCompanyId();
    const tp = this.filterType();

    return this.transactions().filter(t => {
      const matchCompany = !cid || t.companyId === cid;
      const matchType = !tp || t.type === tp;
      const matchQuery =
        !q ||
        (t.referenceNo ?? '').toLowerCase().includes(q) ||
        (t.companyName ?? '').toLowerCase().includes(q) ||
        (t.description ?? '').toLowerCase().includes(q);
      return matchCompany && matchType && matchQuery;
    });
  });

  // Filtrelenmiş listeye göre canlı özet hesaplamaları
  totalDebit = computed(() =>
    this.filteredTransactions().reduce((acc, t) => acc + Number(t.debit ?? 0), 0)
  );
  totalCredit = computed(() =>
    this.filteredTransactions().reduce((acc, t) => acc + Number(t.credit ?? 0), 0)
  );
  balance = computed(() => this.totalDebit() - this.totalCredit());

  ngOnInit(): void {
    this.loadTransactions();
    if (this.isAdmin()) {
      this.loadCompanies();
    }
  }

  loadTransactions(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any>(`${this.apiUrl}/ledger`).subscribe({
      next: (res) => {
        this.transactions.set(res?.transactions ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Cari hareketler yüklenemedi.');
      }
    });
  }

  loadCompanies(): void {
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => this.companies.set(data ?? [])
    });
  }

  openModal(): void {
    this.form = {
      companyId: this.filterCompanyId(),
      type: 'Payment',
      referenceNo: '',
      paymentMethod: 'Havale / EFT',
      amount: 0,
      subtotalExclVat: null,
      description: ''
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.modalError.set('');
  }

  openInfoModal(t: any): void {
    this.selectedInfo.set(t);
  }

  closeInfoModal(): void {
    this.selectedInfo.set(null);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) {
      this.closeModal();
    }
  }

  saveTransaction(): void {
    if (!this.form.companyId) {
      this.modalError.set('Lütfen bir firma seçiniz.');
      return;
    }
    if (!this.form.amount || Number(this.form.amount) <= 0) {
      this.modalError.set('Tutar 0\'dan büyük olmalıdır.');
      return;
    }

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const isPayment = this.form.type === 'Payment';
    const amount = Number(this.form.amount);

    const payload = {
      companyId: this.form.companyId,
      type: this.form.type,
      referenceNo: this.form.referenceNo.trim() || null,
      paymentMethod: isPayment ? this.form.paymentMethod : null,
      description: this.form.description.trim() || null,
      debit: isPayment ? 0 : amount,
      credit: isPayment ? amount : 0,
      subtotalExclVat: this.form.subtotalExclVat ? Number(this.form.subtotalExclVat) : null
    };

    this.http.post<any>(`${this.apiUrl}/ledger`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(res?.message || 'Cari hareket kaydedildi.');
        this.loadTransactions();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || 'İşlem kaydedilemedi.');
      }
    });
  }

  async deleteTransaction(t: any): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Cari Hareketi Sil',
      message: `${t.referenceNo} numaralı cari hareketi silmek istediğinize emin misiniz?`,
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete<any>(`${this.apiUrl}/ledger/${t.id}`).subscribe({
      next: (res) => {
        this.message.set(res?.message || 'Cari hareket silindi.');
        this.loadTransactions();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Cari hareket silinemedi.');
      }
    });
  }

  getTypeLabel(type: string): string {
  if (type === 'Payment') {
    return this.isAdmin() ? 'Tahsilat' : 'Ödeme';
  }
  return this.isAdmin() ? 'Fatura / Alacak' : 'Fatura / Borç';
}
}