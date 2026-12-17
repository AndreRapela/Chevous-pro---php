import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnDestroy, OnInit, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable, defer, forkJoin, map, of, switchMap } from 'rxjs';
import { MarketplaceService } from '../../../../core/data-access/marketplace.service';
import { LocalizationService } from '../../../../core/localization/localization.service';
import { DEFAULT_PROMOTION_FRAMING, Product, Promotion, PromotionFraming, PromotionPlacement, Service } from '../../../../core/models';
import { PageHeaderComponent, StatePanelComponent } from '../../../../shared/components';
import { PromotionMediaComponent } from '../../../../shared/components/promotion-media/promotion-media.component';
import { LocalizedCatalogTextPipe, LocalizedMoneyPipe } from '../../../../shared/localization/localized-format.pipe';
import { MAX_PROMOTION_VIDEOS } from '../../../../shared/utils/promotion-rotation.util';
import { CampaignCutoutComponent } from './campaign-cutout.component';
import { MAX_CAMPAIGN_UPLOAD } from './campaign-media-limits';
import { campaignVideoDuration } from './campaign-video-duration';

type PromotionDraft = Omit<Promotion, 'id' | 'framing'> & { id?: string; framing: PromotionFraming };

type ProductDraft = Omit<Product, 'id'> & { id?: string };

@Component({
  selector: 'cvp-admin-store',
  standalone: true,
  imports: [FormsModule, RouterLink, LocalizedCatalogTextPipe, LocalizedMoneyPipe, PageHeaderComponent, PromotionMediaComponent, CampaignCutoutComponent, StatePanelComponent],
  templateUrl: './admin-store.component.html',
  styleUrl: './admin-store.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminStoreComponent implements OnDestroy, OnInit {
  private readonly marketplace = inject(MarketplaceService);
  protected readonly localization = inject(LocalizationService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly promotionPlacementField = viewChild<ElementRef<HTMLSelectElement>>('promotionPlacementField');
  readonly promotions = signal<Promotion[]>([]);
  readonly products = signal<Product[]>([]);
  readonly campaignServices = signal<Service[]>([]);
  readonly campaignServicesLoading = signal(false);
  readonly campaignServicesError = signal('');
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly success = signal('');
  readonly editingPromotion = signal(false);
  readonly editingProduct = signal(false);
  promotionDraft: PromotionDraft = this.emptyPromotion();
  productDraft: ProductDraft = this.emptyProduct();
  productPrice: number | null = null;
  productComparePrice: number | null = null;
  protected readonly productImageAccept = 'image/jpeg,image/png,image/webp';
  protected readonly productImageError = signal('');
  protected readonly productCutoutSource = signal('');
  protected productImageFile: File | null = null;
  private productImageObjectUrl = '';
  protected readonly promotionAccept = 'image/jpeg,image/png,image/webp,video/mp4,video/webm';
  protected promotionUploadFile: File | null = null;
  private promotionLocalPreviewUrl = '';

  get promotionPreviewUrl(): string {
    return this.promotionLocalPreviewUrl || this.promotionDraft.imageUrl?.trim() || '';
  }

  get campaignServiceMissing(): boolean {
    const selected = this.promotionDraft.serviceId;
    return !!selected && !this.campaignServices().some((service) => service.id === selected);
  }

  ngOnDestroy(): void {
    this.releasePromotionPreview();
    this.resetProductImageSelection();
  }

  ngOnInit(): void { this.load(); }

  load(): void {
    this.loading.set(true); this.error.set('');
    forkJoin({ promotions: this.marketplace.adminPromotions(), products: this.marketplace.adminProducts() }).subscribe({
      next: ({ promotions, products }) => {
        this.promotions.set(promotions);
        this.products.set(products);
        this.loading.set(false);
      },
      error: (failure: Error) => { this.error.set(failure.message); this.loading.set(false); }
    });
  }

  startNewPromotion(): void {
    const lastOrder = Math.max(0, ...this.promotions().map((campaign) => campaign.sortOrder ?? 0));
    this.promotionDraft = { ...this.emptyPromotion(), sortOrder: Math.min(999, lastOrder + 10) };
    this.openPromotionEditor();
  }

  editPromotion(campaign: Promotion): void {
    this.promotionDraft = { ...campaign, framing: campaign.framing ?? DEFAULT_PROMOTION_FRAMING };
    if (campaign.placement === 'services') this.loadCampaignServices();
    this.openPromotionEditor();
  }

  setPromotionFraming(changes: Partial<PromotionFraming>): void {
    this.promotionDraft.framing = { ...this.promotionDraft.framing, ...changes };
  }

  setPromotionPlacement(placement: PromotionPlacement): void {
    this.promotionDraft.placement = placement;
    if (placement === 'services') this.loadCampaignServices();
    else this.promotionDraft.serviceId = null;
  }

  loadCampaignServices(): void {
    if (this.campaignServices().length || this.campaignServicesLoading()) return;
    this.campaignServicesLoading.set(true);
    this.campaignServicesError.set('');
    this.marketplace.services().subscribe({
      next: (services) => {
        this.campaignServices.set(services);
        this.campaignServicesLoading.set(false);
      },
      error: (failure: Error) => {
        this.campaignServicesError.set(failure.message);
        this.campaignServicesLoading.set(false);
      }
    });
  }

  private openPromotionEditor(): void {
    this.clearMessages();
    this.editingPromotion.set(true);
    afterNextRender(() => this.promotionPlacementField()?.nativeElement.focus(), { injector: this.injector });
  }

  cancelPromotionEdit(): void {
    this.clearSelectedPromotionMedia();
    this.clearMessages();
    this.editingPromotion.set(false);
  }

  savePromotion(valid: boolean): void {
    if (!valid || !this.editingPromotion() || this.saving()) return;
    const draft = this.promotionDraft;
    const file = this.promotionUploadFile;
    const imageUrl = draft.imageUrl?.trim() || null;
    if (!file && !imageUrl && (!draft.id || draft.active)) {
      this.actionError.set('Adicione a imagem ou o vídeo da campanha.');
      return;
    }
    const previous = this.promotions().find((campaign) => campaign.id === draft.id);
    const previousVideo = previous?.mediaType === 'video' && previous.imageUrl;
    if (draft.mediaType === 'video' && !previousVideo
      && this.promotions().filter((campaign) => campaign.mediaType === 'video' && campaign.imageUrl).length >= MAX_PROMOTION_VIDEOS) {
      this.actionError.set('É possível cadastrar no máximo 10 vídeos de campanha.');
      return;
    }

    this.beginSave();
    const source = file ?? imageUrl;
    const unchangedVideo = !file && previousVideo && imageUrl === previous?.imageUrl;
    const duration = draft.mediaType === 'video' ? draft.videoDurationMs ?? null : null;
    const measured: Observable<number | null> = source && draft.mediaType === 'video' && !unchangedVideo && duration === null
      ? defer(() => campaignVideoDuration(source))
      : of(duration);

    measured.pipe(
      switchMap((duration) => {
        if (!file) return of(duration);
        return this.marketplace.adminUploadPromotionMedia(file).pipe(map((uploaded) => {
          draft.imageUrl = uploaded.url;
          draft.mediaType = uploaded.mediaType;
          draft.videoDurationMs = uploaded.videoDurationMs ?? duration;
          this.clearSelectedPromotionMedia();
          return draft.videoDurationMs;
        }));
      }),
      switchMap((videoDurationMs) => {
        const payload = {
          placement: draft.placement ?? 'home',
          serviceId: draft.serviceId ?? null,
          imageUrl: draft.imageUrl?.trim() || null,
          mediaType: draft.mediaType ?? 'image',
          framing: draft.framing,
          videoDurationMs,
          active: draft.active,
          sortOrder: draft.sortOrder ?? 0
        };
        return draft.id
          ? this.marketplace.adminUpdatePromotion(draft.id, payload)
          : this.marketplace.adminCreatePromotion(payload);
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.editingPromotion.set(false);
        this.success.set('Campanha salva.');
        this.saving.set(false);
        this.load();
      },
      error: (failure: Error) => this.failSave(failure)
    });
  }

  selectPromotionMedia(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    if (!this.promotionAccept.split(',').includes(file.type)) {
      this.actionError.set('Escolha uma imagem JPG, PNG ou WebP, ou um vídeo MP4 ou WebM.');
      return;
    }
    if (!file.size || file.size > MAX_CAMPAIGN_UPLOAD) {
      this.actionError.set('O arquivo deve ter no máximo 25 MB.');
      return;
    }

    this.clearMessages();
    this.releasePromotionPreview();
    this.promotionUploadFile = file;
    this.promotionLocalPreviewUrl = URL.createObjectURL(file);
    this.promotionDraft.imageUrl = '';
    this.promotionDraft.mediaType = file.type.startsWith('video/') ? 'video' : 'image';
    this.promotionDraft.videoDurationMs = null;
  }

  onPromotionUrlChanged(): void {
    this.clearSelectedPromotionMedia();
    this.promotionDraft.videoDurationMs = null;
    this.clearMessages();
  }

  startNewProduct(): void {
    this.resetProductImageSelection();
    this.productDraft = this.emptyProduct();
    this.productPrice = null;
    this.productComparePrice = null;
    this.editingProduct.set(true);
    this.clearMessages();
  }

  editProduct(product: Product): void {
    this.resetProductImageSelection();
    this.productDraft = {
      ...product,
      name: this.localization.translate(product.name, true),
      shortDescription: this.localization.translate(product.shortDescription, true),
      badgeText: this.localization.translate(product.badgeText, true)
    };
    this.productPrice = product.priceCents / 100;
    this.productComparePrice = product.compareAtPriceCents == null ? null : product.compareAtPriceCents / 100;
    this.editingProduct.set(true);
    this.clearMessages();
  }
  cancelProductEdit(): void {
    this.resetProductImageSelection();
    this.editingProduct.set(false);
  }

  protected get productImagePreviewUrl(): string {
    return this.productImageObjectUrl || this.productDraft.imageUrl?.trim() || '';
  }

  protected selectProductImage(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    this.useProductImage(file);
  }

  protected useProductImage(file: File): void {
    if (!this.productImageAccept.split(',').includes(file.type)) {
      this.productImageError.set('Envie uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (file.size === 0 || file.size > MAX_CAMPAIGN_UPLOAD) {
      this.productImageError.set('O arquivo deve ter no máximo 25 MB.');
      return;
    }
    this.resetProductImageSelection();
    this.productImageObjectUrl = URL.createObjectURL(file);
    this.productImageFile = file;
    this.productDraft.imageUrl = null;
  }

  protected clearProductImage(): void {
    this.resetProductImageSelection();
    this.productDraft.imageUrl = null;
  }

  protected resetProductImageSelection(): void {
    this.productCutoutSource.set('');
    if (this.productImageObjectUrl) URL.revokeObjectURL(this.productImageObjectUrl);
    this.productImageObjectUrl = '';
    this.productImageFile = null;
    this.productImageError.set('');
  }

  saveProduct(valid: boolean): void {
    if (!valid || this.saving() || this.productCutoutSource() || this.productPrice == null) return;
    this.beginSave();
    const payload: Record<string, unknown> = {
      name: this.productDraft.name.trim(), slug: this.productDraft.slug.trim() || undefined,
      shortDescription: this.productDraft.shortDescription.trim() || null, priceCents: Math.round(this.productPrice * 100),
      compareAtPriceCents: this.productComparePrice == null ? null : Math.round(this.productComparePrice * 100),
      currency: this.productDraft.currency,
      badgeText: this.productDraft.badgeText.trim() || null,
      inventoryCount: Number(this.productDraft.inventoryCount) || 0, featured: this.productDraft.featured,
      active: this.productDraft.active, sortOrder: Number(this.productDraft.sortOrder) || 0
    };
    const id = this.productDraft.id;
    const file = this.productImageFile;
    const image = file
      ? this.marketplace.adminUploadPromotionMedia(file, 'image').pipe(map((media) => {
          if (media.mediaType !== 'image') throw new Error('Envie uma imagem JPG, PNG ou WebP.');
          this.productDraft.imageUrl = media.url;
          this.resetProductImageSelection();
          return media.url;
        }))
      : of(this.productDraft.imageUrl?.trim() || null);
    image.pipe(
      switchMap((imageUrl) => id ? this.marketplace.adminUpdateProduct(id, { ...payload, imageUrl }) : this.marketplace.adminCreateProduct({ ...payload, imageUrl })),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: () => {
        this.success.set(id ? 'Produto atualizado.' : 'Produto criado e adicionado à loja.');
        this.saving.set(false);
        this.editingProduct.set(false);
        this.load();
      },
      error: (failure: Error) => this.failSave(failure)
    });
  }

  private beginSave(): void { this.clearMessages(); this.saving.set(true); }
  private failSave(failure: Error): void { this.actionError.set(failure.message); this.saving.set(false); }
  private clearMessages(): void { this.success.set(''); this.actionError.set(''); }
  private releasePromotionPreview(): void { if (this.promotionLocalPreviewUrl) URL.revokeObjectURL(this.promotionLocalPreviewUrl); this.promotionLocalPreviewUrl = ''; }
  private clearSelectedPromotionMedia(): void { this.releasePromotionPreview(); this.promotionUploadFile = null; }
  private emptyPromotion(): PromotionDraft {
    return { placement: 'home', serviceId: null, imageUrl: null, mediaType: 'image', framing: DEFAULT_PROMOTION_FRAMING, active: true, sortOrder: 10 };
  }
  private emptyProduct(): ProductDraft { return { name: '', slug: '', shortDescription: '', priceCents: 0, compareAtPriceCents: null, currency: 'BRL', imageUrl: null, badgeText: '', inventoryCount: 0, featured: false, active: true, sortOrder: 0 }; }
}
