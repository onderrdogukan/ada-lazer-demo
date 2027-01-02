import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

type StatusFilter = 'all' | 'ok' | 'critical' | 'out';

@Component({
  selector: 'app-profiles',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './profiles.html',
  styleUrl: './profiles.scss'
})
export class Profiles implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  private auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;
  private platformId = inject(PLATFORM_ID);


  user = signal(this.auth.getUser());
  profiles = signal<any[]>([]);
  companies = signal<any[]>([]);
  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  editingId = signal<number | null>(null);
  message = signal('');
  error = signal('');
  modalError = signal('');
  selectedProfileInfo = signal<any | null>(null);

  // Arama ve Filtre
  searchQuery = signal('');
  statusFilter = signal<StatusFilter>('all');

  profileTypes = ['Kutu Profil', 'Boru Profil', 'Lama', 'Köşebent', 'U Profil', 'NPU / IPE'];
  materials = ['Belirtilmedi', 'DKP', 'ST37', 'Siyah', 'Alüminyum', 'Paslanmaz 304', 'Paslanmaz 316', 'Galvaniz'];

  form = {
    companyId: null as number | null,
    profileType: 'Kutu Profil',
    material: 'Belirtilmedi',
    widthMm: 80,
    heightMm: 40,
    thicknessMm: 3,
    lengthM: 6,
    sentBars: 50,
    unitWeightKg: 8.05
  };

  // Durum hesaplama (Tükendi: 0 | Kritik: 1-5 | Yeterli: >5)
  getStatus(p: any): Exclude<StatusFilter, 'all'> {
    const avail = p.availableBars ?? 0;
    if (avail <= 0) return 'out';
    if (avail <= 5) return 'critical';
    return 'ok';
  }

  // Sayaçlar
  totalCount = computed(() => this.profiles().length);
  okCount = computed(() => this.profiles().filter(p => this.getStatus(p) === 'ok').length);
  criticalCount = computed(() => this.profiles().filter(p => this.getStatus(p) === 'critical').length);
  outCount = computed(() => this.profiles().filter(p => this.getStatus(p) === 'out').length);

  // Filtrelenmiş liste
  filteredProfiles = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();

    return this.profiles().filter(p => {
      const matchesStatus = status === 'all' || this.getStatus(p) === status;
      const matchesSearch =
        !q ||
        (p.profileSpec ?? '').toLowerCase().includes(q) ||
        (p.code ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadProfiles();
      if (this.user()?.role === 'Admin') {
        this.loadCompanies();
      }
    }
  }


  get previewText(): string {
    const mat = this.form.material && this.form.material !== 'Belirtilmedi'
      ? ` (${this.form.material})`
      : '';
    return `${this.form.profileType} ${this.form.widthMm}×${this.form.heightMm}×${this.form.thicknessMm} mm${mat}`;
  }

  loadCompanies(): void {
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => this.companies.set(data ?? []),
      error: () => { }
    });
  }

  openModal(): void {
    this.editingId.set(null);
    this.form = {
      companyId: this.companies()[0]?.id ?? null,
      profileType: 'Kutu Profil',
      material: 'Belirtilmedi',
      widthMm: 80,
      heightMm: 40,
      thicknessMm: 3,
      lengthM: 6,
      sentBars: 50,
      unitWeightKg: 8.05
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  openEditModal(p: any): void {
    this.editingId.set(p.id);
    const parsed = this.parseSpec(p.profileSpec ?? '');
    this.form = {
      companyId: p.companyId,
      profileType: parsed.profileType,
      material: parsed.material,
      widthMm: parsed.widthMm,
      heightMm: parsed.heightMm,
      thicknessMm: parsed.thicknessMm,
      lengthM: Number(((p.lengthMm ?? 6000) / 1000).toFixed(2)),
      sentBars: p.sentBars ?? 0,
      unitWeightKg: p.unitWeightKg ?? 0
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  private parseSpec(spec: string) {
    // "Kutu Profil 80×40×3 mm (DKP)" formatını ayrıştırır
    const match = /^(.+?)\s+(\d+)[x×](\d+)[x×]([\d.,]+)\s*mm(?:\s*\((.+?)\))?$/i.exec(spec.trim());
    if (match) {
      return {
        profileType: match[1].trim(),
        widthMm: Number(match[2]),
        heightMm: Number(match[3]),
        thicknessMm: Number(match[4].replace(',', '.')),
        material: match[5]?.trim() || 'Belirtilmedi'
      };
    }
    return {
      profileType: 'Kutu Profil',
      widthMm: 40,
      heightMm: 40,
      thicknessMm: 2,
      material: 'Belirtilmedi'
    };
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.editingId.set(null);
    this.modalError.set('');
  }

  openInfoModal(p: any): void {
    this.selectedProfileInfo.set(p);
  }

  closeInfoModal(): void {
    this.selectedProfileInfo.set(null);
  }

  editFromInfoModal(p: any): void {
    this.closeInfoModal();
    this.openEditModal(p);
  }

  getCompanyName(companyId: number): string {
    return this.companies().find(c => c.id === companyId)?.name || '-';
  }

  getSelectedCompanyName(): string {
    const c = this.companies().find(x => Number(x.id) === Number(this.form.companyId));
    return c?.name ?? 'Firma';
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.selectedProfileInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) this.closeModal();
  }

  loadProfiles(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any[]>(`${this.apiUrl}/profiles`).subscribe({
      next: (data) => {
        this.profiles.set(data ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Profiller yüklenemedi.');
      }
    });
  }

  saveProfile(): void {
    const id = this.editingId();
    if (!id && this.user()?.role === 'Admin' && !this.form.companyId) {
      this.modalError.set('Lütfen bir firma seçin.');
      return;
    }

    if (Number(this.form.widthMm) <= 0 || Number(this.form.heightMm) <= 0 || Number(this.form.thicknessMm) <= 0) {
      this.modalError.set('Genişlik, yükseklik ve et kalınlığı 0\'dan büyük olmalıdır.');
      return;
    }

    if (Number(this.form.lengthM) <= 0) {
      this.modalError.set('Boy uzunluğu 0\'dan büyük olmalıdır.');
      return;
    }

    if (Number(this.form.sentBars) < 0) {
      this.modalError.set('Gönderilen boy adedi negatif olamaz.');
      return;
    }

    if (Number(this.form.unitWeightKg) <= 0) {
      this.modalError.set('Birim ağırlık 0\'dan büyük olmalıdır.');
      return;
    }

    const payload = {
      companyId: this.form.companyId,
      profileSpec: this.previewText,
      lengthMm: Math.round((this.form.lengthM || 6) * 1000),
      unitWeightKg: Number(this.form.unitWeightKg) || 0,
      sentBars: Number(this.form.sentBars) || 0
    };

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const req$ = id
      ? this.http.put<any>(`${this.apiUrl}/profiles/${id}`, payload)
      : this.http.post<any>(`${this.apiUrl}/profiles`, payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(id ? 'Profil başarıyla güncellendi.' : 'Profil kalemi başarıyla oluşturuldu.');
        this.loadProfiles();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || err.error?.title || 'İşlem sırasında hata oluştu.');
      }
    });
  }

  async deleteProfile(id: number): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Profili Sil',
      message: 'Bu profili silmek istediğinize emin misiniz?',
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete(`${this.apiUrl}/profiles/${id}`).subscribe({
      next: () => {
        this.message.set('Profil silindi.');
        this.loadProfiles();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Profil silinemedi.');
      }
    });
  }
}