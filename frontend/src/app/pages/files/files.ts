import { environment } from '../../../environments/environment';
import { Component, OnInit, computed, inject, signal, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';
import { AuthService } from '../../services/auth.service';
import { ConfirmService } from '../../services/confirm.service';

export interface AppFileItem {
  id: number;
  companyId: number;
  companyName?: string;
  category: string;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUsername: string;
  uploadedAt: string;
}

export interface CompanyOption {
  id: number;
  name: string;
}

@Component({
  selector: 'app-files',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './files.html',
  styleUrl: './files.scss'
})
export class Files implements OnInit {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private apiUrl = environment.apiUrl;
  private confirmService = inject(ConfirmService);
  private platformId = inject(PLATFORM_ID);


  user = signal(this.auth.getUser());
  isAdmin = computed(() => this.user()?.role === 'Admin');

  files = signal<AppFileItem[]>([]);
  companies = signal<CompanyOption[]>([]);

  loading = signal(false);
  saving = signal(false);
  message = signal('');
  error = signal('');

  searchQuery = signal('');
  filterCompanyId = signal<number | null>(null);
  filterCategory = signal<string | null>(null);

  // Modallar
  isModalOpen = signal(false);
  modalError = signal('');
  selectedFileInfo = signal<AppFileItem | null>(null);

  // Upload Form
  selectedUploadFile: File | null = null;
  uploadForm = {
    companyId: null as number | null,
    category: 'CadDrawing'
  };

  categoryOptions = [
    { value: 'Cad', label: 'CAD / DXF / STEP' },
    { value: 'Pdf', label: 'Teknik Çizim (PDF)' },
    { value: 'Image', label: 'Görsel' },
    { value: 'Other', label: 'Diğer' }
  ];

  totalCount = computed(() => this.files().length);

  filteredFiles = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.filterCategory();
    const compId = this.filterCompanyId();

    return this.files().filter(f => {
      if (compId && f.companyId !== compId) return false;
      if (cat && f.category !== cat) return false;
      if (q) {
        const hay = `${f.originalFileName} ${f.companyName || ''} ${this.getCategoryLabel(f.category)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadFiles();
      if (this.isAdmin()) {
        this.loadCompanies();
      }
    }
  }

  loadCompanies(): void {
    this.http.get<CompanyOption[]>(`${this.apiUrl}/companies`).subscribe({
      next: data => this.companies.set(data),
      error: () => { }
    });
  }

  loadFiles(): void {
    this.loading.set(true);
    this.error.set('');
    let params = new HttpParams();
    if (this.isAdmin() && this.filterCompanyId()) {
      params = params.set('companyId', this.filterCompanyId()!.toString());
    }

    this.http.get<AppFileItem[]>(`${this.apiUrl}/files`, { params }).subscribe({
      next: data => {
        this.files.set(data);
        this.loading.set(false);
      },
      error: err => {
        this.error.set(err?.error?.message || 'Dosyalar yüklenirken hata oluştu.');
        this.loading.set(false);
      }
    });
  }

  openModal(): void {
    this.modalError.set('');
    this.selectedUploadFile = null;
    this.uploadForm = {
      companyId: this.isAdmin() ? null : (this.user()?.companyId ?? null),
      category: 'Cad'
    };
    this.isModalOpen.set(true);
  }

  closeModal(): void {
    this.isModalOpen.set(false);
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedUploadFile = input.files?.[0] || null;
  }

  uploadFile(): void {
    this.modalError.set('');
    if (!this.selectedUploadFile) {
      this.modalError.set('Lütfen yüklenecek bir dosya seçin.');
      return;
    }
    if (this.isAdmin() && !this.uploadForm.companyId) {
      this.modalError.set('Lütfen firma seçiniz.');
      return;
    }

    const formData = new FormData();
    formData.append('file', this.selectedUploadFile);
    formData.append('category', this.uploadForm.category);
    if (this.isAdmin() && this.uploadForm.companyId) {
      formData.append('companyId', this.uploadForm.companyId.toString());
    }

    this.saving.set(true);
    this.http.post(`${this.apiUrl}/files/upload`, formData).subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.showMessage('Dosya başarıyla yüklendi.');
        this.loadFiles();
      },
      error: err => {
        this.saving.set(false);
        this.modalError.set(err?.error?.message || 'Dosya yüklenemedi.');
      }
    });
  }

  downloadFile(f: AppFileItem): void {
    this.http.get(`${this.apiUrl}/files/${f.id}/download`, { responseType: 'blob' }).subscribe({
      next: blob => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = f.originalFileName;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Dosya indirilemedi.')
    });
  }

  async deleteFile(f: AppFileItem): Promise<void> {
    const ok = await this.confirmService.confirm({
      title: 'Dosyayı Sil',
      message: `"${f.originalFileName}" dosyasını silmek istediğinize emin misiniz?`,
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.http.delete(`${this.apiUrl}/files/${f.id}`).subscribe({
      next: () => {
        this.showMessage('Dosya silindi.');
        this.loadFiles();
      },
      error: err => this.error.set(err?.error?.message || 'Dosya silinemedi.')
    });
  }

  canDelete(f: AppFileItem): boolean {
    if (this.isAdmin()) return true;
    const uploader = (f.uploadedByUsername ?? '').trim().toLowerCase();
    const current = (this.user()?.username ?? this.auth.getUser()?.username ?? '').trim().toLowerCase();
    return !!uploader && uploader === current;
  }

  openInfoModal(f: AppFileItem): void {
    this.selectedFileInfo.set(f);
  }

  closeInfoModal(): void {
    this.selectedFileInfo.set(null);
  }

  getCategoryLabel(cat: string): string {
    const found = this.categoryOptions.find(c => c.value.toLowerCase() === (cat || '').toLowerCase());
    return found ? found.label : cat;
  }

  formatBytes(bytes: number): string {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
  }

  private showMessage(msg: string): void {
    this.message.set(msg);
    setTimeout(() => this.message.set(''), 3000);
  }
}