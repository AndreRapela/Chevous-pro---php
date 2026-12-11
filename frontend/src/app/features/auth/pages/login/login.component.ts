import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { ApiClientError } from '../../../../core/models';
import { PasswordVisibilityButtonComponent } from '../../../../shared/components/password-visibility-button/password-visibility-button.component';
import { AuthShellComponent } from '../../layout/auth-shell.component';
import { environment } from '../../../../../environments/environment';

@Component({
  selector: 'cvp-login',
  standalone: true,
  imports: [AuthShellComponent, PasswordVisibilityButtonComponent, ReactiveFormsModule, RouterLink],
  template: `
    <cvp-auth-shell
      variant="login"
      eyebrow="Bem-vindo de volta"
      heroTitle="Sua casa e seus serviços em um só lugar."
      heroDescription="Acompanhe reservas, converse com profissionais e organize seus serviços com tranquilidade."
      imageSrc="/images/eletricista-login-v1-640.webp"
      imageSrcset="/images/eletricista-login-v1-640.webp 640w, /images/eletricista-login-v1-1280.webp 1280w"
      imageAlt="Eletricista residencial sorrindo com alicate e multímetro"
    >
      <a class="back-link" routerLink="/"><span aria-hidden="true">←</span> Voltar ao início</a>
      <h2>Entrar</h2>
      <p class="muted">Use seu e-mail e senha para continuar.</p>
      @if (error()) {
        <div class="alert alert-error" role="alert"><strong>Não foi possível entrar.</strong><span>{{ error() }}</span></div>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label>
          E-mail
          <input type="email" formControlName="email" autocomplete="email" inputmode="email" autocapitalize="none" spellcheck="false" [attr.aria-invalid]="invalid('email')">
          @if (invalid('email')) { <small class="field-error">Informe um e-mail válido.</small> }
        </label>
        <div class="login-password">
          <label for="login-password">Senha</label>
          <div class="password-input">
            <input id="login-password" [type]="passwordVisible() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" [attr.aria-invalid]="invalid('password')">
            <cvp-password-visibility-button fieldId="login-password" [visible]="passwordVisible()" (toggled)="togglePasswordVisibility()" />
          </div>
          @if (invalid('password')) { <small class="field-error">A senha é obrigatória.</small> }
          <a class="password-recovery-link" routerLink="/recuperar-senha" [state]="{ recoveryEmail: form.controls.email.value.trim() }"
            (mousedown)="$event.preventDefault()">Esqueci minha senha</a>
        </div>
        <button class="btn btn-primary btn-block" type="submit" [disabled]="auth.busy()">{{ auth.busy() ? 'Entrando...' : 'Entrar' }}</button>
      </form>
      @if (demoAccounts) {
        <div class="auth-divider"><span>ou acesse a demonstração</span></div>
        <div class="demo-accounts" aria-label="Contas de demonstração">
          <button type="button" [disabled]="auth.busy()" (click)="useDemo('customer')"><strong>Cliente</strong><span data-cvp-no-localize>{{ demoAccounts.customer[0] }}</span></button>
          <button type="button" [disabled]="auth.busy()" (click)="useDemo('provider')"><strong>Profissional</strong><span data-cvp-no-localize>{{ demoAccounts.provider[0] }}</span></button>
          <button type="button" [disabled]="auth.busy()" (click)="useDemo('admin')"><strong>Admin</strong><span data-cvp-no-localize>{{ demoAccounts.admin[0] }}</span></button>
        </div>
      } @else if (demoPortalPath; as path) {
        <div class="auth-divider"><span>ou acesse a demonstração</span></div>
        <div class="demo-role-shortcuts" role="group" aria-label="Contas de demonstração">
          <a class="btn btn-secondary" [href]="path + '?perfil=customer'">Cliente</a>
          <a class="btn btn-secondary" [href]="path + '?perfil=provider'">Profissional</a>
          <a class="btn btn-secondary" [href]="path + '?perfil=admin'">Admin</a>
        </div>
      }
      <div class="login-registration">
        <p>Ainda não tem conta?</p>
        <a class="btn btn-secondary btn-block" routerLink="/cadastro">Crie sua conta</a>
      </div>
    </cvp-auth-shell>
  `,
  styles: `
    .login-password { display: grid; gap: .45rem; }
    .login-password .password-input input { padding-inline-end: 3.25rem; }
    .password-recovery-link { justify-self: end; color: var(--brand-700); font-size: .875rem; font-weight: 750; }
    .password-recovery-link:hover { text-decoration: underline; }
    .demo-role-shortcuts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4rem; }
    .demo-role-shortcuts .btn { min-height: 2.75rem; padding: .4rem .25rem; font-size: .82rem; text-align: center; overflow-wrap: anywhere; }
    .login-registration { display: grid; gap: .5rem; margin-top: 1rem; text-align: center; }
    .login-registration p { margin: 0; font-size: .875rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly error = signal('');
  readonly passwordVisible = signal(false);
  readonly demoAccounts = environment.demoAccounts;
  readonly demoPortalPath = environment.demoPortalPath;
  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required]
  });

  constructor() {
    if (environment.hostedDemo) {
      afterNextRender(() => {
        const role = this.route.snapshot.queryParamMap.get('perfil');
        if (role === 'customer' || role === 'provider' || role === 'admin') this.useDemo(role);
      });
    }
  }

  invalid(name: 'email' | 'password'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  togglePasswordVisibility(): void { this.passwordVisible.update((visible) => !visible); }

  submit(): void {
    if (this.auth.busy()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.error.set('');
    const { email, password } = this.form.getRawValue();
    const address = email.trim().toLocaleLowerCase('pt-BR');
    const verify = (verificationEmail: string) =>
      void this.router.navigate(['/verificar-email'], { state: { verificationEmail } });
    this.auth.login({ email: address, password }).subscribe({
      next: (user) => {
        if (user.emailVerified !== true) {
          verify(user.email);
          return;
        }
        const requested = this.route.snapshot.queryParamMap.get('returnUrl');
        const landingPage = user.role === 'admin' ? this.auth.homeFor(user) : '/';
        const target = requested?.startsWith('/') && !requested.startsWith('//') ? requested : landingPage;
        void this.router.navigateByUrl(target);
      },
      error: (failure: ApiClientError) => {
        if (failure.code === 'EMAIL_VERIFICATION_REQUIRED') {
          verify(address);
          return;
        }
        this.error.set(failure.message);
      }
    });
  }

  useDemo(role: 'customer' | 'provider' | 'admin'): void {
    const credentials = this.demoAccounts?.[role];
    if (!credentials) return;
    const [email, password] = credentials;
    this.form.patchValue({ email, password });
    this.submit();
  }
}
