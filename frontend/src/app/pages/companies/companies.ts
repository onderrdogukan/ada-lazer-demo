import { Component, OnInit, inject, signal, computed, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-companies',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './companies.html',
  styleUrl: './companies.scss'
})
export class Companies implements OnInit {
  private http = inject(HttpClient);
  private readonly apiUrl = 'http://localhost:5078/api';

  companies = signal<any[]>([]);
  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  editingId = signal<number | null>(null);
  message = signal('');
  error = signal('');
  modalError = signal('');

  searchQuery = signal('');

  form = {
    name: '',
    taxNumber: '',
    phone: '',
    address: '',
    username: '',
    password: ''
  };

  totalCount = computed(() => this.companies().length);

  filteredCompanies = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.companies().filter(c =>
      !q ||
      (c.name ?? '').toLowerCase().includes(q) ||
      (c.taxNumber ?? '').toLowerCase().includes(q) ||
      (c.phone ?? '').toLowerCase().includes(q) ||
      (c.users ?? []).some((u: any) => (u.username ?? '').toLowerCase().includes(q))
    );
  });

  get previewText(): string {
    const name = this.form.name?.trim() || 'Firma Adı';
    if (this.editingId()) return name;
    const user = this.form.username?.trim() || 'kullanici';
    return `${name} (Hesap: ${user})`;
  }

  ngOnInit(): void {
    this.loadCompanies();
  }

  loadCompanies(): void {
    this.loading.set(true);
    this.error.set('');
    this.http.get<any[]>(`${this.apiUrl}/companies`).subscribe({
      next: (data) => {
        this.companies.set(data ?? []);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err.error?.message || 'Firmalar yüklenemedi.');
      }
    });
  }

  openModal(): void {
    this.editingId.set(null);
    this.form = {
      name: '',
      taxNumber: '',
      phone: '',
      address: '',
      username: '',
      password: ''
    };
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  openEditModal(c: any): void {
    this.editingId.set(c.id);
    this.form = {
      name: c.name ?? '',
      taxNumber: c.taxNumber ?? '',
      phone: c.phone ?? '',
      address: c.address ?? '',
      username: c.users?.[0]?.username ?? '',
      password: ''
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
    if (this.isModalOpen()) this.closeModal();
  }

  saveCompany(): void {
    const id = this.editingId();
    if (!this.form.name.trim()) {
      this.modalError.set('Firma adı boş olamaz.');
      return;
    }

    if (!id) {
      if (!this.form.username.trim()) {
        this.modalError.set('Kullanıcı adı boş olamaz.');
        return;
      }
      if (!this.form.password || this.form.password.length < 4) {
        this.modalError.set('Şifre en az 4 karakter olmalıdır.');
        return;
      }
    }

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const req$ = id
      ? this.http.put<any>(`${this.apiUrl}/companies/${id}`, {
          name: this.form.name.trim(),
          taxNumber: this.form.taxNumber.trim() || null,
          phone: this.form.phone.trim() || null,
          address: this.form.address.trim() || null
        })
      : this.http.post<any>(`${this.apiUrl}/companies`, {
          name: this.form.name.trim(),
          taxNumber: this.form.taxNumber.trim() || null,
          phone: this.form.phone.trim() || null,
          address: this.form.address.trim() || null,
          username: this.form.username.trim(),
          password: this.form.password
        });

    req$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeModal();
        this.message.set(id ? 'Firma bilgileri güncellendi.' : 'Firma ve giriş hesabı oluşturuldu.');
        this.loadCompanies();
      },
      error: (err) => {
        this.saving.set(false);
        this.modalError.set(err.error?.message || err.error?.title || 'İşlem sırasında hata oluştu.');
      }
    });
  }

  deleteCompany(id: number): void {
    if (!confirm('Bu firmayı ve bağlı kullanıcı hesabını silmek istediğinize emin misiniz?')) return;

    this.http.delete(`${this.apiUrl}/companies/${id}`).subscribe({
      next: () => {
        this.message.set('Firma silindi.');
        this.loadCompanies();
      },
      error: (err) => {
        this.error.set(err.error?.message || 'Firma silinemedi.');
      }
    });
  }
}