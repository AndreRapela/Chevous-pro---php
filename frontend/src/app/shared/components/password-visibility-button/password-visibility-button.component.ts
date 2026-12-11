import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { LocalizationService } from '../../../core/localization/localization.service';

@Component({
  selector: 'cvp-password-visibility-button',
  template: `
    <button type="button" [attr.aria-controls]="fieldId()" [attr.aria-label]="label()" (click)="toggled.emit()">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        @if (visible()) {
          <path d="M2.5 12c2.5-3.7 5.8-5.6 9.5-5.6s7 1.9 9.5 5.6c-2.5 3.7-5.8 5.6-9.5 5.6S5 15.7 2.5 12Z" />
          <circle cx="12" cy="12" r="2.6" />
        } @else {
          <path d="M3.75 10.5c2.05 2.8 5.05 4.25 8.25 4.25s6.2-1.45 8.25-4.25" />
          <path d="m6.3 13.2-1.4 1.95M12 14.75V17m5.7-3.8 1.4 1.95" />
        }
      </svg>
    </button>
  `,
  styles: `
    :host { position: absolute; top: 50%; inset-inline-end: .2rem; transform: translateY(-50%); }
    button {
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      padding: 0;
      border: 0;
      border-radius: .4rem;
      color: var(--brand-800);
      background: transparent;
    }
    button:hover { color: var(--brand-900); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PasswordVisibilityButtonComponent {
  private readonly localization = inject(LocalizationService);
  readonly fieldId = input.required<string>();
  readonly visible = input.required<boolean>();
  readonly confirmation = input(false);
  readonly toggled = output<void>();
  protected readonly label = computed(() => {
    const [show, hide] = this.confirmation()
      ? ['Mostrar confirmação de senha', 'Ocultar confirmação de senha']
      : ['Mostrar senha', 'Ocultar senha'];
    return this.localization.translate(this.visible() ? hide : show);
  });
}
