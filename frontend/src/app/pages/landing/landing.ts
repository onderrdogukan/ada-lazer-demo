import { Component, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
    selector: 'app-landing',
    standalone: true,
    imports: [RouterLink],
    templateUrl: './landing.html',
    styleUrl: './landing.scss'
})
export class Landing {
    private auth = inject(AuthService);
    private platformId = inject(PLATFORM_ID);

    isLoggedIn = signal(false);
    isDark = signal(true);
    mobileMenuOpen = signal(false);

    constructor() {
        if (isPlatformBrowser(this.platformId)) {
            this.isLoggedIn.set(this.auth.isLoggedIn());
            const savedTheme = localStorage.getItem('landing-theme');
            if (savedTheme === 'light') {
                this.isDark.set(false);
            }

            // Hash varsa (ör: /#iletisim) önce o bölüme kaydır, sonra URL'yi temizle
            const hash = window.location.hash;
            if (hash) {
                const targetId = hash.substring(1);
                setTimeout(() => {
                    const el = document.getElementById(targetId);
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                    window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }, 100);
            }
        }
    }

    toggleTheme(): void {
        const next = !this.isDark();
        this.isDark.set(next);
        if (isPlatformBrowser(this.platformId)) {
            localStorage.setItem('landing-theme', next ? 'dark' : 'light');
        }
    }

    scrollTo(event: Event, id: string): void {
        event.preventDefault();
        const el = document.getElementById(id);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }
}