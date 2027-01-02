import { environment } from '../../environments/environment';
import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap } from 'rxjs/operators';
import { Observable } from 'rxjs';

export interface AuthUser {
  id?: number;
  username: string;
  role: string;
  companyId: number | null;
  companyName?: string | null;
  mustChangePassword: boolean;
}

export interface LoginResponse {
  token: string;
  username?: string;
  role?: string;
  companyId?: number | null;
  mustChangePassword?: boolean;
  user?: {
    id: number;
    username: string;
    role: string;
    companyId: number | null;
    companyName?: string | null;
    mustChangePassword: boolean;
  };
}

export interface ChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export interface AdminResetPasswordResponse {
  userId: number;
  temporaryPassword: string;
  mustChangePassword: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private platformId = inject(PLATFORM_ID);

  private readonly apiUrl = environment.apiUrl;
  private readonly tokenKey = 'alm_token';
  private readonly userKey = 'alm_user';

  login(username: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.apiUrl}/auth/login`, { username, password }).pipe(
      tap((res) => {
        if (isPlatformBrowser(this.platformId) && res.token) {
          localStorage.setItem(this.tokenKey, res.token);

          let role = res.user?.role || res.role || 'Customer';
          try {
            const payload = JSON.parse(atob(res.token.split('.')[1]));
            role =
              payload['role'] ||
              payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ||
              role;
          } catch { }

          const authUser: AuthUser = {
            id: res.user?.id,
            username: res.user?.username ?? res.username ?? username,
            role,
            companyId: res.user?.companyId ?? res.companyId ?? null,
            companyName: res.user?.companyName ?? null,
            mustChangePassword: res.user?.mustChangePassword ?? res.mustChangePassword ?? false
          };

          localStorage.setItem(this.userKey, JSON.stringify(authUser));
        }
      })
    );
  }

  changePassword(payload: ChangePasswordPayload): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.apiUrl}/auth/change-password`, payload);
  }

  resetUserPassword(userId: number, temporaryPassword?: string | null): Observable<AdminResetPasswordResponse> {
    return this.http.post<AdminResetPasswordResponse>(
      `${this.apiUrl}/auth/admin/users/${userId}/reset-password`,
      { temporaryPassword: temporaryPassword || null }
    );
  }

  logout(): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem(this.tokenKey);
      localStorage.removeItem(this.userKey);
    }
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    return localStorage.getItem(this.tokenKey);
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  getUser(): AuthUser | null {
    if (!isPlatformBrowser(this.platformId)) return null;
    const raw = localStorage.getItem(this.userKey);
    return raw ? JSON.parse(raw) : null;
  }

  isAdmin(): boolean {
    return this.getUser()?.role === 'Admin';
  }

  mustChangePassword(): boolean {
    return this.getUser()?.mustChangePassword === true;
  }
}