import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { DEFAULT_PROMOTION_FRAMING, PromotionFraming } from '../../../core/models';

@Component({
  selector: 'cvp-promotion-media',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--promotion-fit]': 'mediaFraming().fit',
    '[style.--promotion-position]': 'mediaPosition()'
  },
  template: `
    @if (mediaType() === 'video') {
      <video #mediaVideo [attr.src]="videoSource()" [attr.aria-label]="label()"
        [muted]="true" playsinline loop [attr.preload]="motionEnabled() && inView() ? 'auto' : 'metadata'"
        (canplay)="syncPlayback(mediaVideo)" disablepictureinpicture></video>
    } @else {
      <img [src]="src()" [alt]="label()" [attr.loading]="preview() ? null : 'lazy'" decoding="async">
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      aspect-ratio: 3 / 1;
      overflow: hidden;
      border-radius: .9rem;
      background: var(--surface);
    }
    img, video {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: var(--promotion-fit, cover);
      object-position: var(--promotion-position, 50% 50%);
    }
  `
})
export class PromotionMediaComponent {
  readonly src = input.required<string>();
  readonly mediaType = input<'image' | 'video'>('image');
  readonly framing = input<PromotionFraming>();
  readonly label = input('Publicidade');
  readonly preview = input(false);

  protected readonly inView = signal(false);
  protected readonly mediaFraming = computed(() => this.framing() ?? DEFAULT_PROMOTION_FRAMING);
  protected readonly mediaPosition = computed(() => {
    const { fit, x, y } = this.mediaFraming();
    return fit === 'contain' ? '50% 50%' : `${x}% ${y}%`;
  });
  protected readonly motionEnabled = signal(false);
  private readonly nearView = signal(false);
  private readonly loadedSource = signal<string | null>(null);
  protected readonly videoSource = computed(() => this.loadedSource() === this.src() ? this.src() : null);
  private readonly mediaVideo = viewChild<ElementRef<HTMLVideoElement>>('mediaVideo');
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterNextRender(() => {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
      const update = () => this.motionEnabled.set(!preference.matches);
      update();
      preference.addEventListener('change', update);
      this.destroyRef.onDestroy(() => preference.removeEventListener('change', update));

      if (typeof IntersectionObserver === 'undefined') {
        this.inView.set(true);
        return;
      }
      const playback = new IntersectionObserver(([entry]) => this.inView.set(!!entry?.isIntersecting));
      const preload = new IntersectionObserver(
        ([entry]) => this.nearView.set(!!entry?.isIntersecting),
        { rootMargin: '240px 0px' }
      );
      playback.observe(this.host);
      preload.observe(this.host);
      this.destroyRef.onDestroy(() => {
        playback.disconnect();
        preload.disconnect();
      });
    });

    effect(() => {
      if (this.mediaType() === 'video' && (this.inView() || this.nearView())) this.loadedSource.set(this.src());
    });

    effect(() => {
      const video = this.mediaVideo()?.nativeElement;
      if (video) this.syncPlayback(video);
    });
  }

  protected syncPlayback(video: HTMLVideoElement): void {
    const source = this.videoSource();
    if (!this.inView() || !this.motionEnabled() || !source || video.getAttribute('src') !== source) {
      video.pause();
      return;
    }
    if (video.paused) void video.play().catch(() => undefined);
  }
}
