import { environment } from '../../../environments/environment';
import { Component, OnInit, inject, signal, computed, HostListener, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { NgSelectModule } from '@ng-select/ng-select';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-companies',
  standalone: true,
  imports: [CommonModule, FormsModule, NgSelectModule],
  templateUrl: './companies.html',
  styleUrl: './companies.scss'
})
export class Companies implements OnInit {
  private http = inject(HttpClient);
  private confirmService = inject(ConfirmService);
  private readonly apiUrl = environment.apiUrl;
  private readonly geoApiUrl = '/turkiye-api';
  private platformId = inject(PLATFORM_ID);


  companies = signal<any[]>([]);
  loading = signal(false);
  saving = signal(false);
  isModalOpen = signal(false);
  editingId = signal<number | null>(null);
  message = signal('');
  error = signal('');
  modalError = signal('');
  selectedCompanyInfo = signal<any | null>(null);

  // Admin Şifre Sıfırlama
  resettingPassword = signal(false);
  tempPasswordModal = signal<{ username: string; companyName: string; tempPassword: string } | null>(null);
  copiedTempPassword = signal(false);

  searchQuery = signal('');

  // İl / İlçe / Mahalle listeleri
  provinces = signal<any[]>([]);
  districts = signal<any[]>([]);
  neighborhoods = signal<any[]>([]);

  selectedProvinceId = signal<number | null>(null);
  selectedDistrictId = signal<number | null>(null);
  selectedNeighborhood = signal<string | null>(null);
  addressDetail = signal<string>('');

  form = {
    name: '',
    taxNumber: '',
    phone: '+90 ',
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
      (c.city ?? '').toLowerCase().includes(q) ||
      (c.district ?? '').toLowerCase().includes(q) ||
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
    if (isPlatformBrowser(this.platformId)) {
      this.loadCompanies();
      this.loadProvinces();
    }
  }

  // ===== TELEFON FORMATLAMA (+90 555 555 55 55) =====
  formatPhone(raw: string | null | undefined): string {
    if (!raw) return '-';
    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('90')) digits = digits.slice(2);
    else if (digits.startsWith('0')) digits = digits.slice(1);
    digits = digits.slice(0, 10);

    if (!digits) return '+90 ';

    let formatted = '+90';
    if (digits.length > 0) formatted += ' ' + digits.slice(0, 3);
    if (digits.length > 3) formatted += ' ' + digits.slice(3, 6);
    if (digits.length > 6) formatted += ' ' + digits.slice(6, 8);
    if (digits.length > 8) formatted += ' ' + digits.slice(8, 10);
    return formatted;
  }

  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const formatted = this.formatPhone(input.value);
    this.form.phone = formatted;
    input.value = formatted;
  }

  // ===== ADRES GÖSTERİM YARDIMCISI =====
  formatFullAddress(c: any): string {
    const geo = [c?.city, c?.district, c?.neighborhood].filter(Boolean).join(' / ');
    const detail = c?.addressDetail?.trim();
    if (geo && detail) return `${geo}, ${detail}`;
    return geo || detail || '-';
  }

  // ===== İL / İLÇE / MAHALLE API =====
  async loadProvinces(): Promise<void> {
    try {
      const response = await fetch(`${this.geoApiUrl}/provinces?fields=id,name`);
      if (!response.ok) throw new Error('İller alınamadı');
      const res = await response.json();
      const list = (res?.data ?? []).sort((a: any, b: any) =>
        a.name.localeCompare(b.name, 'tr')
      );
      this.provinces.set(list);
    } catch (err) {
      console.error('İl yükleme hatası:', err);
    }
  }

  async onProvinceChange(provinceId: string | number | null): Promise<void> {
    const id = provinceId ? Number(provinceId) : null;
    this.selectedProvinceId.set(id);
    this.selectedDistrictId.set(null);
    this.selectedNeighborhood.set(null);
    this.districts.set([]);
    this.neighborhoods.set([]);

    if (!id) return;

    try {
      const response = await fetch(`${this.geoApiUrl}/provinces/${id}`);
      if (!response.ok) throw new Error('İlçeler alınamadı');
      const res = await response.json();
      const list = (res?.data?.districts ?? []).sort((a: any, b: any) =>
        a.name.localeCompare(b.name, 'tr')
      );
      this.districts.set(list);
    } catch (err) {
      console.error('İlçe yükleme hatası:', err);
    }
  }

  async onDistrictChange(districtId: string | number | null): Promise<void> {
    const id = districtId ? Number(districtId) : null;
    this.selectedDistrictId.set(id);
    this.selectedNeighborhood.set(null);
    this.neighborhoods.set([]);

    if (!id) return;

    try {
      const response = await fetch(`${this.geoApiUrl}/districts/${id}`);
      if (!response.ok) throw new Error('Mahalleler alınamadı');
      const res = await response.json();
      const list = (res?.data?.neighborhoods ?? []).sort((a: any, b: any) =>
        a.name.localeCompare(b.name, 'tr')
      );
      this.neighborhoods.set(list);
    } catch (err) {
      console.error('Mahalle yükleme hatası:', err);
    }
  }

  // ===== FİRMA CRUD =====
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
      phone: '+90 ',
      username: '',
      password: ''
    };
    this.selectedProvinceId.set(null);
    this.selectedDistrictId.set(null);
    this.selectedNeighborhood.set(null);
    this.addressDetail.set('');
    this.districts.set([]);
    this.neighborhoods.set([]);
    this.modalError.set('');
    this.isModalOpen.set(true);
  }

  async openEditModal(c: any): Promise<void> {
    this.editingId.set(c.id);
    this.form = {
      name: c.name ?? '',
      taxNumber: c.taxNumber ?? '',
      phone: c.phone ? this.formatPhone(c.phone) : '+90 ',
      username: c.users?.[0]?.username ?? '',
      password: ''
    };

    this.selectedProvinceId.set(null);
    this.selectedDistrictId.set(null);
    this.selectedNeighborhood.set(null);
    this.districts.set([]);
    this.neighborhoods.set([]);
    this.addressDetail.set(c.addressDetail ?? '');
    this.modalError.set('');
    this.isModalOpen.set(true);

    if (c.city) {
      const province = this.provinces().find(p => p.name === c.city);
      if (province) {
        await this.onProvinceChange(province.id);
        if (c.district) {
          const district = this.districts().find(d => d.name === c.district);
          if (district) {
            await this.onDistrictChange(district.id);
            if (c.neighborhood) {
              this.selectedNeighborhood.set(c.neighborhood);
            }
          }
        }
      }
    }
  }

  closeModal(): void {
    this.isModalOpen.set(false);
    this.editingId.set(null);
    this.modalError.set('');
  }

  openInfoModal(c: any): void {
    this.selectedCompanyInfo.set(c);
  }

  closeInfoModal(): void {
    this.selectedCompanyInfo.set(null);
  }

  editFromInfoModal(c: any): void {
    this.closeInfoModal();
    this.openEditModal(c);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.tempPasswordModal()) {
      this.closeTempPasswordModal();
      return;
    }
    if (this.selectedCompanyInfo()) {
      this.closeInfoModal();
      return;
    }
    if (this.isModalOpen()) this.closeModal();
  }

  // ===== ADMIN ŞİFRE SIFIRLAMA =====
  async resetUserPassword(c: any): Promise<void> {
    const user = c?.users?.[0];
    if (!user?.id) {
      this.error.set('Bu firmaya bağlı bir kullanıcı hesabı bulunamadı.');
      return;
    }

    const ok = await this.confirmService.confirm({
      title: 'Şifre Sıfırla',
      message: `${c.name} (${user.username}) hesabının şifresi sıfırlanacak ve açık oturumları sonlandırılacak. Devam edilsin mi?`,
      confirmText: 'Evet, Sıfırla',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

    this.resettingPassword.set(true);
    this.error.set('');
    this.message.set('');

    this.http.post<any>(`${this.apiUrl}/auth/admin/users/${user.id}/reset-password`, {}).subscribe({
      next: (res) => {
        this.resettingPassword.set(false);
        this.copiedTempPassword.set(false);
        this.closeInfoModal();
        this.tempPasswordModal.set({
          companyName: c.name,
          username: user.username,
          tempPassword: res.temporaryPassword || res.tempPassword || ''
        });
      },
      error: (err) => {
        this.resettingPassword.set(false);
        this.error.set(err.error?.message || 'Şifre sıfırlanırken bir hata oluştu.');
      }
    });
  }

  copyTempPassword(pwd: string): void {
    if (!pwd) return;
    navigator.clipboard.writeText(pwd).then(() => {
      this.copiedTempPassword.set(true);
      setTimeout(() => this.copiedTempPassword.set(false), 2000);
    });
  }

  closeTempPasswordModal(): void {
    this.tempPasswordModal.set(null);
    this.copiedTempPassword.set(false);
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

    const phoneDigits = this.form.phone.replace(/\D/g, '');
    if (phoneDigits.length !== 12) {
      this.modalError.set('Lütfen geçerli bir telefon numarası giriniz (+90 5XX XXX XX XX).');
      return;
    }

    const phoneClean = this.form.phone.trim();
    const cityName = this.provinces().find(p => p.id === this.selectedProvinceId())?.name ?? null;
    const districtName = this.districts().find(d => d.id === this.selectedDistrictId())?.name ?? null;
    const neighborhoodName = this.selectedNeighborhood() || null;
    const detailClean = this.addressDetail().trim() || null;

    this.saving.set(true);
    this.modalError.set('');
    this.message.set('');

    const payload = {
      name: this.form.name.trim(),
      taxNumber: this.form.taxNumber.trim() || null,
      phone: phoneClean,
      city: cityName,
      district: districtName,
      neighborhood: neighborhoodName,
      addressDetail: detailClean
    };

    const req$ = id
      ? this.http.put<any>(`${this.apiUrl}/companies/${id}`, payload)
      : this.http.post<any>(`${this.apiUrl}/companies`, {
        ...payload,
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

  async deleteCompany(id: number): Promise<void> {
    if (!id) return;

    const ok = await this.confirmService.confirm({
      title: 'Firmayı Sil',
      message: 'Bu firmayı ve bağlı kullanıcı hesabını silmek istediğinize emin misiniz?',
      confirmText: 'Evet, Sil',
      cancelText: 'İptal',
      danger: true
    });
    if (!ok) return;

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