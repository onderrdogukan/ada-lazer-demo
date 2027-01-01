import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

export interface MaterialPriceRule {
  id?: number;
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
  imports: [CommonModule, FormsModule],
  templateUrl: './material-price-rules.html',
  styleUrl: './material-price-rules.scss'
})
export class MaterialPriceRules implements OnInit {
  private http = inject(HttpClient);
  private readonly apiUrl = 'https://adalazermetal.onrender.com/api/materialpricerules';
  
  rules = signal<MaterialPriceRule[]>([]);
  loading = signal(false);
  saving = signal(false);
  message = signal('');
  error = signal('');
  editingId = signal<number | null>(null);

  form: MaterialPriceRule = this.emptyForm();

  ngOnInit(): void {
    this.loadRules();
  }

  emptyForm(): MaterialPriceRule {
    return {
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
  }

  loadRules(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<MaterialPriceRule[]>(this.apiUrl).subscribe({
      next: (data) => {
        this.rules.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Fiyat kuralları yüklenemedi.');
        this.loading.set(false);
      }
    });
  }

  save(): void {
    this.message.set('');
    this.error.set('');

    if (!this.form.materialName.trim()) {
      this.error.set('Malzeme adı zorunludur.');
      return;
    }
    if (this.form.thicknessMm <= 0 || this.form.density <= 0) {
      this.error.set('Kalınlık ve yoğunluk 0\'dan büyük olmalıdır.');
      return;
    }
    if (
      this.form.materialPricePerKg < 0 ||
      this.form.cuttingPricePerMeter < 0 ||
      this.form.piercingPrice < 0 ||
      this.form.scrapFactorPercent < 0 ||
      this.form.minSetupFee < 0
    ) {
      this.error.set('Fiyat ve fire alanları negatif olamaz.');
      return;
    }

    this.saving.set(true);
    const id = this.editingId();
    const request$ = id
      ? this.http.put<{ message: string }>(`${this.apiUrl}/${id}`, this.form)
      : this.http.post<{ message: string }>(this.apiUrl, this.form);

    request$.subscribe({
      next: (res) => {
        this.message.set(res.message || 'Kaydedildi.');
        this.saving.set(false);
        this.resetForm();
        this.loadRules();
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Kayıt sırasında hata oluştu.');
        this.saving.set(false);
      }
    });
  }

  edit(rule: MaterialPriceRule): void {
    this.editingId.set(rule.id ?? null);
    this.form = { ...rule };
    this.message.set('');
    this.error.set('');
  }

  delete(rule: MaterialPriceRule): void {
    if (!rule.id) return;
    if (!confirm(`${rule.materialName} (${rule.thicknessMm} mm) kuralı silinsin mi?`)) return;

    this.http.delete<{ message: string }>(`${this.apiUrl}/${rule.id}`).subscribe({
      next: (res) => {
        this.message.set(res.message || 'Silindi.');
        if (this.editingId() === rule.id) this.resetForm();
        this.loadRules();
      },
      error: (err) => {
        this.error.set(err?.error?.message || 'Silme işlemi başarısız.');
      }
    });
  }

  resetForm(): void {
    this.editingId.set(null);
    this.form = this.emptyForm();
  }
}