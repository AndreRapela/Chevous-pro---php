import { ChangeDetectionStrategy, Component, model } from '@angular/core';
import type { PromotionEffects } from '../../../../core/models';

@Component({
  selector: 'cvp-campaign-effects-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="admin-media-field">
      <summary>Efeitos do banner</summary>
      <div class="effect-options">
        <label class="toggle-line">
          <input type="checkbox" [checked]="effects().circle.enabled"
            (change)="updateCircle('enabled', $any($event.target).checked)">
          Mostrar círculo
        </label>
        @if (effects().circle.enabled) {
          <label>Cor do círculo
            <input type="color" [value]="effects().circle.color" (input)="updateCircle('color', $any($event.target).value)">
          </label>
          @for (range of circleRanges; track range.field) {
            <label class="effect-range">
              <span>{{ range.label }}</span>
              <span class="effect-value" aria-hidden="true">{{ effects().circle[range.field] }}%</span>
              <input type="range" [min]="range.min" [max]="range.max" [value]="effects().circle[range.field]"
                (input)="updateCircle(range.field, $any($event.target).valueAsNumber)">
            </label>
          }
        }
      </div>
      <div class="effect-options">
        <label class="toggle-line">
          <input type="checkbox" [checked]="effects().band.enabled"
            (change)="updateBand('enabled', $any($event.target).checked)">
          Mostrar faixa diagonal
        </label>
        @if (effects().band.enabled) {
          <label>Cor da faixa
            <input type="color" [value]="effects().band.color" (input)="updateBand('color', $any($event.target).value)">
          </label>
          @for (range of bandRanges; track range.field) {
            <label class="effect-range">
              <span>{{ range.label }}</span>
              <span class="effect-value" aria-hidden="true">{{ effects().band[range.field] }}%</span>
              <input type="range" [min]="range.min" [max]="range.max" [value]="effects().band[range.field]"
                (input)="updateBand(range.field, $any($event.target).valueAsNumber)">
            </label>
          }
        }
      </div>
    </details>
  `,
  styles: `
    :host { min-width: 0; }
    summary { min-height: 2.75rem; align-content: center; cursor: pointer; color: var(--ink-900); font-weight: 750; }
    .effect-options { display: grid; gap: .45rem; padding-top: .55rem; border-top: 1px solid var(--ink-200); }
    .effect-options + .effect-options { margin-top: .65rem; }
    .effect-options .effect-range { grid-template-columns: minmax(0, 1fr) auto; align-items: center; }
    .effect-range input { grid-column: 1 / -1; width: 100%; min-height: 2rem; padding: 0; accent-color: var(--brand-700); }
    .effect-value { font-variant-numeric: tabular-nums; }
  `
})
export class CampaignEffectsEditorComponent {
  readonly effects = model.required<PromotionEffects>();
  protected readonly circleRanges = [
    { field: 'size', label: 'Tamanho do círculo', min: 15, max: 120 },
    { field: 'x', label: 'Posição horizontal do círculo', min: 0, max: 100 },
    { field: 'y', label: 'Posição vertical do círculo', min: 0, max: 100 },
  ] as const;
  protected readonly bandRanges = [
    { field: 'width', label: 'Largura da faixa', min: 10, max: 70 },
    { field: 'opacity', label: 'Opacidade da faixa', min: 0, max: 100 },
  ] as const;

  protected updateCircle<K extends keyof PromotionEffects['circle']>(field: K, value: PromotionEffects['circle'][K]): void {
    this.effects.update((effects) => ({ ...effects, circle: { ...effects.circle, [field]: value } }));
  }

  protected updateBand<K extends keyof PromotionEffects['band']>(field: K, value: PromotionEffects['band'][K]): void {
    this.effects.update((effects) => ({ ...effects, band: { ...effects.band, [field]: value } }));
  }
}
