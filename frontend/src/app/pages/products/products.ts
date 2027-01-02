import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

interface BomRow {
  partId: number | null;
  quantityPerProduct: number;
}

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './products.html',
  styleUrl: './products.scss'
})
export class Products implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;
  private platformId = inject(PLATFORM_ID);

  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  products = signal<any[]>([]);
  companies = signal<any[]>([]);
  parts = signal<any[]>([]);

  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  editingId = signal<number | null>(null);
  message = signal('');
  error = signal('');
  modalError = signal('');
  selectedProductInfo = signal<any | null>(null);

  searchQuery = signal('');
  filterCompanyId = signal<number | null>(null);
  selectedCompanyId = signal<number | null>(null);

  form = {
    companyId: null as number | null,
    customerProductCode: '',
    internalCode: '',
    name: '',
    description: '',
    unitPrice: 0,
    imageUrl: ''
  };

  bomRows = signal<BomRow[]>([{ partId: null, quantityPerProduct: 1 }]);

  totalCount = computed(() => this.products().length);

  filteredProducts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cid = this.filterCompanyId();
    return this.products().filter(p => {
      const matchCompany = !cid || p.companyId === cid;
      const matchQuery =
        !q ||
        (p.name ?? '').toLowerCase().includes(q) ||
        (p.internalCode ?? '').toLowerCase().includes(q) ||
        (p.customerProductCode ?? '').toLowerCase().includes(q) ||
        (p.companyName ?? '').toLowerCase().includes(q);
      return matchCompany && matchQuery;
    });
  });

  availablePartsForCompany = computed(() => {
    const cid = this.selectedCompanyId();
    if (!cid) return [];
    return this.parts().filter(p => Number(p.companyId) === Number(cid));
  });

  getSelectedCompanyName(): string {
    const c = this.companies().find(x => x.id === this.form.companyId);
    return c?.name ?? 'Firma';
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadProducts();
      if (this.isAdmin()) {
        this.loadCompanies();
        this.loadParts();
      }
    }
  }

  loadProducts(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any[]>(`${this.apiUrl}/products`).subscribe({
      next: (data) => {
        this.products.set(data ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Ürünler yüklenemedi.');
      }
    });
  }

  loadCompanies(): void {
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => this.companies.set(data ?? [])
    });
  }

  loadParts(): void {
    this.http.get<any[]>(`${this.apiUrl}/parts`).subscribe({
      next: (data) => this.parts.set(data ?? [])
    });
  }

  onCompanyChange(companyId: number | null): void {
    const id = companyId ? Number(companyId) : null;
    this.form.companyId = id;
    this.selectedCompanyId.set(id);
    // Firma değişince önceki firmaya ait parça seçimlerini sıfırla
    this.bomRows.set([{ partId: null, quantityPerProduct: 1 }]);
  }

  addBomRow(): void {
    this.bomRows.update(rows => [...rows, { partId: null, quantityPerProduct: 1 }]);
  }

  removeBomRow(index: number): void {
    this.bomRows.update(rows => rows.filter((_, i) => i !== index));
  }

  openModal(): void {
    this.editingId.set(null);
    this.selectedCompanyId.set(null);
    this.form = {
      companyId: null,
      customerProductCode: '',
      internalCode: '',
      name: '',
      description: '',
      unitPrice: 0,
      imageUrl: ''
    };
    this.bomRows.set([{ partId: null, quantityPerProduct: 1 }]);
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  openEditModal(p: any): void {
    this.editingId.set(p.id);
    this.selectedCompanyId.set(p.companyId ? Number(p.companyId) : null);
    this.form = {
      companyId: p.companyId,
      customerProductCode: p.customerProductCode ?? '',
      internalCode: p.internalCode ?? '',
      name: p.name ?? '',
      description: p.description ?? '',
      unitPrice: p.unitPrice ?? 0,
      imageUrl: p.imageUrl ?? ''
    };
    const existingRows: BomRow[] = (p.parts ?? []).map((x: any) => ({
      partId: x.partId,
      quantityPerProduct: x.quantityPerProduct
    }));
    this.bomRows.set(existingRows.length ? existingRows : [{ partId: null, quantityPerProduct: 1 }]);
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.editingId.set(null);
    this.selectedCompanyId.set(null);
    this.modalError.set('');
  }

  openInfoModal(p: any): void {
    this.selectedProductInfo.set(p);
  }

  closeInfoModal(): void {
    this.selectedProductInfo.set(null);
  }

  editFromInfoModal(p: any): void {
    this.closeInfoModal();
    this.openEditModal(p);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedProductInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) this.closeModal();
  }

  saveProduct(): void {
    const id = this.editingId();
    if (!id && !this.form.companyId) {
      this.modalError.set('Lütfen bir firma seçiniz.');
      return;
    }
    if (!this.form.name.trim()) {
      this.modalError.set('Ürün adı zorunludur.');
      return;
    }
    if (this.form.unitPrice == null || Number(this.form.unitPrice) <= 0) {
      this.modalError.set("Birim fiyat 0'dan büyük olmalıdır.");
      return;
    }

    const validParts = this.bomRows()
      .filter(r => r.partId && r.quantityPerProduct > 0)
      .map(r => ({ partId: r.partId!, quantityPerProduct: Number(r.quantityPerProduct) }));

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const payload = {
      customerProductCode: this.form.customerProductCode.trim() || null,
      name: this.form.name.trim(),
      description: this.form.description.trim() || null,
      unitPrice: Number(this.form.unitPrice),
      imageUrl: this.form.imageUrl.trim() || null,
      parts: validParts
    };

    const req$ = id
      ? this.http.put<any>(`${this.apiUrl}/products/${id}`, payload)
      : this.http.post<any>(`${this.apiUrl}/products`, {
        companyId: this.form.companyId,
        ...payload
      });

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(id ? 'Ürün ve reçetesi güncellendi.' : 'Ürün ve reçetesi oluşturuldu.');
        this.loadProducts();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || err.error?.title || 'İşlem sırasında hata oluştu.');
      }
    });
  }

  async deleteProduct(id: number): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Ürünü Sil',
      message: 'Bu ürünü ve reçetesini silmek istediğinize emin misiniz?',
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete(`${this.apiUrl}/products/${id}`).subscribe({
      next: () => {
        this.message.set('Ürün silindi.');
        this.loadProducts();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Ürün silinemedi.');
      }
    });
  }
}