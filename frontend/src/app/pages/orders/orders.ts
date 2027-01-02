import { environment } from '../../../environments/environment';
import { Component, OnInit, OnDestroy, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

interface OrderItemRow {
  productId: number | null;
  quantity: number;
}

@Component({
  selector: 'app-orders',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule, RouterLink],
  templateUrl: './orders.html',
  styleUrl: './orders.scss'
})
export class Orders implements OnInit, OnDestroy {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;
  private platformId = inject(PLATFORM_ID);

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  now = signal(Date.now());
  private progressTimer: any;

  orders = signal<any[]>([]);
  companies = signal<any[]>([]);
  products = signal<any[]>([]);

  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  isStatusModalOpen = signal(false);

  message = signal('');
  error = signal('');
  modalError = signal('');
  statusModalError = signal('');
  isShipModalOpen = signal(false);
  shipTargetOrder = signal<any | null>(null);
  shipModalError = signal('');
  shipForm = {
    netWeightKg: 0,
    pdfUrl: ''
  };

  selectedOrderInfo = signal<any | null>(null);
  statusTargetOrder = signal<any | null>(null);
  approveTotalAmount = signal<number | null>(null);

  searchQuery = signal('');
  filterCompanyId = signal<number | null>(null);
  filterStatus = signal<string | null>(null);

  // Yeni Sipariş Formu
  selectedCompanyId = signal<number | null>(null);
  orderRows = signal<OrderItemRow[]>([{ productId: null, quantity: 1 }]);

  // Durum Güncelleme Formu (Admin)
  statusForm = {
    status: 'InQueue',
    cuttingProgressPercent: 0
  };

  readonly statusOptions = [
    { value: 'PendingApproval', label: 'Onay Bekliyor' },
    { value: 'InQueue', label: 'Sırada (Kuyrukta)' },
    { value: 'Cutting', label: 'Kesimde' },
    { value: 'Completed', label: 'Tamamlandı' },
    { value: 'Shipped', label: 'Sevk Edildi' }
  ];

  totalCount = computed(() => this.orders().length);

  filteredOrders = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cid = this.filterCompanyId();
    const st = this.filterStatus();

    return this.orders().filter(o => {
      const matchCompany = !cid || o.companyId === cid;
      const matchStatus = !st || o.status === st;
      const matchQuery =
        !q ||
        (o.orderNo ?? '').toLowerCase().includes(q) ||
        (o.companyName ?? '').toLowerCase().includes(q);
      return matchCompany && matchStatus && matchQuery;
    });
  });

  availableProductsForCompany = computed(() => {
    if (!this.isAdmin()) {
      return this.products();
    }
    const cid = this.selectedCompanyId();
    if (!cid) return [];
    return this.products().filter(p => Number(p.companyId) === Number(cid));
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadOrders();
      this.loadProducts();
      if (this.isAdmin()) {
        this.loadCompanies();
      }
      this.progressTimer = setInterval(() => {
        this.now.set(Date.now());
      }, 15000);
    }
  }

  ngOnDestroy(): void {
    if (this.progressTimer) {
      clearInterval(this.progressTimer);
    }
  }

  loadOrders(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any[]>(`${this.apiUrl}/orders`).subscribe({
      next: (data) => {
        this.orders.set(data ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Siparişler yüklenemedi.');
      }
    });
  }

  loadCompanies(): void {
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => this.companies.set(data ?? [])
    });
  }

  loadProducts(): void {
    this.http.get<any[]>(`${this.apiUrl}/products`).subscribe({
      next: (data) => this.products.set(data ?? [])
    });
  }

  onCompanyChange(companyId: number | null): void {
    const id = companyId ? Number(companyId) : null;
    this.selectedCompanyId.set(id);
    this.orderRows.set([{ productId: null, quantity: 1 }]);
  }

  addOrderRow(): void {
    this.orderRows.update(rows => [...rows, { productId: null, quantity: 1 }]);
  }

  removeOrderRow(index: number): void {
    this.orderRows.update(rows => rows.filter((_, i) => i !== index));
  }

  openModal(): void {
    this.selectedCompanyId.set(null);
    this.orderRows.set([{ productId: null, quantity: 1 }]);
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.modalError.set('');
  }

  openInfoModal(o: any): void {
    this.selectedOrderInfo.set(o);
    this.approveTotalAmount.set(o.totalAmount ?? 0);
  }

  closeInfoModal(): void {
    this.selectedOrderInfo.set(null);
    this.approveTotalAmount.set(null);
  }

  openStatusModal(o: any): void {
    this.statusTargetOrder.set(o);
    this.statusForm = {
      status: o.status,
      cuttingProgressPercent: o.cuttingProgressPercent ?? 0
    };
    this.statusModalError.set('');
    this.isStatusModalOpen.set(true);
  }

  closeStatusModal(): void {
    this.isStatusModalOpen.set(false);
    this.statusTargetOrder.set(null);
    this.statusModalError.set('');
  }

  openShipModal(o: any): void {
    this.shipTargetOrder.set(o);
    this.shipForm = {
      netWeightKg: o.estimatedWeightKg ?? 0,
      pdfUrl: ''
    };
    this.shipModalError.set('');
    this.isShipModalOpen.set(true);
  }

  closeShipModal(): void {
    this.isShipModalOpen.set(false);
    this.shipTargetOrder.set(null);
    this.shipModalError.set('');
  }

  saveShipmentFromOrder(): void {
    const order = this.shipTargetOrder();
    if (!order) return;

    if (!this.shipForm.netWeightKg || Number(this.shipForm.netWeightKg) <= 0) {
      this.shipModalError.set('Net ağırlık 0\'dan büyük olmalıdır.');
      return;
    }

    this.saving.set(true);
    this.shipModalError.set('');

    const payload = {
      orderId: order.id,
      netWeightKg: Number(this.shipForm.netWeightKg) || 0,
      pdfUrl: this.shipForm.pdfUrl.trim() || null
    };

    this.http.post<any>(`${this.apiUrl}/shipments`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeShipModal();
        this.message.set(res?.message || `${order.orderNo} sevk edildi ve sevkiyat kaydı oluşturuldu.`);
        this.loadOrders();
      },
      error: (err) => {
        this.saving.set(false);
        this.shipModalError.set(err.error?.message || 'Sevkiyat oluşturulamadı.');
      }
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isShipModalOpen()) {
      this.closeShipModal();
      return;
    }
    if (this.isStatusModalOpen()) {
      this.closeStatusModal();
      return;
    }
    if (this.selectedOrderInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) {
      this.closeModal();
    }
  }

  saveOrder(): void {
    if (this.isAdmin() && !this.selectedCompanyId()) {
      this.modalError.set('Lütfen bir firma seçiniz.');
      return;
    }

    const validItems = this.orderRows()
      .filter(r => r.productId && r.quantity > 0)
      .map(r => ({ productId: r.productId!, quantity: Number(r.quantity) }));

    if (validItems.length === 0) {
      this.modalError.set('Siparişte en az bir geçerli ürün ve adet olmalıdır.');
      return;
    }

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const payload = {
      companyId: this.isAdmin() ? this.selectedCompanyId() : null,
      items: validItems
    };

    this.http.post<any>(`${this.apiUrl}/orders`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(res?.message || 'Sipariş oluşturuldu ve üretim kuyruğuna alındı.');
        this.loadOrders();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || err.error?.title || 'Sipariş oluşturulamadı.');
      }
    });
  }

  saveStatus(): void {
    const order = this.statusTargetOrder();
    if (!order) return;

    this.saving.set(true);
    this.statusModalError.set('');

    const payload = {
      status: this.statusForm.status,
      cuttingProgressPercent: Number(this.statusForm.cuttingProgressPercent)
    };

    this.http.patch<any>(`${this.apiUrl}/orders/${order.id}/status`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeStatusModal();
        this.message.set(res?.message || 'Sipariş durumu güncellendi.');
        this.loadOrders();
      },
      error: (err) => {
        this.saving.set(false);
        this.statusModalError.set(err.error?.message || 'Durum güncellenemedi.');
      }
    });
  }

  quickUpdateStatus(order: any, nextStatus: string, progress: number): void {
    this.saving.set(true);
    this.error.set('');
    this.statusModalError.set('');

    const payload = {
      status: nextStatus,
      cuttingProgressPercent: progress
    };

    this.http.patch<any>(`${this.apiUrl}/orders/${order.id}/status`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeStatusModal();
        this.message.set(res?.message || `Sipariş durumu "${this.getStatusLabel(nextStatus)}" olarak güncellendi.`);
        this.loadOrders();
      },
      error: (err) => {
        this.saving.set(false);
        const msg = err.error?.message || 'Durum güncellenemedi.';
        if (this.isStatusModalOpen()) {
          this.statusModalError.set(msg);
        } else {
          this.error.set(msg);
        }
      }
    });
  }

  approveOrderFromModal(order: any): void {
    const customAmount = this.approveTotalAmount();
    if (customAmount !== null && customAmount < 0) {
      this.error.set('Tutar 0\'dan küçük olamaz.');
      return;
    }

    this.saving.set(true);
    this.error.set('');

    const payload: any = {
      status: 'InQueue',
      cuttingProgressPercent: 0
    };
    if (this.isAdmin() && customAmount !== null) {
      payload.totalAmount = Number(customAmount);
    }

    this.http.patch<any>(`${this.apiUrl}/orders/${order.id}/status`, payload).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.closeInfoModal();
        this.message.set(res?.message || `${order.orderNo} onaylandı ve üretim kuyruğuna alındı.`);
        this.loadOrders();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err.error?.message || 'Sipariş onaylanamadı.');
      }
    });
  }

  downloadDxf(order: any): void {
    this.http.get(`${this.apiUrl}/orders/${order.id}/dxf`, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = order.dxfFileName || `${order.orderNo}.dxf`;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: (err) => {
        this.error.set(err.error?.message || 'DXF dosyası indirilemedi.');
      }
    });
  }

  async deleteOrder(o: any): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Siparişi Sil',
      message: `${o.orderNo} numaralı siparişi silmek istediğinize emin misiniz?`,
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete<any>(`${this.apiUrl}/orders/${o.id}`).subscribe({
      next: (res) => {
        this.message.set(res?.message || 'Sipariş silindi.');
        this.loadOrders();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Sipariş silinemedi.');
      }
    });
  }

  getAutoProgress(o: any): number {
    if (o.status === 'Completed' || o.status === 'Shipped') return 100;
    if (o.status === 'InQueue' || o.status === 'PendingApproval') return 0;

    if (o.status === 'Cutting' && o.cuttingStartedAt && o.estimatedDurationSeconds > 0) {
      const startedMs = new Date(o.cuttingStartedAt).getTime();
      const elapsedSec = Math.max(0, (this.now() - startedMs) / 1000);
      const pct = Math.floor((elapsedSec / o.estimatedDurationSeconds) * 100);
      return Math.min(99, Math.max(1, pct));
    }

    return o.cuttingProgressPercent ?? 0;
  }

  getStatusLabel(status: string): string {
    switch (status) {
      case 'PendingApproval': return 'Onay Bekliyor';
      case 'InQueue': return 'Sırada';
      case 'Cutting': return 'Kesimde';
      case 'Completed': return 'Tamamlandı';
      case 'Shipped': return 'Sevk Edildi';
      default: return status;
    }
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'PendingApproval': return 'pending';
      case 'InQueue': return 'queue';
      case 'Cutting': return 'cutting';
      case 'Completed': return 'ok';
      case 'Shipped': return 'shipped';
      default: return '';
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
}