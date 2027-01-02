import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';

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
}

export interface CompanyOption {
  id: number;
  name: string;
}

export interface QuoteEstimateResponse {
  fileName: string;
  materialName: string;
  thicknessMm: number;
  isFason: boolean;
  quantity: number;
  widthMm: number;
  heightMm: number;
  cutLengthMeters: number;
  piercingCount: number;
  estimatedWeightKg: number;
  materialCostPerUnit: number;
  cuttingCostPerUnit: number;
  piercingCostPerUnit: number;
  unitPrice: number;
  minSetupFee: number;
  totalEstimatedPrice: number;
}

@Component({
  selector: 'app-quote',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './quote.html',
  styleUrl: './quote.scss'
})
export class Quote implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private readonly apiUrl = environment.apiUrl;

  isAdmin = computed(() => this.auth.getUser()?.role === 'Admin');

  rules = signal<MaterialPriceRule[]>([]);
  companies = signal<CompanyOption[]>([]);
  selectedCompanyId = signal<number | null>(null);

  selectedFile = signal<File | null>(null);
  materialPriceRuleId = signal<number | null>(null);
  quantity = signal<number>(1);
  isFason = signal<boolean>(false);
  orderNotes = signal<string>('');
  overrideTotalAmount = signal<number | null>(null);

  loadingRules = signal(false);
  loadingCompanies = signal(false);
  calculating = signal(false);
  creatingOrder = signal(false);
  error = signal('');
  orderSuccess = signal('');
  result = signal<QuoteEstimateResponse | null>(null);

  ruleOptions = computed(() =>
    this.rules().map(r => ({
      ...r,
      displayLabel: `${r.materialName} — ${r.thicknessMm} mm`
    }))
  );

  ngOnInit(): void {
    this.loadRules();
    if (this.isAdmin()) {
      this.loadCompanies();
    }
  }

  loadRules(): void {
    this.loadingRules.set(true);
    this.http.get<MaterialPriceRule[]>(`${this.apiUrl}/materialpricerules?onlyActive=true`).subscribe({
      next: (data) => {
        this.rules.set(data);
        if (data.length > 0 && !this.materialPriceRuleId()) {
          this.materialPriceRuleId.set(data[0].id);
        }
        this.loadingRules.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Malzeme kuralları yüklenemedi.');
        this.loadingRules.set(false);
      }
    });
  }

  loadCompanies(): void {
    this.loadingCompanies.set(true);
    this.http.get<CompanyOption[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => {
        this.companies.set(data ?? []);
        this.loadingCompanies.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Firmalar yüklenemedi.');
        this.loadingCompanies.set(false);
      }
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.error.set('');
    this.orderSuccess.set('');
    this.result.set(null);
    this.overrideTotalAmount.set(null);

    if (!file) {
      this.selectedFile.set(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith('.dxf')) {
      this.error.set('Otomatik fiyat hesaplama şu an sadece .dxf dosyalarını desteklemektedir.');
      this.selectedFile.set(null);
      input.value = '';
      return;
    }

    this.selectedFile.set(file);
  }

  calculate(): void {
    this.error.set('');
    this.orderSuccess.set('');
    this.result.set(null);
    this.overrideTotalAmount.set(null);

    const file = this.selectedFile();
    const ruleId = this.materialPriceRuleId();
    const qty = this.quantity();

    if (!file) {
      this.error.set('Lütfen bir .dxf dosyası seçiniz.');
      return;
    }
    if (!ruleId) {
      this.error.set('Lütfen malzeme ve kalınlık seçiniz.');
      return;
    }
    if (!qty || qty <= 0) {
      this.error.set('Adet 0\'dan büyük olmalıdır.');
      return;
    }
    if (this.isAdmin() && !this.selectedCompanyId()) {
      this.error.set('Lütfen önce bir firma seçiniz.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('materialPriceRuleId', String(ruleId));
    formData.append('quantity', String(qty));
    formData.append('isFason', String(this.isFason()));

    this.calculating.set(true);
    this.http.post<QuoteEstimateResponse>(`${this.apiUrl}/quote/estimate`, formData).subscribe({
      next: (res) => {
        this.result.set(res);
        this.overrideTotalAmount.set(res.totalEstimatedPrice);
        this.calculating.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Hesaplama sırasında hata oluştu.');
        this.calculating.set(false);
      }
    });
  }

  createOrderFromQuote(): void {
    const file = this.selectedFile();
    const ruleId = this.materialPriceRuleId();
    const qty = this.quantity();

    if (!file || !ruleId || !qty || qty <= 0) {
      this.error.set('Sipariş oluşturmak için geçerli bir dosya, malzeme ve adet seçiniz.');
      return;
    }

    if (this.isAdmin() && !this.selectedCompanyId()) {
      this.error.set('Lütfen siparişin oluşturulacağı firmayı seçiniz.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('materialPriceRuleId', String(ruleId));
    formData.append('quantity', String(qty));
    formData.append('isFason', String(this.isFason()));

    if (this.isAdmin() && this.selectedCompanyId()) {
      formData.append('companyId', String(this.selectedCompanyId()));
    }

    if (this.isAdmin() && this.overrideTotalAmount() !== null && this.overrideTotalAmount()! >= 0) {
      formData.append('overrideTotalAmount', String(this.overrideTotalAmount()));
    }

    const notes = this.orderNotes().trim();
    if (notes) {
      formData.append('notes', notes);
    }

    this.creatingOrder.set(true);
    this.error.set('');
    this.orderSuccess.set('');

    this.http.post<{ message: string; orderNo: string }>(`${this.apiUrl}/orders/dxf`, formData).subscribe({
      next: (res) => {
        this.creatingOrder.set(false);
        this.orderSuccess.set(res.message);
        this.orderNotes.set('');
      },
      error: (err) => {
        this.creatingOrder.set(false);
        this.error.set(err?.error?.message || 'Sipariş oluşturulurken hata oluştu.');
      }
    });
  }
}