import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ConfirmService } from '../../services/confirm.service';
import { NgSelectModule } from '@ng-select/ng-select';

export interface MaterialPriceRule {
  id: number;
  materialName: string;
  thicknessMm: number;
  density: number;
  materialPricePerKg: number;
  cuttingPricePerMeter: number;
  piercingPrice: number;
  scrapFactorPercent: number;
  minSetupFee: number;
  isActive: boolean;
  updatedAt?: string;
}

@Component({
  selector: 'app-material-price-rules',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './material-price-rules.html',
  styleUrl: './material-price-rules.scss'
})
export class MaterialPriceRules implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  private platformId = inject(PLATFORM_ID);
  private readonly apiUrl = `${environment.apiUrl}/materialpricerules`;

  readonly defaultMaterials: string[] = [
    'DKP Sac',
    'Siyah Sac',
    'HRP Sac',
    'Galvaniz Sac',
    'Paslanmaz (304)',
    'Paslanmaz (316)',
    'Alüminyum',
    'Bakır',
    'Pirinç'
  ];

  // Mevcut kayıtlardaki özel isimler + varsayılanlar tekilleştirilmiş liste
  materialOptions = computed(() => {
    const existing = this.rules().map(r => (r.materialName ?? '').trim()).filter(Boolean);
    return Array.from(new Set([...this.defaultMaterials, ...existing]));
  });

  onMaterialChange(name: string | null): void {
    const val = (name ?? '').trim();
    this.form.materialName = val;

    const lower = val.toLowerCase();
    if (lower.includes('alüminyum') || lower.includes('aluminyum')) {
      this.form.density = 2.70;
    } else if (lower.includes('paslanmaz') || lower.includes('304') || lower.includes('316')) {
      this.form.density = 8.00;
    } else if (lower.includes('bakır') || lower.includes('bakir')) {
      this.form.density = 8.96;
    } else if (lower.includes('pirinç') || lower.includes('pirinc')) {
      this.form.density = 8.50;
    } else if (
      lower.includes('dkp') ||
      lower.includes('siyah') ||
      lower.includes('hrp') ||
      lower.includes('galvaniz')
    ) {
      this.form.density = 7.85;
    }
  }

  rules = signal<MaterialPriceRule[]>([]);
  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  editingId = signal<number | null>(null);

  message = signal('');
  error = signal('');
  modalError = signal('');

  searchQuery = signal('');
  statusFilter = signal<'all' | 'active' | 'passive'>('all');

  form = {
    materialName: '',
    thicknessMm: 2,
    density: 7.85,
    materialPricePerKg: 0,
    cuttingPricePerMeter: 0,
    piercingPrice: 0,
    scrapFactorPercent: 20,
    minSetupFee: 0,
    isActive: true
  };

  totalCount = computed(() => this.rules().length);
  activeCount = computed(() => this.rules().filter(r => r.isActive).length);
  passiveCount = computed(() => this.rules().filter(r => !r.isActive).length);

  filteredRules = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const status = this.statusFilter();

    return this.rules().filter(r => {
      const matchStatus =
        status === 'all' ||
        (status === 'active' && r.isActive) ||
        (status === 'passive' && !r.isActive);

      const matchQuery =
        !q ||
        (r.materialName ?? '').toLowerCase().includes(q) ||
        String(r.thicknessMm).includes(q);

      return matchStatus && matchQuery;
    });
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadRules();
    }
  }

  loadRules(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<MaterialPriceRule[]>(this.apiUrl).subscribe({
      next: (data) => {
        this.rules.set(data ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Fiyat kuralları yüklenemedi.');
      }
    });
  }

  openModal(): void {
    this.editingId.set(null);
    this.form = {
      materialName: '',
      thicknessMm: 2,
      density: 7.85,
      materialPricePerKg: 0,
      cuttingPricePerMeter: 0,
      piercingPrice: 0,
      scrapFactorPercent: 20,
      minSetupFee: 0,
      isActive: true
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  openEditModal(rule: MaterialPriceRule): void {
    this.editingId.set(rule.id);
    this.form = {
      materialName: rule.materialName ?? '',
      thicknessMm: rule.thicknessMm,
      density: rule.density,
      materialPricePerKg: rule.materialPricePerKg,
      cuttingPricePerMeter: rule.cuttingPricePerMeter,
      piercingPrice: rule.piercingPrice,
      scrapFactorPercent: rule.scrapFactorPercent,
      minSetupFee: rule.minSetupFee,
      isActive: !!rule.isActive
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.editingId.set(null);
    this.modalError.set('');
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isModalOpen()) {
      this.closeModal();
    }
  }

  saveRule(): void {
    if (!this.form.materialName.trim()) {
      this.modalError.set('Malzeme adı zorunludur.');
      return;
    }
    if (this.form.thicknessMm == null || Number(this.form.thicknessMm) <= 0) {
      this.modalError.set("Kalınlık 0'dan büyük olmalıdır.");
      return;
    }
    if (this.form.density == null || Number(this.form.density) <= 0) {
      this.modalError.set("Yoğunluk 0'dan büyük olmalıdır.");
      return;
    }

    const id = this.editingId();
    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const payload = {
      materialName: this.form.materialName.trim(),
      thicknessMm: Number(this.form.thicknessMm),
      density: Number(this.form.density),
      materialPricePerKg: Number(this.form.materialPricePerKg ?? 0),
      cuttingPricePerMeter: Number(this.form.cuttingPricePerMeter ?? 0),
      piercingPrice: Number(this.form.piercingPrice ?? 0),
      scrapFactorPercent: Number(this.form.scrapFactorPercent ?? 0),
      minSetupFee: Number(this.form.minSetupFee ?? 0),
      isActive: Boolean(this.form.isActive)
    };

    const req$ = id
      ? this.http.put<MaterialPriceRule>(`${this.apiUrl}/${id}`, payload)
      : this.http.post<MaterialPriceRule>(this.apiUrl, payload);

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(id ? 'Fiyat kuralı güncellendi.' : 'Yeni fiyat kuralı eklendi.');
        this.loadRules();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || err.error?.title || 'İşlem sırasında hata oluştu.');
      }
    });
  }

  async deleteRule(id: number): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Fiyat Kuralını Sil',
      message: 'Bu fiyat kuralını silmek istediğinize emin misiniz?',
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.message.set('');
    this.error.set('');
    this.http.delete(`${this.apiUrl}/${id}`).subscribe({
      next: () => {
        this.message.set('Fiyat kuralı silindi.');
        this.loadRules();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Kural silinemedi.');
      }
    });
  }
}