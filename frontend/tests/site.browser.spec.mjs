import { once } from 'node:events';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import express from 'express';

const build = fileURLToPath(new URL('../dist/chezvoust-pro/browser/', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const pageShell = resolve(build, 'index.csr.html');
const fixtureUrl = (length) => `/fixtures/campaign-${length}.webm`;
const fixtureFile = (length) => resolve(fixtures, `campaign-${length}.webm`);
const adminSession = {
  user: { id: 'fixture-admin', email: 'admin@example.invalid', name: 'Fixture Admin', role: 'admin', emailVerified: true },
  accessToken: 'browser-fixture',
};
let server;
let origin;

test.use({ locale: 'en-US', channel: process.env.CVP_BROWSER_CHANNEL || undefined });

test.beforeAll(async () => {
  await access(pageShell);
  const app = express();
  app.use('/fixtures', express.static(fixtures));
  app.use(express.static(build, { index: false }));
  app.get(['/', '/entrar', '/cadastro', '/verificar-email', '/conta', '/admin', '/admin/conteudo', '/servicos/fixture-electrician', '/agendar/electrical'],
    (_request, response) => response.sendFile(pageShell));
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
});

test.afterAll(async () => {
  if (!server) return;
  await new Promise((done) => server.close(done));
});

async function stubApi(page, replies) {
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    if (!Object.hasOwn(replies, key)) {
      return route.fulfill({ status: 404, json: { error: { code: 'UNEXPECTED_FIXTURE_REQUEST', message: key } } });
    }
    const reply = replies[key];
    const data = typeof reply === 'function' ? reply(request) : reply;
    return route.fulfill({ json: { data } });
  });
}

test('os cartões da home abrem detalhes e perfis com clique em telas estreitas', async ({ page }) => {
  await page.setViewportSize({ width: 414, height: 860 });
  const service = { id: 'service-1', slug: 'fixture-cleaning', name: 'Fixture cleaning', categoryId: 'cleaning' };
  const professional = { id: 'provider-1', name: 'Fixture Professional', city: 'Brussels', verified: true };
  await stubApi(page, {
    'GET /api/v1/home': {
      categories: [], promotions: [],
      services: [service, { ...service, id: 'service-2', slug: 'fixture-repairs' }, { ...service, id: 'service-3', slug: 'fixture-painting' }],
      professionals: [professional, { ...professional, id: 'provider-2' }, { ...professional, id: 'provider-3' }],
    },
    'GET /api/v1/services/fixture-cleaning': service,
    'GET /api/v1/professionals': [],
    'GET /api/v1/professionals/provider-1': professional,
    'GET /api/v1/professionals/provider-1/reviews': [],
    'GET /api/v1/professionals/provider-1/comments': [],
    'GET /api/v1/services': [],
  });
  for (const [selector, linkSelector, path, heading] of [
    ['.home-popular .service-grid', 'a.service-tile-action', '/servicos/fixture-cleaning', 'Professionals for fixture cleaning'],
    ['.home-providers .provider-grid', '.card-footer a', '/profissionais/provider-1/fixture-professional-brussels', professional.name],
  ]) {
    await page.goto(origin);
    const row = page.locator(selector);
    const link = row.locator(linkSelector).first();
    await link.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    await link.click({ trial: true });
    expect(await row.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);

    const box = await link.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 80, y, { steps: 5 });
    await expect.poll(() => row.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await page.mouse.up();
    await expect(page).toHaveURL(`${origin}/`);

    await link.click();
    await expect(page).toHaveURL(`${origin}${path}`);
    await expect(page.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
  }
});

test('a campanha mantém título, botão e selo no idioma selecionado', async ({ page }) => {
  await stubApi(page, {
    'GET /api/v1/home': {
      services: [], categories: [], professionals: [],
      promotions: [{
        id: 'offer', active: true, title: 'Ofertas escolhidas para você', ctaUrl: '/produtos', ctaLabel: 'Ver produto',
        subtitle: 'Find useful products for cleaning, organizing, and home maintenance.', badgeText: 'BLACK FRIDAY OFFER',
        secondaryLinks: [{ label: 'Ver ofertas', url: '/produtos', placement: 'banner' }],
      }],
    },
  });
  await page.goto(origin);
  const campaign = page.locator('.home-discount-banner');
  await expect(campaign.getByRole('heading')).toHaveText('Special offers picked for you');
  await expect(campaign.locator('.home-discount-cta')).toHaveText('View product →');
  await expect(campaign.locator('.home-discount-pill')).toHaveText('Black Friday offer');

  const locale = page.locator('cvp-locale-controls .locale-trigger:visible').first();
  await expect(locale.locator('.locale-trigger-value')).toHaveText('EN');
  await locale.click();
  const languages = page.getByRole('dialog', { name: 'Language', exact: true });
  await expect(languages.locator('.locale-option')).toHaveCount(2);
  await expect(languages.getByRole('button', { name: 'EN English' })).toHaveAttribute('aria-pressed', 'true');
  await languages.getByRole('button', { name: 'FR French' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-FR');
  await expect(campaign.getByRole('heading')).toHaveText('Des offres sélectionnées pour vous');
  await expect(campaign.locator('.home-discount-cta')).toHaveText('Voir le produit →');
  await expect(campaign.locator('.home-discount-pill')).toHaveText('Offre Black Friday');
  await expect(campaign.locator('p')).toHaveText('Trouvez des produits utiles pour le nettoyage, le rangement et l’entretien de la maison.');
  await expect(campaign.getByRole('link', { name: 'Voir les offres' })).toBeVisible();
});

test('o serviço sem campanha abre na lista com a foto do profissional', async ({ page }) => {
  await page.setViewportSize({ width: 414, height: 860 });
  const avatarUrl = '/images/perfil-eletricista-rafael-nunes-640.jpg';
  await stubApi(page, {
    'GET /api/v1/services/fixture-electrician': { id: 'electrical', slug: 'fixture-electrician', name: 'Fixture electrician' },
    'GET /api/v1/professionals': [{ id: 'professional-1', name: 'Fixture Alex', city: 'Brussels', avatarUrl }],
  });
  await page.goto(`${origin}/servicos/fixture-electrician`);

  const list = page.locator('.service-detail-providers');
  await expect(list.getByRole('heading', { level: 1 })).toHaveText('Professionals for fixture electrician');
  await expect(page.locator('.service-detail-hero')).toHaveCount(0);
  const provider = list.locator('cvp-provider-card');
  await expect(provider.getByRole('heading', { name: 'Fixture Alex' })).toBeVisible();
  await expect(provider.locator('img')).toHaveAttribute('src', avatarUrl);
  await expect(provider.getByRole('link', { name: 'View profile' })).toHaveAttribute('href', '/profissionais/professional-1/fixture-alex-brussels');
});

test('uma campanha publicada no serviço exibe um só banner e alterna a foto e o nome juntos', async ({ page }) => {
  await page.setViewportSize({ width: 414, height: 860 });
  const artwork = '/images/promo-laundry-discount-v1.webp';
  const first = { id: 'professional-1', name: 'Fixture Alex', city: 'Brussels', avatarUrl: '/images/perfil-eletricista-rafael-nunes-640.jpg' };
  const second = { id: 'professional-2', name: 'Fixture Robin', city: 'Brussels', avatarUrl: '/images/perfil-tecnico-bruno-almeida-640.jpg' };
  const service = {
    id: 'electrical', slug: 'fixture-electrician', name: 'Fixture electrician', categoryId: 'repairs',
    promotions: [
      {
        id: 'first', title: 'Priority slots', subtitle: 'Book a visit this week.', imageUrl: artwork,
        effects: {
          circle: { enabled: true, color: '#f26077', x: 76, y: 0, size: 65 },
          band: { enabled: true, color: '#a8cfb8', width: 35, opacity: 65 },
        },
      },
      { id: 'second', title: 'Evening visits', ctaLabel: 'Ver ofertas', ctaUrl: '/ajuda' },
    ],
  };
  await stubApi(page, {
    'GET /api/v1/services/fixture-electrician': service,
    'GET /api/v1/professionals': [first, second],
  });
  const start = new Date('2026-11-26T14:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 500));
  await page.goto(`${origin}/servicos/fixture-electrician`);

  const banner = page.locator('.service-detail-hero article');
  await expect.poll(async () => {
    await page.clock.runFor(20);
    return (await banner.locator('.service-banner-title').allTextContents())[0];
  }).toBe('Priority slots');
  await expect(banner).toHaveCount(1);
  await expect(banner.getByRole('heading', { level: 1 })).toHaveText(service.name);
  await expect(banner.locator('.service-banner-media img')).toHaveAttribute('src', artwork);
  await expect(banner.locator('.promotion-effect-circle')).toHaveCSS('background-color', 'rgb(242, 96, 119)');
  await expect(banner.locator('.promotion-effect-band')).toHaveCSS('opacity', '0.65');
  const profile = banner.locator('.service-banner-profile');
  await expect(profile).toContainText(first.name);
  await expect(profile.locator('img')).toHaveAttribute('src', first.avatarUrl);
  const copy = await banner.locator('.service-detail-copy').boundingBox();
  const portrait = await profile.locator('img').boundingBox();
  expect(portrait.x).toBeGreaterThan(copy.x + copy.width);
  expect((await banner.boundingBox()).height).toBeLessThan(310);

  await page.clock.fastForward(60_200);
  await page.clock.runFor(100);
  await expect(banner.locator('.service-banner-title')).toHaveText('Evening visits');
  await expect(banner.locator('cvp-promotion-effects')).toHaveCount(0);
  await expect(profile).toContainText(second.name);
  await expect(profile.locator('img')).toHaveAttribute('src', second.avatarUrl);
  await expect(profile).toHaveAttribute('href', '/profissionais/professional-2/fixture-robin-brussels');
  await expect(banner.getByRole('link', { name: 'View offers' })).toHaveAttribute('href', '/ajuda');
});

test('o administrador pode abrir a home pública pelo cabeçalho no celular', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/dashboard': {},
    'GET /api/v1/notifications': [],
    'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
  });
  await page.goto(`${origin}/admin`);
  const logoLink = page.locator('.portal-header').getByRole('link', { name: 'ChezVoust Pro, home', exact: true });
  await expect(logoLink).toBeInViewport();
  await expect(logoLink.locator('.brand-logo')).toHaveCSS('mask-image', /pro-logo\.svg/);
  await logoLink.click();
  await expect(page).toHaveURL(`${origin}/`);
  const account = page.locator('.public-bottom-nav a[href="/admin"]');
  await expect(account).toBeInViewport();
  await account.click();
  await expect(page).toHaveURL(`${origin}/admin`);
  await expect(logoLink).toBeInViewport();
});

test('a prévia e o botão padrão da campanha acompanham o idioma da interface', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': [],
    'GET /api/v1/admin/products': [],
    'GET /api/v1/notifications': [],
  });
  await page.goto(`${origin}/admin/conteudo`);
  const editor = page.locator('cvp-admin-store');
  await editor.getByRole('button', { name: 'Add campaign' }).click();
  const preview = editor.locator('.admin-campaign-preview');
  const buttonLabel = editor.locator('[name=promotionCta]');

  await expect(preview.getByRole('heading')).toHaveText('Campaign title');
  await expect(preview.locator('.home-discount-pill')).toHaveText('Campaign badge');
  await expect(preview.locator('.home-discount-copy p')).toHaveText('Campaign description.');
  await editor.locator('[name=promotionTitle]').fill('Black friday offer');
  await expect(preview.getByRole('heading')).toHaveText('Black Friday offer');
  await expect(preview.locator('.home-discount-pill')).toHaveText('New in store');
  await expect(preview.locator('.home-discount-copy p')).toHaveCount(0);
  await expect(preview.locator('.home-discount-cta')).toHaveText('View products →');
  expect(await preview.locator('.home-discount-cta').getAttribute('href')).toBeNull();
  await expect(buttonLabel).toHaveValue('');
  await expect(buttonLabel).toHaveAttribute('placeholder', 'View products');
  await expect(editor.locator('[name=promotionImage]')).toHaveAttribute('placeholder', 'https://...');
  await editor.locator('[name=promotionButtonPlacement]').selectOption('both');
  await expect(preview.locator('.home-promotion-actions a')).toHaveText('View products →');

  await page.locator('cvp-locale-controls .locale-trigger:visible').first().click();
  await page.getByRole('button', { name: 'FR French' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-FR');
  await expect(preview.getByRole('heading')).toHaveText('Offre Black Friday');
  await editor.locator('[name=promotionTitle]').fill('');
  await expect(preview.locator('.home-discount-pill')).toHaveText('Badge de la campagne');
  await expect(preview.locator('.home-discount-copy p')).toHaveText('Description de la campagne.');
  await expect(preview.locator('.home-discount-cta')).toHaveText('Voir les produits →');
  await expect(preview.locator('.home-promotion-actions a')).toHaveText('Voir les produits →');
  await expect(buttonLabel).toHaveAttribute('placeholder', 'Voir les produits');
});

test('a campanha personalizada preserva mídia, efeitos e links da prévia quando publicada', async ({ page }) => {
  let saved;
  const portraitUrl = '/fixtures/campaign-portrait.svg';
  await page.route(`**${portraitUrl}`, route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="540"><rect width="180" height="540" fill="#999"/></svg>',
  }));
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  const campaigns = () => saved ? [saved] : [];
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': campaigns,
    'GET /api/v1/admin/products': [],
    'GET /api/v1/notifications': [],
    'GET /api/v1/home': () => ({ promotions: campaigns(), services: [], categories: [], professionals: [] }),
    'POST /api/v1/admin/promotions': (request) => saved = { id: 'custom-effects', ...request.postDataJSON() },
  });
  await page.setViewportSize({ width: 414, height: 860 });
  await page.goto(`${origin}/admin/conteudo`);
  await page.getByRole('button', { name: 'Add campaign' }).click();
  const form = page.locator('.admin-editor-form');
  await form.locator('[name=promotionTitle]').fill('Spring store offers');
  await form.locator('[name=promotionSubtitle]').fill('Selected home essentials.');
  await form.locator('[name=promotionImage]').fill(portraitUrl);
  await form.getByText('Banner effects', { exact: true }).click();
  const preview = page.locator('.admin-campaign-preview article');
  const circleToggle = form.getByRole('checkbox', { name: 'Show circle' });
  await circleToggle.uncheck();
  await expect(preview.locator('.promotion-effect-circle')).toHaveCount(0);
  await circleToggle.check();
  await form.getByLabel('Circle colour').fill('#f26077');
  await form.getByRole('slider', { name: 'Circle horizontal position' }).fill('76');
  await form.getByLabel('Band colour').fill('#a8cfb8');
  await form.getByRole('slider', { name: 'Band width' }).fill('35');
  await form.getByRole('slider', { name: 'Band opacity' }).fill('65');
  await expect(preview.locator('.promotion-effect-circle')).toHaveCSS('background-color', 'rgb(242, 96, 119)');
  await expect(preview.locator('.promotion-effect-band')).toHaveCSS('opacity', '0.65');
  await expect(preview.locator('.home-discount-art img')).toHaveCSS('object-fit', 'contain');
  await form.locator('[name=promotionLayout]').selectOption('background');
  await form.locator('[name=promotionSize]').fill('82');
  await form.locator('[name=promotionPositionX]').fill('77');
  await form.locator('[name=promotionPositionY]').fill('32');
  await form.locator('[name=promotionButtonPlacement]').selectOption('both');
  await form.getByRole('button', { name: 'Add a link', exact: true }).click();
  const linkRow = form.locator('.campaign-link-row');
  await linkRow.getByRole('textbox').first().fill(' More offers ');
  await linkRow.getByRole('textbox').last().fill(' /produtos ');
  await linkRow.getByRole('combobox').selectOption('both');
  await form.locator('[name=promotionTerms]').fill(' While stocks last. ');
  await form.locator('[name=promotionBackground]').fill('#22536d');
  await form.locator('[name=promotionText]').fill('#fffde3');
  await expect(preview.locator('.home-discount-art img')).toHaveCSS('object-position', '77% 32%');
  await expect(preview.locator('.campaign-links-inside a')).toHaveText('More offers');
  await expect(preview.locator('.home-discount-cta')).toHaveText('View products →');
  const measure = async (banner) => {
    const portrait = banner.locator('.home-discount-art img');
    await expect(portrait).toHaveJSProperty('naturalHeight', 540);
    await expect(portrait).toHaveCSS('object-fit', 'cover');
    return banner.evaluate((article) => {
      const frame = article.getBoundingClientRect();
      const position = (selector) => {
        const box = article.parentElement.querySelector(selector).getBoundingClientRect();
        return [box.left - frame.left, box.top - frame.top, box.width, box.height].map(Math.round);
      };
      return {
        size: [frame.width, frame.height], artwork: position('.home-discount-art img'), copy: position('.home-discount-copy'),
        circle: position('.promotion-effect-circle'), button: position('.home-discount-cta'),
        insideLink: position('.campaign-links-inside a'),
        outsideButton: position('.home-promotion-actions a'),
        outsideLink: position('.home-promotion-links a'),
        terms: position('.home-discount-terms'),
        background: getComputedStyle(article).backgroundColor,
        text: getComputedStyle(article.querySelector('h3')).color,
      };
    });
  };
  const fullSize = page.getByRole('dialog', { name: 'Home page preview' });
  await page.getByRole('button', { name: 'View full-size preview' }).click();
  await expect(fullSize).toBeVisible();
  const previewLayout = await measure(fullSize.locator('article'));
  await page.keyboard.press('Escape');
  await expect(fullSize).not.toBeVisible();
  await form.getByRole('button', { name: 'Save campaign' }).click();
  await expect(form).toHaveCount(0);
  expect(saved.effects).toMatchObject({
    circle: { enabled: true, color: '#f26077', x: 76 },
    band: { enabled: true, color: '#a8cfb8', width: 35, opacity: 65 },
  });
  expect(saved.mediaFrame).toMatchObject({ layout: 'background', size: 82, x: 77, y: 32 });
  expect(saved.secondaryLinks).toEqual([{ label: 'More offers', url: '/produtos', placement: 'both' }]);

  await page.goto(origin);
  const banner = page.locator('.home-discount-banner.has-custom-effects');
  await expect(banner.getByRole('heading')).toHaveText('Spring store offers');
  await expect(banner.locator('.promotion-effect-circle')).toHaveCSS('background-color', 'rgb(242, 96, 119)');
  await expect(banner.locator('.promotion-effect-band')).toHaveCSS('opacity', '0.65');
  expect(await measure(banner)).toEqual(previewLayout);
  await expect(banner.locator('.campaign-links-inside a')).toHaveAttribute('href', '/produtos');
  expect(await banner.evaluate(element => getComputedStyle(element, '::before').content)).toBe('none');
});

test('a lavadora ocupa a coluna de arte na home e na prévia', async ({ page }) => {
  const campaign = {
    id: 'laundry-campaign', title: 'Home essentials', subtitle: 'Selected products for your home.',
    imageUrl: '/images/promo-laundry-discount-v1.webp', ctaLabel: 'Shop the store', ctaUrl: '/produtos',
    backgroundColor: '#096653', textColor: '#ffffff', active: true,
  };
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': [campaign],
    'GET /api/v1/admin/products': [],
    'GET /api/v1/notifications': [],
    'GET /api/v1/home': { promotions: [campaign], services: [], categories: [], professionals: [] },
  });
  await page.setViewportSize({ width: 590, height: 860 });
  const measure = async (banner) => {
    const image = banner.locator('.home-discount-art img');
    await expect(image).toHaveJSProperty('naturalWidth', 720);
    return image.evaluate((element) => {
      const imageBox = element.getBoundingClientRect();
      const column = element.parentElement.getBoundingClientRect();
      return {
        width: Math.round(imageBox.width),
        columnWidth: Math.round(column.width),
        top: Math.round(imageBox.top - column.top),
        bottom: Math.round(imageBox.bottom - column.bottom),
        bannerWidth: Math.round(element.closest('article').getBoundingClientRect().width),
      };
    });
  };

  await page.goto(origin);
  const homeBanner = page.locator('.home-discount-banner');
  const homeLayout = await measure(homeBanner);
  expect(homeLayout.width).toBeGreaterThan(homeLayout.columnWidth * 1.3);
  expect(homeLayout.top).toBeGreaterThanOrEqual(0);
  expect(homeLayout.bottom).toBe(0);
  await page.setViewportSize({ width: 1280, height: 860 });
  const desktopLayout = await measure(homeBanner);
  expect(desktopLayout.width).toBeGreaterThan(homeLayout.width);
  expect(desktopLayout.top).toBeGreaterThanOrEqual(0);

  await page.setViewportSize({ width: 590, height: 860 });
  await page.goto(`${origin}/admin/conteudo`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const inline = page.locator('.preview-pane cvp-home-promotion-banner');
  await expect(inline).toHaveCSS('width', homeLayout.bannerWidth + 'px');
  const openPreview = page.getByRole('button', { name: 'View full-size preview' });
  await openPreview.click();
  const preview = page.getByRole('dialog', { name: 'Home page preview' });
  expect(await measure(preview.locator('article'))).toEqual(homeLayout);
  await preview.getByRole('button', { name: 'Close' }).click();
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(inline).toHaveCSS('width', desktopLayout.bannerWidth + 'px');
  const panel = page.locator('.preview-pane');
  expect(await inline.evaluate((banner) => banner.getBoundingClientRect().width)).toBeLessThan(desktopLayout.bannerWidth);
  expect(await inline.evaluate((banner) => banner.getBoundingClientRect().width))
    .toBeCloseTo(await panel.evaluate((element) => element.getBoundingClientRect().width), 1);
  await openPreview.click();
  expect(await measure(preview.locator('article'))).toEqual(desktopLayout);
});

test('o administrador pode salvar uma campanha exclusiva para um serviço', async ({ page }) => {
  const saved = [];
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': [],
    'GET /api/v1/admin/products': [],
    'GET /api/v1/notifications': [],
    'GET /api/v1/services': [{ id: 'electrical', name: 'Fixture electrician' }],
    'POST /api/v1/admin/promotions': (request) => {
      saved.push(request.postDataJSON());
      return { id: 'fixture-service-promotion' };
    },
  });
  await page.goto(`${origin}/admin/conteudo`);
  const editor = page.locator('cvp-admin-store');
  await editor.getByRole('button', { name: 'Add campaign' }).click();
  const form = editor.locator('form.admin-editor-form');
  await form.locator('[name=promotionTitle]').fill('Priority slots');
  await form.locator('[name=promotionPlacement]').selectOption('services');
  await form.locator('[name=promotionService]').selectOption({ label: 'Fixture electrician' });
  await form.getByRole('button', { name: 'Save campaign' }).click();
  await expect(editor.getByText('Campaign saved.', { exact: true })).toBeVisible();
  expect(saved).toMatchObject([{ placement: 'services', serviceId: 'electrical', ctaLabel: null, ctaUrl: null }]);
});

test('o editor de produtos pré-visualiza uma imagem local e reaproveita o upload ao tentar salvar novamente', async ({ page }) => {
  const product = { id: 'fixture-product', name: 'Fixture washer', slug: 'fixture-washer', priceCents: 4000, imageUrl: '/images/promo-laundry-discount-v1.webp' };
  const uploadedUrl = '/images/perfil-eletricista-rafael-nunes-640.jpg';
  const uploads = [];
  const saved = [];
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': [],
    'GET /api/v1/admin/products': [product],
    'GET /api/v1/notifications': [],
    'POST /api/v1/admin/promotion-media': (request) => {
      uploads.push(request.postData());
      return { url: uploadedUrl, mediaType: 'image', videoDurationMs: null };
    },
  });
  await page.route('**/api/v1/admin/products/fixture-product', (route) => {
    saved.push(route.request().postDataJSON());
    return saved.length === 1
      ? route.fulfill({ status: 422, json: { error: { message: 'Try again.' } } })
      : route.fulfill({ json: { data: product } });
  });
  await page.goto(`${origin}/admin/conteudo`);
  await page.locator('.admin-product-list').getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.locator('.admin-product-form');
  const preview = form.getByRole('img', { name: 'Product image preview' });
  await expect(preview).toHaveAttribute('src', product.imageUrl);

  const chooser = page.waitForEvent('filechooser');
  await form.getByRole('button', { name: 'Browse files' }).click();
  await (await chooser).setFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
  await expect(form.getByRole('alert')).toHaveText('Upload a JPG, PNG or WebP image.');
  await expect(preview).toHaveAttribute('src', product.imageUrl);

  const filename = 'promo-laundry-discount-v1.webp';
  await form.locator('[name=productImageFile]').setInputFiles(resolve(build, 'images', filename));
  await expect(preview).toHaveAttribute('src', /^blob:/);
  await expect(form.getByText(filename, { exact: true })).toBeVisible();
  expect(uploads).toHaveLength(0);
  await form.getByRole('button', { name: 'Save product' }).click();
  await expect(preview).toHaveAttribute('src', uploadedUrl);
  await form.getByRole('button', { name: 'Save product' }).click();
  await expect(form).toHaveCount(0);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toContain('name="mediaType"');
  expect(saved.map(({ imageUrl }) => imageUrl)).toEqual([uploadedUrl, uploadedUrl]);
});

test('o editor de produtos publica o recorte como PNG transparente', async ({ page }) => {
  const product = { id: 'fixture-product', name: 'Fixture cooler', slug: 'fixture-cooler', priceCents: 5000, imageUrl: '/fixtures/product-cutout.png' };
  const uploadedUrl = `/api/v1/promotion-media/${'a'.repeat(48)}.png`;
  const uploads = [];
  const saved = [];
  const fixture = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 80;
    canvas.height = 60;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 80, 60);
    context.fillStyle = '#0646b0';
    context.fillRect(20, 15, 36, 14);
    context.fillRect(20, 15, 12, 30);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await page.route('**/fixtures/product-cutout.png', route => route.fulfill({ contentType: 'image/png', body: fixture }));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': [],
    'GET /api/v1/admin/products': [product],
    'GET /api/v1/notifications': [],
    'POST /api/v1/admin/promotion-media': (request) => {
      uploads.push(request.postData());
      return { url: uploadedUrl, mediaType: 'image', videoDurationMs: null };
    },
    'PATCH /api/v1/admin/products/fixture-product': (request) => {
      saved.push(request.postDataJSON());
      return product;
    },
  });
  await page.goto(`${origin}/admin/conteudo`);
  await page.locator('.admin-product-list').getByRole('button', { name: 'Edit', exact: true }).click();
  const form = page.locator('.admin-product-form');
  const preview = form.getByRole('img', { name: 'Product image preview' });
  const removeBackground = form.getByRole('button', { name: 'Remove image background', exact: true });
  const cutout = form.locator('cvp-campaign-cutout');
  const cleanCorners = cutout.getByRole('button', { name: 'Remove background from corners' });
  const saveProduct = form.getByRole('button', { name: 'Save product' });

  await removeBackground.click();
  await expect(cleanCorners).toBeEnabled();
  await expect(saveProduct).toBeDisabled();
  await cutout.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(preview).toHaveAttribute('src', product.imageUrl);

  await form.locator('[name=productImageFile]').setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: fixture });
  await removeBackground.click();
  await cleanCorners.click();
  await cutout.getByRole('button', { name: 'Use image without background' }).click();
  await expect(cutout).toHaveCount(0);
  await expect(preview).toHaveAttribute('src', /^blob:/);
  expect(await preview.evaluate(async (image) => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    const foregroundAlpha = context.getImageData(0, 0, 1, 1).data[3];
    const backgroundAlpha = context.getImageData(canvas.width - 1, canvas.height - 1, 1, 1).data[3];
    return [canvas.width, canvas.height, foregroundAlpha, backgroundAlpha];
  })).toEqual([36, 30, 255, 0]);
  expect(uploads).toHaveLength(0);
  await saveProduct.click();
  await expect(form).toHaveCount(0);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toContain('filename="image-cutout.png"');
  expect(uploads[0]).toContain('Content-Type: image/png');
  expect(saved).toMatchObject([{ imageUrl: uploadedUrl }]);
});

test('a limpeza pelos cantos remove o quadriculado original e o que já foi recortado em parte', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'GET /api/v1/admin/promotions': [],
    'GET /api/v1/admin/products': [],
    'GET /api/v1/notifications': [],
  });
  await page.goto(`${origin}/admin/conteudo`);
  await page.getByRole('button', { name: 'Add product' }).click();
  const form = page.locator('.admin-product-form');
  const preview = form.getByRole('img', { name: 'Product image preview' });

  for (const partlyTransparent of [false, true]) {
    const fixture = Buffer.from(await page.evaluate((partial) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const context = canvas.getContext('2d');
      for (let y = 0; y < 12; y++) {
        for (let x = 0; x < 12; x++) {
          const grey = (x + y) % 2 === 0;
          if (partial && !grey) continue;
          context.fillStyle = grey ? '#e6e6e6' : '#fff';
          context.fillRect(x * 8, y * 8, 8, 8);
        }
      }
      context.fillStyle = '#536373';
      context.fillRect(29, 31, 38, 40);
      context.fillStyle = '#e6e6e6';
      context.fillRect(35, 38, 14, 24);
      return canvas.toDataURL('image/png').split(',')[1];
    }, partlyTransparent), 'base64');
    await form.locator('[name=productImageFile]').setInputFiles({ name: 'checkerboard.png', mimeType: 'image/png', buffer: fixture });
    await form.getByRole('button', { name: 'Remove image background', exact: true }).click();
    await form.getByRole('button', { name: 'Remove background from corners' }).click();
    const canvas = form.locator('cvp-campaign-cutout canvas');
    expect(await canvas.evaluate((element) => {
      const context = element.getContext('2d');
      return [[1, 1], [9, 1], [90, 88], [40, 47]].map(([x, y]) => context.getImageData(x, y, 1, 1).data[3]);
    })).toEqual([0, 0, 0, 255]);
    await form.getByRole('button', { name: 'Use image without background' }).click();
    await expect(preview).toHaveJSProperty('naturalWidth', 38);
    await expect(preview).toHaveJSProperty('naturalHeight', 40);
  }
});

test('a reserva usa a duração padrão no preço e na agenda sem mostrar horas', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cvp_has_session', '1');
    sessionStorage.setItem('cvp_booking_draft', JSON.stringify({
      version: 2, serviceId: 'electrical', step: 3, savedAt: Date.now(),
      value: { durationMinutes: 480, notes: 'Saved draft note', date: new Date(Date.now() + 172_800_000).toISOString().slice(0, 10) },
    }));
  });
  const service = { id: 'electrical', slug: 'fixture-electrician', name: 'Fixture electrician', pricingType: 'hourly', defaultDurationMinutes: 75, maximumQuantity: 8 };
  const provider = { id: 'fixture-provider', name: 'Fixture Provider' };
  const durations = [];
  const quantities = [];
  await stubApi(page, {
    'POST /api/v1/auth/refresh': { ...adminSession, user: { ...adminSession.user, role: 'customer', emailVerified: true } },
    'GET /api/v1/services/electrical': service,
    'GET /api/v1/professionals': [provider],
    'GET /api/v1/me/addresses': [],
    'GET /api/v1/professionals/fixture-provider/availability': (request) => {
      durations.push(new URL(request.url()).searchParams.get('durationMinutes'));
      return { slots: ['09:00'] };
    },
    'POST /api/v1/bookings/quote': (request) => {
      const { durationMinutes, quantity } = request.postDataJSON();
      quantities.push({ durationMinutes, quantity });
      return { serviceId: service.id, pricingType: 'hourly', durationMinutes, quantity, subtotalCents: 1500 * quantity, totalCents: 1500 * quantity, currency: 'EUR' };
    },
  });
  await page.goto(`${origin}/agendar/electrical`);
  const details = page.locator('cvp-booking-details-step');
  await expect(details.locator('textarea')).toHaveValue('Saved draft note');
  await expect(details.locator('#booking-duration')).toHaveCount(0);
  const summary = page.locator('cvp-booking-price-summary');
  await expect(summary.locator('.price-service strong')).toHaveText(service.name);
  await expect(summary.locator('.price-service small')).toHaveCount(0);
  await expect(page.locator('.time-option')).toContainText('09:00');
  await expect(summary.locator('.price-total dd')).toHaveText('€15');
  await details.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(summary.locator('.price-total dd')).toHaveText('€30');
  expect(durations).toEqual(['90']);
  expect(quantities).toEqual([{ durationMinutes: 90, quantity: 1 }, { durationMinutes: 90, quantity: 2 }]);
});

test('o olho alterna a visibilidade da senha sem apagar o valor ou enviar o formulário', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  for (const [path, fields] of [
    ['/entrar', [['login-password', 'password']]],
    ['/cadastro', [['register-password', 'password'], ['register-password-confirmation', 'password confirmation']]],
  ]) {
    await page.goto(`${origin}${path}`);
    for (const [id, label] of fields) {
      const input = page.locator(`#${id}`);
      const toggle = page.locator(`button[aria-controls="${id}"]`);
      await input.fill('Fixture!8pass');
      await expect(input).toHaveAttribute('type', 'password');
      await expect(toggle).toHaveAccessibleName(`Show ${label}`);
      await expect(toggle).toHaveAttribute('type', 'button');
      await expect(toggle).toHaveText('');
      await expect(toggle.locator('svg circle')).toHaveCount(0);

      await toggle.click();
      await expect(input).toHaveAttribute('type', 'text');
      await expect(toggle).toHaveAccessibleName(`Hide ${label}`);
      await expect(toggle.locator('svg circle')).toHaveCount(1);
      await expect(input).toHaveValue('Fixture!8pass');
      if (id === 'register-password') {
        await expect(page.locator('#register-password-confirmation')).toHaveAttribute('type', 'password');
      }

      await toggle.press('Space');
      await expect(input).toHaveAttribute('type', 'password');
      await expect(toggle.locator('svg circle')).toHaveCount(0);
      await expect(input).toHaveValue('Fixture!8pass');
      await expect(page).toHaveURL(`${origin}${path}`);
    }
    if (path === '/entrar') {
      const recovery = page.getByRole('link', { name: 'Forgot my password' });
      const field = await page.locator('#login-password').boundingBox();
      expect((await recovery.boundingBox()).y).toBeGreaterThanOrEqual(field.y + field.height);
      await page.getByLabel('Email', { exact: true }).fill('customer@example.invalid');
      await recovery.click();
      await expect(page).toHaveURL(`${origin}/recuperar-senha`);
      await expect(page.getByLabel('Email', { exact: true })).toHaveValue('customer@example.invalid');
    }
  }
});

for (const [role, portal] of [['customer', '/conta'], ['provider', '/prestador'], ['admin', '/admin']]) {
  test(`o login de ${role} abre a página inicial correspondente ao perfil`, async ({ page }) => {
    const email = `${role}@example.invalid`;
    const user = { id: role, name: 'Fixture User', email, role, emailVerified: true };
    await stubApi(page, {
      'POST /api/v1/auth/login': { ...adminSession, user },
      'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
      'GET /api/v1/admin/dashboard': {},
      'GET /api/v1/notifications': [],
    });
    await page.goto(`${origin}/entrar`);
    await page.locator('cvp-login input[type=email]').fill(email);
    await page.locator('#login-password').fill('Fixture!8pass');
    await page.locator('cvp-login button[type=submit]').click();

    if (role === 'admin') {
      await expect(page).toHaveURL(`${origin}${portal}`);
      await expect(page.locator('cvp-admin-dashboard')).toBeVisible();
    } else {
      await expect(page).toHaveURL(`${origin}/`);
      await expect(page.locator('cvp-home')).toBeVisible();
      await expect(page.locator('.site-header .user-shortcut')).toHaveAttribute('href', portal);
    }
  });
}

test('o login retorna à área de cliente quando ela foi solicitada diretamente', async ({ page }) => {
  const user = { id: 'customer', name: 'Fixture User', email: 'customer@example.invalid', role: 'customer', emailVerified: true };
  await stubApi(page, {
    'POST /api/v1/auth/login': { ...adminSession, user },
    'GET /api/v1/bookings': [],
    'GET /api/v1/notifications': [],
  });
  await page.goto(`${origin}/conta`);
  await expect(page).toHaveURL(/\/entrar\?returnUrl=/);
  await page.locator('cvp-login input[type=email]').fill(user.email);
  await page.locator('#login-password').fill('Fixture!8pass');
  await page.locator('cvp-login button[type=submit]').click();
  await expect(page).toHaveURL(`${origin}/conta`);
  await expect(page.locator('cvp-customer-dashboard')).toBeVisible();
});

test('a sessão sobrevive à recarga e a tela protegida redireciona quando o prazo termina', async ({ page }) => {
  const start = new Date('2026-11-30T12:00:00Z');
  const session = { ...adminSession, sessionExpiresAt: new Date(start.getTime() + 7_200_000).toISOString() };
  let refreshes = 0;
  await page.clock.install({ time: start });
  await stubApi(page, {
    'POST /api/v1/auth/login': session,
    'POST /api/v1/auth/refresh': () => { refreshes++; return session; },
    'GET /api/v1/admin/dashboard': {},
    'GET /api/v1/notifications': [],
  });
  await page.goto(`${origin}/entrar`);
  await page.locator('cvp-login input[type=email]').fill(session.user.email);
  await page.locator('#login-password').fill('Fixture!8pass');
  await page.locator('cvp-login button[type=submit]').click();
  await expect(page).toHaveURL(`${origin}/admin`);
  await page.reload();
  await expect(page.locator('cvp-admin-dashboard')).toBeVisible();
  expect(refreshes).toBe(1);

  await page.clock.fastForward(7_140_000);
  await expect(page.locator('cvp-admin-dashboard')).toBeVisible();
  await page.clock.fastForward(60_001);
  await expect(page).toHaveURL(/\/entrar\?returnUrl=/);
  await expect(page.locator('.session-notice [role=status]')).toHaveText('Your session has ended. Sign in again to continue.');
  expect(await page.evaluate(() => localStorage.getItem('cvp_has_session'))).toBeNull();
});

test('o retorno após a expiração do cookie mostra o aviso', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
  });
  await page.route('**/api/v1/auth/refresh', route => route.fulfill({
    status: 401, json: { error: { code: 'REFRESH_TOKEN_REQUIRED', message: 'Session ended.' } },
  }));
  await page.goto(origin);
  await expect(page.locator('cvp-home')).toBeVisible();
  await expect(page.locator('.session-notice [role=status]')).toHaveText('Your session has ended. Sign in again to continue.');
  await page.getByRole('button', { name: 'Dismiss warning' }).click();
  await expect(page.locator('.session-notice')).toHaveCount(0);
});

test('sair da conta limpa a sessão e volta à home sem aviso', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, {
    'POST /api/v1/auth/refresh': adminSession,
    'POST /api/v1/auth/logout': {},
    'GET /api/v1/admin/dashboard': {},
    'GET /api/v1/notifications': [],
    'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
  });
  await page.goto(`${origin}/admin`);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator('.session-notice')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('cvp_has_session'))).toBeNull();
});

test('o menu móvel da home permite sair da conta e voltar às opções de visitante', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  let signOuts = 0;
  await stubApi(page, {
    'POST /api/v1/auth/refresh': { ...adminSession, user: { ...adminSession.user, role: 'customer' } },
    'POST /api/v1/auth/logout': () => { signOuts++; return {}; },
    'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
  });
  await page.goto(origin);
  const openMenu = page.locator('button[aria-controls="mobile-menu"]');
  const drawer = page.locator('#mobile-menu');
  await openMenu.click();
  await expect(drawer.getByRole('link', { name: 'My dashboard' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Sign out' }).click();
  await expect(drawer).not.toBeVisible();
  await expect(page.locator('.session-notice')).toHaveCount(0);
  expect(signOuts).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('cvp_has_session'))).toBeNull();
  await openMenu.click();
  await expect(drawer.getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
});

test('erros de login da API são exibidos no idioma do formulário', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cvp.language', 'fr'));
  await page.route('**/api/v1/auth/login', route => route.fulfill({
    status: 401,
    json: { error: { code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha incorretos.' } },
  }));
  await page.goto(`${origin}/entrar`);
  await page.locator('input[type=email]').fill('fixture@example.invalid');
  await page.locator('input[type=password]').fill('fixture-password');
  await page.locator('form button[type=submit]').click();
  await expect(page.getByRole('alert').locator('span')).toHaveText('Adresse e-mail ou mot de passe incorrect.');
});

for (const [hasSession, description] of [
  [false, 'depois do cadastro a confirmação usa o endereço cadastrado'],
  [true, 'um novo cadastro usa o endereço novo quando outra conta está aberta'],
]) {
  test(description, async ({ page }) => {
    if (hasSession) await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
    const email = 'new-customer@example.invalid';
    const account = { id: 'new-customer', name: 'Fixture Customer', email, role: 'customer', emailVerified: true };
    const verifiedSession = { ...adminSession, user: account };
    let activeSession = adminSession;
    const resend = [];
    const proof = [];
    await stubApi(page, {
      'POST /api/v1/auth/refresh': () => activeSession,
      'POST /api/v1/auth/register/customer': {
        user: { ...account, emailVerified: false },
      },
      'POST /api/v1/auth/email/resend': (request) => {
        resend.push(request.postDataJSON());
        return {};
      },
      'POST /api/v1/auth/email/verify': (request) => {
        proof.push(request.postDataJSON());
        activeSession = verifiedSession;
        return verifiedSession;
      },
      'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
    });
    await page.goto(`${origin}/cadastro`);
    const register = page.locator('cvp-register form');
    const create = register.locator('[type=submit]');
    await expect(create).toBeDisabled();
    const name = register.locator('[name=name]');
    await name.fill('Fixture Customer');
    await register.locator('[name=email]').fill(email);
    await register.locator('[name=phone]').fill('+32 471 23 45 67');
    await register.locator('[name=password]').fill('Fixture!8pass');
    const confirmationInput = register.locator('[name=confirmation]');
    await confirmationInput.fill('Fixture!8pass');
    await expect(create).toBeDisabled();
    await register.locator('[name=terms]').check();
    await expect(create).toBeEnabled();
    await name.fill('   ');
    await expect(create).toBeDisabled();
    await name.fill('Fixture Customer');
    await confirmationInput.fill('Different!8pass');
    await expect(create).toBeDisabled();
    await confirmationInput.fill('Fixture!8pass');
    await expect(create).toBeEnabled();
    await create.click();
    await expect(page).toHaveURL(`${origin}/verificar-email`);
    await page.reload();

    const confirmation = page.locator('cvp-verify-email');
    await expect(confirmation.locator('.verification-address')).toHaveText(email);
    await expect(confirmation.locator('input')).toHaveCount(1);
    await confirmation.getByRole('button', { name: 'Resend verification email' }).click();
    await expect(confirmation.getByRole('status')).toHaveText('New code and link requested.');
    expect(resend).toMatchObject([{ email }]);

    await confirmation.getByRole('textbox', { name: 'Confirmation code' }).fill('012345');
    await confirmation.getByRole('button', { name: 'Confirm code' }).click();
    await expect(page).toHaveURL(`${origin}/`);
    expect(proof).toEqual([{ email, code: '012345' }]);
    await expect(page.locator('.user-shortcut')).toHaveAttribute('href', '/conta');
    await page.reload();
    await expect(page.locator('.user-shortcut')).toHaveAttribute('href', '/conta');
  });
}

test('o login de cliente pendente leva à confirmação sem abrir uma sessão', async ({ page }) => {
  const user = { id: 'pending-customer', name: 'Pending Customer', email: 'pending@example.invalid', role: 'customer', emailVerified: false };
  const session = { ...adminSession, user: { ...user, emailVerified: true } };
  const proof = [];
  await stubApi(page, {
    'POST /api/v1/auth/email/verify': (request) => {
      proof.push(request.postDataJSON());
      return session;
    },
    'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
  });
  await page.route('**/api/v1/auth/login', route => route.fulfill({
    status: 403,
    json: { error: { code: 'EMAIL_VERIFICATION_REQUIRED', message: 'Confirme seu e-mail para realizar esta ação.' } },
  }));
  await page.goto(`${origin}/verificar-email`);
  await expect(page).toHaveURL(`${origin}/entrar`);
  const login = page.locator('cvp-login form');
  await login.locator('input[type=email]').fill(user.email);
  await login.locator('input[type=password]').fill('Fixture!8pass');
  await login.locator('button[type=submit]').click();
  await expect(page).toHaveURL(`${origin}/verificar-email`);
  expect(await page.evaluate(() => localStorage.getItem('cvp_has_session'))).toBeNull();
  await page.reload();

  const confirmation = page.locator('cvp-verify-email');
  await expect(confirmation.locator('.verification-address')).toHaveText(user.email);
  await expect(confirmation.locator('input')).toHaveCount(1);
  await confirmation.getByRole('textbox', { name: 'Confirmation code' }).fill('735001');
  await confirmation.getByRole('button', { name: 'Confirm code' }).click();
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator('.user-shortcut')).toHaveAttribute('href', '/conta');
  expect(proof).toEqual([{ email: user.email, code: '735001' }]);
  expect(await page.evaluate(() => localStorage.getItem('cvp_has_session'))).toBe('1');
});

test('a área do cliente exige confirmação mesmo quando há uma sessão anterior', async ({ page }) => {
  const user = { id: 'pending-customer', name: 'Pending Customer', email: 'pending@example.invalid', role: 'customer', emailVerified: false };
  await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
  await stubApi(page, { 'POST /api/v1/auth/refresh': { ...adminSession, user } });
  await page.goto(`${origin}/conta`);
  await expect(page).toHaveURL(`${origin}/verificar-email`);
  await expect(page.locator('.verification-address')).toHaveText(user.email);
});

test('o link de confirmação abre a home com a conta conectada', async ({ page }) => {
  const token = 'a'.repeat(64);
  const user = { id: 'linked-customer', name: 'Link Customer', email: 'link@example.invalid', role: 'customer', emailVerified: true };
  const proof = [];
  await stubApi(page, {
    'POST /api/v1/auth/email/verify': (request) => {
      proof.push(request.postDataJSON());
      return { ...adminSession, user };
    },
    'GET /api/v1/home': { services: [], categories: [], professionals: [], promotions: [] },
  });
  await page.goto(`${origin}/verificar-email#token=${token}`);
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator('.user-shortcut')).toHaveAttribute('href', '/conta');
  expect(proof).toEqual([{ token }]);
});

test('um link de confirmação expirado mantém a conta desconectada', async ({ page }) => {
  await page.route('**/api/v1/auth/email/verify', route => route.fulfill({
    status: 422,
    json: { error: { code: 'INVALID_VERIFICATION_TOKEN', message: 'O link de verificação é inválido ou expirou.' } },
  }));
  await page.goto(`${origin}/verificar-email#token=${'b'.repeat(64)}`);
  await expect(page.locator('cvp-verify-email').getByRole('alert')).toHaveText('The verification link is invalid or has expired.');
  expect(await page.evaluate(() => localStorage.getItem('cvp_has_session'))).toBeNull();
});

test('o vídeo da campanha carrega perto da tela e só toca quando aparece', async ({ page }) => {
  const url = fixtureUrl(60);
  await page.setViewportSize({ width: 1280, height: 360 });
  await stubApi(page, {
    'GET /api/v1/home': {
      services: [], categories: [], professionals: [],
      promotions: [{
        id: 'video', title: 'Fixture video campaign', mediaType: 'video', imageUrl: url,
        mediaFrame: { layout: 'background', fit: 'cover', size: 100, x: 50, y: 50, posterUrl: '/images/promo-laundry-discount-v1.webp' },
      }],
    },
  });
  await page.goto(origin);
  const video = page.locator('.home-discount-banner video');
  await expect(video).toHaveAttribute('poster', '/images/promo-laundry-discount-v1.webp');
  const scrollToGap = (gap) => video.evaluate((element, gap) => {
    window.scrollBy({ top: element.getBoundingClientRect().top - innerHeight - gap, behavior: 'instant' });
  }, gap);
  expect(await video.evaluate((element) => element.getBoundingClientRect().top - innerHeight)).toBeGreaterThan(240);
  await expect(video).not.toHaveAttribute('src', /./);

  await scrollToGap(170);
  await expect(video).toHaveAttribute('src', url);
  await expect(video).toHaveAttribute('preload', 'metadata');
  await expect.poll(() => video.evaluate((element) => element.readyState)).toBeGreaterThanOrEqual(1);
  await expect(video).toHaveJSProperty('paused', true);

  await scrollToGap(-70);
  await expect(video).toHaveAttribute('preload', 'auto');
  await expect.poll(() => video.evaluate((element) => element.currentTime)).toBeGreaterThan(0);
  await expect(video).toHaveJSProperty('paused', false);

  await scrollToGap(170);
  await expect(video).toHaveJSProperty('paused', true);
});

test('a home mantém cada campanha por um minuto e alterna vídeo e imagem', async ({ page }) => {
  const campaign = { active: true, backgroundColor: '#096653', textColor: '#ffffff', ctaUrl: '/produtos', ctaLabel: 'Store' };
  await stubApi(page, {
    'GET /api/v1/home': {
      services: [], categories: [], professionals: [],
      promotions: [
        { ...campaign, id: 'video-first', title: 'Fixture video campaign', mediaType: 'video', imageUrl: fixtureUrl(60), videoDurationMs: 60_000 },
        { ...campaign, id: 'static-second', title: 'Fixture image campaign', mediaType: 'image', imageUrl: '/images/promo-laundry-discount-v1.webp' },
      ],
    },
  });
  await page.addInitScript(() => { Math.random = () => 0; });
  const start = new Date('2026-11-24T12:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 500));
  await page.goto(origin);

  const banner = page.locator('.home-discount-banner');
  const heading = banner.getByRole('heading', { level: 3 });
  await expect.poll(async () => {
    await page.clock.runFor(20);
    return (await heading.allTextContents())[0];
  }).toBe('Fixture video campaign');
  await page.clock.runFor(100);
  await expect(banner.locator('video')).toHaveCount(1);
  await expect(banner.locator('video[controls]')).toHaveCount(0);
  await expect(page.locator('.home-deals button')).toHaveCount(0);

  await page.clock.fastForward(59_000);
  await expect(heading).toHaveText('Fixture video campaign');
  // Advance through the boundary and let Angular flush its scheduled render.
  await page.clock.runFor(1_100);
  await expect(heading).toHaveText('Fixture image campaign');
  await expect(banner.locator('video')).toHaveCount(0);
  await expect(banner.locator('.home-discount-art img')).toHaveCount(1);

  await page.clock.fastForward(59_000);
  await expect(heading).toHaveText('Fixture image campaign');
  await page.clock.runFor(1_100);
  await expect(heading).toHaveText('Fixture video campaign');
});

for (const source of ['arquivo', 'link']) {
  test(`o editor aceita 60 segundos e rejeita 61 no vídeo por ${source}`, async ({ page }) => {
    const saves = [];
    let uploads = 0;
    await page.addInitScript(() => localStorage.setItem('cvp_has_session', '1'));
    await stubApi(page, {
      'POST /api/v1/auth/refresh': adminSession,
      'GET /api/v1/admin/promotions': [],
      'GET /api/v1/admin/products': [],
      'GET /api/v1/notifications': [],
      'POST /api/v1/admin/promotion-media': () => {
        uploads++;
        return { url: fixtureUrl(60), mediaType: 'video', videoDurationMs: null };
      },
      'POST /api/v1/admin/promotions': (request) => {
        saves.push(request.postDataJSON());
        return { id: 'fixture-campaign' };
      },
    });
    await page.goto(`${origin}/admin/conteudo`);
    const editor = page.locator('cvp-admin-store');
    await editor.getByRole('button', { name: 'Add campaign' }).click();
    const form = editor.locator('form.admin-editor-form');
    await form.locator('[name="promotionTitle"]').fill('Browser fixture campaign');
    await expect(form.getByText('Each video can be up to 1 minute long.', { exact: false })).toBeVisible();
    const selectVideo = async (length) => {
      if (source === 'arquivo') {
        await form.locator('input[type="file"][accept*="video/webm"]').setInputFiles(fixtureFile(length));
      } else {
        await form.locator('[name="promotionMediaType"]').selectOption('video');
        await form.locator('[name="promotionImage"]').fill(fixtureUrl(length));
      }
    };
    const save = form.getByRole('button', { name: 'Save campaign' });
    await selectVideo(61);
    await save.click();
    await expect(editor.getByRole('alert')).toHaveText('Campaign videos must be no longer than 1 minute.');
    expect(saves).toHaveLength(0);
    expect(uploads).toBe(0);

    await selectVideo(60);
    await save.click();
    await expect(editor.getByText('Campaign saved.', { exact: true })).toBeVisible();
    expect(saves).toMatchObject([{ mediaType: 'video', imageUrl: fixtureUrl(60), videoDurationMs: 60_000 }]);
    expect(uploads).toBe(source === 'arquivo' ? 1 : 0);
  });
}
