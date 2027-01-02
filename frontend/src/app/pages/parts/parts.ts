import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-parts',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './parts.html',
  styleUrl: './parts.scss'
})
export class Parts implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  private auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;
  private platformId = inject(PLATFORM_ID);


  user = signal(this.auth.getUser());
  parts = signal<any[]>([]);
  companies = signal<any[]>([]);
  profiles = signal<any[]>([]);
  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  editingId = signal<number | null>(null);
  message = signal('');
  error = signal('');
  modalError = signal('');
  selectedPartInfo = signal<any | null>(null);

  searchQuery = signal('');

  form = {
    companyId: null as number | null,
    profileId: null as number | null,
    internalCode: '',
    customerPartCode: '',
    name: '',
    lengthMm: 500,
    unitPrice: 0,
    imageUrl: ''
  };

  selectedCompanyId = signal<number | null>(null);

  // Seçili firmaya ait profiller
  companyProfiles = computed(() => {
    const cId = Number(this.selectedCompanyId());
    if (!cId) return [];
    return this.profiles()
      .filter(p => Number(p.companyId ?? p.company?.id) === cId)
      .map(p => ({ ...p, displayLabel: `${p.code} — ${p.profileSpec}` }));
  });

  totalCount = computed(() => this.parts().length);

  filteredParts = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.parts().filter(p =>
      !q ||
      (p.name ?? '').toLowerCase().includes(q) ||
      (p.internalCode ?? '').toLowerCase().includes(q) ||
      (p.customerPartCode ?? '').toLowerCase().includes(q) ||
      (p.profileSpec ?? '').toLowerCase().includes(q) ||
      (p.profileCode ?? '').toLowerCase().includes(q)
    );
  });

  get previewText(): string {
    const code = this.editingId()
      ? (this.form.internalCode || 'Otomatik')
      : 'Otomatik (ALM-P-...)';
    const name = this.form.name?.trim() || 'Parça Adı';
    return `${code} — ${name} (${this.form.lengthMm || 0} mm)`;
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadParts();
      this.loadProfiles();
      if (this.user()?.role === 'Admin') {
        this.loadCompanies();
      }
    }
  }

  loadCompanies(): void {
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => this.companies.set(data ?? []),
      error: () => { }
    });
  }

  loadProfiles(): void {
    this.http.get<any[]>(`${this.apiUrl}/profiles`).subscribe({
      next: (data) => {
        this.profiles.set(data ?? []);
      },
      error: () => { }
    });
  }

  loadParts(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any[]>(`${this.apiUrl}/parts`).subscribe({
      next: (data) => {
        this.parts.set(data ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Parçalar yüklenemedi.');
      }
    });
  }

  getSelectedCompanyName(): string {
    const c = this.companies().find(x => x.id === this.form.companyId);
    return c?.name ?? 'Firma';
  }

  onCompanyChange(companyId?: number | null): void {
    const id = companyId !== undefined ? companyId : this.form.companyId;
    this.form.companyId = id;
    this.selectedCompanyId.set(id);
    const first = this.companyProfiles()[0];
    this.form.profileId = first ? first.id : null;
  }

  openModal(): void {
    this.editingId.set(null);
    const defaultCompanyId = this.companies()[0]?.id ?? null;
    this.form = {
      companyId: defaultCompanyId,
      profileId: null,
      internalCode: '',
      customerPartCode: '',
      name: '',
      lengthMm: 500,
      unitPrice: 0,
      imageUrl: ''
    };
    this.onCompanyChange(defaultCompanyId);
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  openEditModal(p: any): void {
    this.editingId.set(p.id);
    this.form = {
      companyId: p.companyId,
      profileId: p.profileId,
      internalCode: p.internalCode ?? '',
      customerPartCode: p.customerPartCode ?? '',
      name: p.name ?? '',
      lengthMm: p.lengthMm ?? 0,
      unitPrice: p.unitPrice ?? 0,
      imageUrl: p.imageUrl ?? ''
    };
    this.selectedCompanyId.set(p.companyId);
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.editingId.set(null);
    this.modalError.set('');
  }

  openInfoModal(p: any): void {
    this.selectedPartInfo.set(p);
  }

  closeInfoModal(): void {
    this.selectedPartInfo.set(null);
  }

  editFromInfoModal(p: any): void {
    this.closeInfoModal();
    this.openEditModal(p);
  }

  getCompanyName(companyId: number): string {
    return this.companies().find(c => c.id === companyId)?.name || '-';
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedPartInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) this.closeModal();
  }

  savePart(): void {
    const id = this.editingId();
    if (!id && !this.form.companyId) {
      this.modalError.set('Lütfen bir firma seçin.');
      return;
    }
    if (!this.form.profileId) {
      this.modalError.set('Lütfen bağlı profili seçin.');
      return;
    }
    if (!this.form.name.trim()) {
      this.modalError.set('Parça adı boş olamaz.');
      return;
    }
    if (!this.form.unitPrice || this.form.unitPrice <= 0) {
      this.modalError.set("Birim fiyat 0'dan büyük olmalıdır.");
      return;
    }

    const payload = {
      companyId: this.form.companyId,
      profileId: this.form.profileId,
      customerPartCode: this.form.customerPartCode.trim() || '',
      name: this.form.name.trim(),
      lengthMm: Number(this.form.lengthMm) || 0,
      unitPrice: Number(this.form.unitPrice) || 0,
      imageUrl: this.form.imageUrl?.trim() || null
    };

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const req$ = id
      ? this.http.put<any>(`${this.apiUrl}/parts/${id}`, payload)
      : this.http.post<any>(`${this.apiUrl}/parts`, payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(id ? 'Parça güncellendi.' : 'Parça başarıyla oluşturuldu.');
        this.loadParts();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || err.error?.title || 'İşlem sırasında hata oluştu.');
      }
    });
  }

  async deletePart(id: number): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Parçayı Sil',
      message: 'Bu parçayı silmek istediğinize emin misiniz?',
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete(`${this.apiUrl}/parts/${id}`).subscribe({
      next: () => {
        this.message.set('Parça silindi.');
        this.loadParts();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Parça silinemedi.');
      }
    });
  }
}