import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Promotion } from '../../../core/models';
import { LocalizedCatalogTextPipe } from '../../localization/localized-format.pipe';
import { DEFAULT_MEDIA_FRAME, promotionLinksAt } from '../../utils/promotion-media.util';
import { PromotionEffectsComponent } from '../promotion-effects/promotion-effects.component';
import { PromotionMediaComponent } from '../promotion-media/promotion-media.component';

@Component({
  selector: 'cvp-home-promotion-banner',
  standalone: true,
  imports: [LocalizedCatalogTextPipe, PromotionEffectsComponent, PromotionMediaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './home-promotion-banner.component.scss',
  template: `
    @let offer = campaign();
    @let mediaFrame = frame();
    <article class="home-discount-banner" [class.has-custom-effects]="!!offer.effects"
      [class.has-media-background]="!!offer.imageUrl && mediaFrame?.layout === 'background'"
      [style.--promo-bg]="offer.backgroundColor" [style.--promo-text]="offer.textColor">
      @if (offer.effects; as effects) { <cvp-promotion-effects [effects]="effects" /> }
      <div class="home-discount-copy">
        @if (offer.badgeText) { <span class="home-discount-pill" data-cvp-no-localize>{{ offer.badgeText | appCatalogText }}</span> }
        <h3 data-cvp-no-localize>{{ offer.title | appCatalogText }}</h3>
        @if (offer.subtitle) { <p data-cvp-no-localize>{{ offer.subtitle | appCatalogText }}</p> }
        @if (offer.buttonPlacement !== 'below') {
          <a class="btn home-discount-cta" [attr.href]="preview() ? null : offer.ctaUrl" data-cvp-no-localize>{{ offer.ctaLabel | appCatalogText }} <span aria-hidden="true">→</span></a>
        }
        @if (insideLinks().length) {
          <nav class="campaign-links-inside" aria-label="Mais links da campanha">
            @for (link of insideLinks(); track $index) {
              <a [attr.href]="preview() ? null : link.url" data-cvp-no-localize>{{ link.label | appCatalogText }}</a>
            }
          </nav>
        }
      </div>
      <div class="home-discount-art" [class.home-discount-art-framed]="!!mediaFrame"
        [class.home-discount-art-laundry]="!mediaFrame && offer.imageUrl === '/images/promo-laundry-discount-v1.webp'">
        @if (offer.imageUrl; as artwork) {
          @if (mediaFrame) {
            <cvp-promotion-media [src]="artwork" [frame]="mediaFrame" [mediaType]="offer.mediaType ?? 'image'"
              [posterUrl]="posterUrl()" [preview]="preview()"
              [label]="offer.mediaType === 'video' ? 'Vídeo da campanha' : (preview() ? 'Prévia da imagem da campanha' : '')" />
          } @else {
            <img [src]="artwork" [alt]="preview() ? 'Prévia da imagem da campanha' : ''" [attr.loading]="preview() ? null : 'lazy'" decoding="async">
          }
        }
      </div>
    </article>
    @if (offer.buttonPlacement === 'below' || offer.buttonPlacement === 'both') {
      <div class="home-promotion-actions">
        <a class="btn btn-primary" [attr.href]="preview() ? null : offer.ctaUrl" data-cvp-no-localize>{{ offer.ctaLabel | appCatalogText }} <span aria-hidden="true">→</span></a>
      </div>
    }
    @if (outsideLinks().length) {
      <nav class="home-promotion-links" aria-label="Links abaixo da campanha">
        @for (link of outsideLinks(); track $index) {
          <a [attr.href]="preview() ? null : link.url" data-cvp-no-localize>{{ link.label | appCatalogText }}</a>
        }
      </nav>
    }
    @if (offer.termsText) { <p class="home-discount-terms" data-cvp-no-localize>{{ offer.termsText | appCatalogText }}</p> }
  `
})
export class HomePromotionBannerComponent {
  readonly campaign = input.required<Omit<Promotion, 'id'>>();
  readonly preview = input(false);
  readonly posterUrl = input<string | null>();
  protected readonly frame = computed(() => {
    const { mediaFrame, mediaType } = this.campaign();
    return mediaFrame ?? (mediaType === 'video' ? DEFAULT_MEDIA_FRAME : null);
  });
  protected readonly insideLinks = computed(() => promotionLinksAt(this.campaign().secondaryLinks, 'banner'));
  protected readonly outsideLinks = computed(() => promotionLinksAt(this.campaign().secondaryLinks, 'below'));
}
