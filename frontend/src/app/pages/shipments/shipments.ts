import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-shipments',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './shipments.html',
  styleUrl: './shipments.scss'
})
export class Shipments implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;
  private route = inject(ActivatedRoute);
  private platformId = inject(PLATFORM_ID);

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  shipments = signal<any[]>([]);
  companies = signal<any[]>([]);
  orders = signal<any[]>([]);

  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  selectedShipmentInfo = signal<any | null>(null);
  selectedPdfShipment = signal<any | null>(null);
  pdfZoom = signal(100);

  message = signal('');
  error = signal('');
  modalError = signal('');

  searchQuery = signal('');
  filterCompanyId = signal<number | null>(null);

  form = {
    orderId: null as number | null,
    netWeightKg: 0,
    pdfUrl: ''
  };

  totalCount = computed(() => this.shipments().length);

  // Sevkiyat oluşturulabilecek (henüz sevk edilmemiş) siparişler
  shippableOrders = computed(() =>
    this.orders()
      .filter(o => o.status !== 'Shipped')
      .map(o => ({
        ...o,
        displayLabel: `${o.orderNo} — ${o.companyName}`
      }))
  );

  filteredShipments = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cid = this.filterCompanyId();

    return this.shipments().filter(s => {
      const matchCompany = !cid || s.companyId === cid;
      const matchQuery =
        !q ||
        (s.shipmentNo ?? '').toLowerCase().includes(q) ||
        (s.orderNo ?? '').toLowerCase().includes(q) ||
        (s.companyName ?? '').toLowerCase().includes(q);
      return matchCompany && matchQuery;
    });
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadShipments();
      if (this.isAdmin()) {
        this.loadCompanies();
        this.loadOrders();
      }
    }
  }

  loadShipments(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any[]>(`${this.apiUrl}/shipments`).subscribe({
      next: (data) => {
        const list = data ?? [];
        this.shipments.set(list);
        this.loading.set(false);

        const targetId = Number(this.route.snapshot.queryParamMap.get('shipmentId'));
        if (targetId) {
          const found = list.find(x => x.id === targetId);
          if (found) {
            this.searchQuery.set(found.shipmentNo);
          }
        }
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Sevkiyatlar yüklenemedi.');
      }
    });
  }

  loadCompanies(): void {
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => this.companies.set(data ?? [])
    });
  }

  loadOrders(): void {
    this.http.get<any[]>(`${this.apiUrl}/orders`).subscribe({
      next: (data) => this.orders.set(data ?? [])
    });
  }

  openModal(): void {
    this.form = {
      orderId: null,
      netWeightKg: 0,
      pdfUrl: ''
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  onOrderChange(orderId: number | null): void {
    this.form.orderId = orderId;
    const selected = this.orders().find(o => o.id === orderId);
    if (selected && selected.estimatedWeightKg > 0) {
      this.form.netWeightKg = selected.estimatedWeightKg;
    } else {
      this.form.netWeightKg = 0;
    }
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.modalError.set('');
  }

  openInfoModal(s: any): void {
    this.selectedShipmentInfo.set(s);
  }

  closeInfoModal(): void {
    this.selectedShipmentInfo.set(null);
  }

  openPdfModal(s: any): void {
    this.pdfZoom.set(100);
    this.selectedPdfShipment.set(s);
  }

  closePdfModal(): void {
    this.selectedPdfShipment.set(null);
  }

  zoomIn(): void {
    this.pdfZoom.update(z => Math.min(150, z + 10));
  }

  zoomOut(): void {
    this.pdfZoom.update(z => Math.max(70, z - 10));
  }

  downloadingPdf = signal(false);

  async downloadShipmentPdf(s: any): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;

    if (s?.pdfUrl) {
      const a = document.createElement('a');
      a.href = s.pdfUrl;
      a.download = `${s.shipmentNo}.pdf`;
      a.target = '_blank';
      a.rel = 'noopener';
      a.click();
      return;
    }

    const element = document.getElementById('shipment-pdf-sheet');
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
          filename: `${s.shipmentNo}.pdf`,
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

  sharePdfOnWhatsApp(s: any): void {
    const lines = [
      `*Sevkiyat Bilgisi*`,
      `Sevk No: ${s.shipmentNo}`,
      `Sipariş No: ${s.orderNo}`,
      `Net Ağırlık: ${Number(s.netWeightKg || 0).toFixed(2)} kg`,
      `Tarih: ${new Date(s.shippedAt).toLocaleString('tr-TR')}`
    ];

    if (s.pdfUrl) {
      lines.push(`PDF: ${s.pdfUrl}`);
    }

    const url = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener');
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedPdfShipment()) {
      this.closePdfModal();
      return;
    }
    if (this.selectedShipmentInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) {
      this.closeModal();
    }
  }

  saveShipment(): void {
    if (!this.form.orderId) {
      this.modalError.set('Lütfen sevk edilecek siparişi seçiniz.');
      return;
    }

    if (!this.form.netWeightKg || Number(this.form.netWeightKg) <= 0) {
      this.modalError.set('Net ağırlık 0\'dan büyük olmalıdır.');
      return;
    }

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const payload = {
      orderId: this.form.orderId,
      netWeightKg: Number(this.form.netWeightKg) || 0,
      pdfUrl: this.form.pdfUrl.trim() || null
    };

    this.http.post<any>(`${this.apiUrl}/shipments`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(res?.message || 'Sevkiyat oluşturuldu.');
        this.loadShipments();
        this.loadOrders();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || 'Sevkiyat oluşturulamadı.');
      }
    });
  }

  async deleteShipment(s: any): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Sevkiyatı Sil',
      message: `${s.shipmentNo} numaralı sevkiyatı silmek istediğinize emin misiniz?`,
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete<any>(`${this.apiUrl}/shipments/${s.id}`).subscribe({
      next: (res) => {
        this.message.set(res?.message || 'Sevkiyat silindi.');
        this.loadShipments();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Sevkiyat silinemedi.');
      }
    });
  }
}