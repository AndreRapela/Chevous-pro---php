import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import type { Promotion } from '../../../../core/models';
import { HomePromotionBannerComponent } from '../../../../shared/components/home-promotion-banner/home-promotion-banner.component';

@Component({
  selector: 'cvp-home-campaign-preview',
  standalone: true,
  imports: [HomePromotionBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="preview-heading">
      <span>Prévia</span>
      <button type="button" class="btn btn-secondary btn-small" (click)="openFullSize()">
        Ver prévia em tamanho real
      </button>
    </div>
    <div #pane class="preview-pane" [style.height.px]="scaledHeight()">
      <div #canvas class="preview-canvas" [style.width.px]="publicWidth()" [style.transform]="'scale(' + scale() + ')'">
        @if (!expanded()) {
          <cvp-home-promotion-banner [campaign]="campaign()" [posterUrl]="posterUrl()" [preview]="true" />
        }
      </div>
    </div>
    <div class="public-width-reference" aria-hidden="true">
      <div #publicContainer class="container"></div>
    </div>
    <dialog #fullSize aria-label="Prévia da página inicial" (close)="expanded.set(false)">
      <div class="full-size-content" [style.width.px]="publicWidth()">
        <div class="preview-heading">
          <span>Prévia da página inicial</span>
          <button type="button" class="btn btn-secondary btn-small" (click)="fullSize.close()">Fechar</button>
        </div>
        @if (expanded()) {
          <cvp-home-promotion-banner [campaign]="campaign()" [posterUrl]="posterUrl()" [preview]="true" />
        }
      </div>
    </dialog>
  `,
  styles: `
    :host { display: grid; min-width: 0; gap: .45rem; }
    .preview-heading { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: .35rem .6rem; }
    .preview-heading > span { color: var(--ink-500); font-size: .72rem; font-weight: 850; letter-spacing: .08em; text-transform: uppercase; }
    .preview-pane { min-width: 0; overflow: clip; overflow-clip-margin: .65rem; }
    .preview-canvas { transform-origin: top left; }
    .public-width-reference { position: fixed; inset: 0 0 auto; visibility: hidden; pointer-events: none; }
    dialog {
      inset: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 1rem 0 2rem;
      border: 0;
      background: var(--page-background);
      color: var(--ink-900);
    }
    .full-size-content { display: grid; gap: .75rem; margin-inline: auto; }
  `
})
export class HomeCampaignPreviewComponent {
  readonly campaign = input.required<Omit<Promotion, 'id'>>();
  readonly posterUrl = input<string | null>();
  protected readonly publicWidth = signal<number | null>(null);
  protected readonly scale = signal(1);
  protected readonly expanded = signal(false);
  private readonly canvasHeight = signal<number | null>(null);
  protected readonly scaledHeight = computed(() => {
    const height = this.canvasHeight();
    return height === null ? null : height * this.scale();
  });
  private readonly pane = viewChild.required<ElementRef<HTMLElement>>('pane');
  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');
  private readonly publicContainer = viewChild.required<ElementRef<HTMLElement>>('publicContainer');
  private readonly fullSize = viewChild.required<ElementRef<HTMLDialogElement>>('fullSize');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const pane = this.pane().nativeElement;
      const canvas = this.canvas().nativeElement;
      const container = this.publicContainer().nativeElement;
      const measure = () => {
        const width = container.getBoundingClientRect().width;
        if (!width) return;
        this.publicWidth.set(width);
        this.scale.set(Math.min(1, pane.getBoundingClientRect().width / width));
      };
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === canvas && entry.contentRect.height) this.canvasHeight.set(entry.contentRect.height);
        }
        measure();
      });
      observer.observe(container);
      observer.observe(pane);
      observer.observe(canvas);
      destroyRef.onDestroy(() => observer.disconnect());
      measure();
    });
  }

  protected openFullSize(): void {
    this.expanded.set(true);
    this.fullSize().nativeElement.showModal();
  }
}
