import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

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
  imports: [CommonModule, FormsModule],
  templateUrl: './quote.html',
  styleUrl: './quote.scss'
})
export class Quote implements OnInit {
  private http = inject(HttpClient);
  private readonly apiUrl = 'https://adalazermetal.onrender.com/api';

  rules = signal<MaterialPriceRule[]>([]);
  selectedFile = signal<File | null>(null);
  materialPriceRuleId = signal<number | null>(null);
  quantity = signal<number>(1);
  isFason = signal<boolean>(false);

  loadingRules = signal(false);
  calculating = signal(false);
  error = signal('');
  result = signal<QuoteEstimateResponse | null>(null);

  ngOnInit(): void {
    this.loadRules();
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

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.error.set('');
    this.result.set(null);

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
    this.result.set(null);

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

    const formData = new FormData();
    formData.append('file', file);
    formData.append('materialPriceRuleId', String(ruleId));
    formData.append('quantity', String(qty));
    formData.append('isFason', String(this.isFason()));

    this.calculating.set(true);
    this.http.post<QuoteEstimateResponse>(`${this.apiUrl}/quote/estimate`, formData).subscribe({
      next: (res) => {
        this.result.set(res);
        this.calculating.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Hesaplama sırasında hata oluştu.');
        this.calculating.set(false);
      }
    });
  }
}