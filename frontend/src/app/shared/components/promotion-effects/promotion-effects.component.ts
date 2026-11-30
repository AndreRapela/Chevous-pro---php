import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { PromotionEffects } from '../../../core/models';

@Component({
  selector: 'cvp-promotion-effects',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    @let design = effects();
    @if (design.band.enabled) {
      <span class="promotion-effect-band" [style.--band-width]="design.band.width + '%'"
        [style.--band-color]="design.band.color" [style.opacity]="design.band.opacity / 100"></span>
    }
    @if (design.circle.enabled) {
      <span class="promotion-effect-circle" [style.background-color]="design.circle.color"
        [style.left.%]="design.circle.x" [style.top.%]="design.circle.y" [style.height.%]="design.circle.size"></span>
    }
  `,
  styles: `
    :host { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
    .promotion-effect-band {
      position: absolute;
      inset: 0;
      background: linear-gradient(108deg, var(--band-color), color-mix(in srgb, var(--band-color) 72%, white));
      clip-path: polygon(
        calc(100% - var(--band-width) + 5%) 0, 100% 0,
        100% 100%, calc(100% - var(--band-width) - 5%) 100%
      );
    }
    .promotion-effect-circle {
      position: absolute;
      display: block;
      aspect-ratio: 1;
      border-radius: 50%;
      transform: translate(-50%, -50%);
    }
  `
})
export class PromotionEffectsComponent {
  readonly effects = input.required<PromotionEffects>();
}
