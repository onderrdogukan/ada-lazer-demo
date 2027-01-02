import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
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
  private platformId = inject(PLATFORM_ID);
  auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  transactions = signal<any[]>([]);
  companies = signal<any[]>([]);

  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  selectedInfo = signal<any | null>(null);

  // PDF Önizleme state
  selectedPdfTransaction = signal<any | null>(null);
  pdfZoom = signal(100);
  downloadingPdf = signal(false);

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
    if (isPlatformBrowser(this.platformId)) {
      this.loadTransactions();
      if (this.isAdmin()) {
        this.loadCompanies();
      }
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

  // ===== PDF DEKONT / MAKBUZ =====
  openPdfModal(t: any): void {
    this.pdfZoom.set(100);
    this.selectedPdfTransaction.set(t);
  }

  closePdfModal(): void {
    this.selectedPdfTransaction.set(null);
  }

  zoomIn(): void {
    this.pdfZoom.update(z => Math.min(180, z + 15));
  }

  zoomOut(): void {
    this.pdfZoom.update(z => Math.max(50, z - 15));
  }

  sharePdfOnWhatsApp(t: any): void {
    const isPayment = t.type === 'Payment';
    const docTitle = isPayment ? 'Tahsilat Makbuzu' : 'Borç / Hesap Dekontu';
    const amount = isPayment ? Number(t.credit ?? 0) : Number(t.debit ?? 0);
    const text =
      `Ada Lazer Metal — ${docTitle}\n` +
      `Ref No: ${t.referenceNo}\n` +
      `Firma: ${t.companyName || this.user()?.username || '-'}\n` +
      `Tutar: ${amount.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺` +
      (t.paymentMethod ? `\nYöntem: ${t.paymentMethod}` : '') +
      (t.description ? `\nAçıklama: ${t.description}` : '');

    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }

  async downloadLedgerPdf(t: any): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    const element = document.getElementById('ledger-pdf-sheet');
    if (!element) return;

    const prevTransform = element.style.transform;
    const prevBoxShadow = element.style.boxShadow;
    element.style.transform = 'none';
    element.style.boxShadow = 'none';

    this.downloadingPdf.set(true);
    try {
      const html2pdf = (await import('html2pdf.js')).default;
      await html2pdf()
        .set({
          margin: [8, 8, 8, 8],
          filename: `${t.referenceNo}.pdf`,
          image: { type: 'jpeg', quality: 0.98 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: '#ffffff',
            windowWidth: 794
          },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
        })
        .from(element)
        .save();
    } finally {
      element.style.transform = prevTransform;
      element.style.boxShadow = prevBoxShadow;
      this.downloadingPdf.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedPdfTransaction()) {
      this.closePdfModal();
      return;
    }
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