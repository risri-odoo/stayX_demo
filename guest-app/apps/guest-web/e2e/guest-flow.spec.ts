import { expect, test } from '@playwright/test';

const DEMO_QR = '/r/stayx-demo-grand-plaza-room-508-token-v1';
const DEMO_PIN = '4826';

test.describe('StayX Guest PWA Mobile E2E (Refined UX)', () => {
  test('full journey: no bottom nav, dynamic dining filters, multi-item cart, confirmation, amenities, phone, quick-request back nav', async ({
    page,
  }) => {
    const capture = test.info().project.name === 'iphone-17-pro-canvas';

    // 1. QR Entry -> PIN (verifies demo phone link)
    await page.goto(DEMO_QR);
    await expect(page.getByTestId('pin-digit-0')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('pin-reception-phone')).toHaveAttribute('href', 'tel:+919876543210');
    await expect(page.getByTestId('pin-reception-phone')).toContainText('+91 98765 43210');

    // 2. Wrong PIN shows error
    for (let i = 0; i < 4; i++) {
      await page.getByTestId(`pin-digit-${i}`).fill('0');
    }
    await page.getByTestId('pin-verify-btn').click();
    await expect(page.getByTestId('pin-error')).toBeVisible();

    // 3. Valid PIN -> Welcome -> Language -> Home
    for (let i = 0; i < 4; i++) {
      await page.getByTestId(`pin-digit-${i}`).fill(DEMO_PIN[i]);
    }
    await page.getByTestId('pin-verify-btn').click();
    await page.waitForURL('**/language', { timeout: 10_000 });
    await page.getByTestId('lang-option-en').click();
    await page.getByTestId('language-continue-btn').click();

    // 4. Home Dashboard — NO bottom nav, zero horizontal overflow
    await expect(page.getByTestId('home-greeting')).toContainText('Alex');
    await expect(page.locator('nav[aria-label="Primary navigation"]')).toHaveCount(0);
    await expect(page.getByTestId('home-requests-link')).toBeVisible();
    await expect(page.getByTestId('home-chat-link')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-home.png' });
    }

    // 5. Home Quick Request Back Navigation
    // 5a. Water -> close modal -> Back -> Home
    await page.getByTestId('quick-water').click();
    await expect(page.getByTestId('amenity-modal-close')).toBeVisible();
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-amenity-modal.png' });
    }
    await page.getByTestId('amenity-modal-close').click();
    await expect(page.getByTestId('amenity-card-BOTTLED_WATER')).toBeVisible();
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-amenities.png' });
    }
    await page.getByTestId('header-back-btn').click();
    await page.waitForURL('**/home');

    // 5b. Towels -> close modal -> Back -> Home (plus browser Back check)
    await page.getByTestId('quick-towels').click();
    await expect(page.getByTestId('amenity-modal-close')).toBeVisible();
    await page.getByTestId('amenity-modal-close').click();
    await page.getByTestId('header-back-btn').click();
    await page.waitForURL('**/home');

    // Browser Back consistency check (Home -> Clean Room -> browser Back -> Home)
    await page.getByTestId('quick-cleanRoom').click();
    await expect(page.getByTestId('hk-submit-btn')).toBeVisible();
    await page.goBack();
    await page.waitForURL('**/home');

    // 5c. Clean Room -> Back -> Home
    await page.getByTestId('quick-cleanRoom').click();
    await expect(page.getByTestId('hk-submit-btn')).toBeVisible();
    await page.getByTestId('header-back-btn').click();
    await page.waitForURL('**/home');

    // 5d. Late Checkout -> Back -> Home
    await page.getByTestId('quick-lateCheckout').click();
    await expect(page.getByTestId('chat-input')).toBeVisible();
    await expect(page.getByText('+91 98765 43210')).toBeVisible();
    await page.getByTestId('header-back-btn').click();
    await page.waitForURL('**/home');

    // 6. Dynamic In-Room Dining Filters
    await page.getByTestId('dept-dining').click();
    await expect(page.getByTestId('menu-item-MASALA_OMELETTE')).toBeVisible();
    await expect(page.getByTestId('menu-item-ALOO_PARATHA')).toBeVisible();
    await expect(page.getByTestId('menu-item-PANEER_TIKKA')).toBeVisible();
    await expect(page.getByTestId('menu-item-CHICKEN_BIRYANI')).toBeVisible();

    // Breakfast -> ONLY 2 items
    await page.getByTestId('meal-filter-BREAKFAST').click();
    await expect(page.getByTestId('menu-item-MASALA_OMELETTE')).toBeVisible();
    await expect(page.getByTestId('menu-item-ALOO_PARATHA')).toBeVisible();
    await expect(page.getByTestId('menu-item-PANEER_TIKKA')).toHaveCount(0);
    await expect(page.getByTestId('menu-item-CHICKEN_BIRYANI')).toHaveCount(0);

    // Lunch -> ONLY 2 items
    await page.getByTestId('meal-filter-LUNCH').click();
    await expect(page.getByTestId('menu-item-PANEER_TIKKA')).toBeVisible();
    await expect(page.getByTestId('menu-item-CHICKEN_BIRYANI')).toBeVisible();
    await expect(page.getByTestId('menu-item-MASALA_OMELETTE')).toHaveCount(0);
    await expect(page.getByTestId('menu-item-ALOO_PARATHA')).toHaveCount(0);

    // Dinner -> ONLY 2 items
    await page.getByTestId('meal-filter-DINNER').click();
    await expect(page.getByTestId('menu-item-PANEER_TIKKA')).toBeVisible();
    await expect(page.getByTestId('menu-item-CHICKEN_BIRYANI')).toBeVisible();
    await expect(page.getByTestId('menu-item-MASALA_OMELETTE')).toHaveCount(0);

    // Search empty state & reset
    await page.getByTestId('dining-search').fill('ZZZ');
    await expect(page.getByTestId('dining-empty-state')).toBeVisible();
    await page.getByTestId('reset-filters-btn').click();

    // Filter to Breakfast, Add Masala Omelette -> Confirmation Screen -> Add Recommendation -> Continue Ordering preserves BREAKFAST
    await page.getByTestId('meal-filter-BREAKFAST').click();
    await page.getByTestId('add-btn-MASALA_OMELETTE').click();
    await expect(page.getByTestId('item-added-banner')).toBeVisible();
    await expect(page.getByTestId('recommendations-section')).toBeVisible();
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-item-added.png' });
    }
    await page.getByTestId('rec-add-CHICKEN_BIRYANI').click();
    await expect(page.getByTestId('added-screen-cart-total')).toContainText('900');

    // Continue Ordering returns to Breakfast filter with sticky View Cart visible without scrolling
    await page.getByTestId('continue-ordering-btn').click();
    await expect(page).toHaveURL(/meal=BREAKFAST/);
    await expect(page.getByTestId('menu-item-MASALA_OMELETTE')).toBeVisible();
    await expect(page.getByTestId('menu-item-PANEER_TIKKA')).toHaveCount(0);
    await expect(page.getByTestId('sticky-view-cart-btn')).toBeInViewport();
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-dining-sticky.png' });
    }

    // View Cart shows BOTH items (₹280 + ₹620 = ₹900 subtotal, ₹1,035 grand total)
    await page.getByTestId('sticky-view-cart-btn').click();
    await expect(page.getByTestId('cart-line-MASALA_OMELETTE')).toBeVisible();
    await expect(page.getByTestId('cart-line-CHICKEN_BIRYANI')).toBeVisible();
    await expect(page.getByTestId('cart-subtotal')).toContainText('900');
    await expect(page.getByTestId('cart-grand-total')).toContainText('1,035');
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-cart.png' });
    }

    // Complete Dining Order
    await page.getByTestId('choose-delivery-btn').click();
    await page.getByTestId('continue-checkout-btn').click();
    await page.getByTestId('place-order-btn').click();
    await expect(page.getByTestId('order-placed-title')).toBeVisible({ timeout: 10_000 });

    // 7. SOS screen displays configurable demo phone + clickable tel: link
    await page.getByTestId('track-order-btn').click();
    await page.getByTestId('header-sos-btn').click();
    await expect(page.getByTestId('emergency-call-btn')).toHaveAttribute('href', 'tel:+919876543210');
    await expect(page.getByTestId('emergency-call-btn')).toContainText('+91 98765 43210');
    if (capture) {
      await page.screenshot({ path: 'test-results/refined-emergency.png' });
    }
  });
});
