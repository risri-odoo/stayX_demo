import { prisma } from '../src/database/prisma.js';
import { env } from '../src/config/env.js';
import { hashPin, hashQrToken } from '../src/utils/crypto.js';

/**
 * Deterministic demo values strictly marked `isDemo: true` so they can never
 * enter live HMS/POS/Excel production exports.
 */
export const DEMO_QR_TOKEN_ROOM_508 = 'stayx-demo-grand-plaza-room-508-token-v1';
export const DEMO_PIN_ROOM_508 = '4826';

async function seed() {
  if (!env.enableDemoSeed && env.isProd) {
    console.log('Skipping demo seed in production (ENABLE_DEMO_SEED=false).');
    return;
  }

  console.log('Seeding StayX demo hotel: Grand Plaza · Room 508 · Alex Morgan...');

  const hotel = await prisma.hotel.upsert({
    where: { code: 'GRAND_PLAZA' },
    update: {
      name: 'Grand Plaza',
      propertyId: 'haip-demo-grand-plaza',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      currencySymbol: '₹',
      receptionPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      emergencyPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      wifiSsid: 'GrandPlaza-Guest',
      wifiPassword: 'StayX2026!',
      defaultCheckoutTime: '11 AM',
      gstRatePercent: 5,
      serviceChargePercent: 10,
      slaAcceptanceSeconds: 60,
      receptionOnline: true,
      isDemo: true,
    },
    create: {
      code: 'GRAND_PLAZA',
      propertyId: 'haip-demo-grand-plaza',
      name: 'Grand Plaza',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      currencySymbol: '₹',
      defaultLanguage: 'en',
      receptionPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      emergencyPhone: process.env.VITE_DEMO_RECEPTION_PHONE || '+919876543210',
      wifiSsid: 'GrandPlaza-Guest',
      wifiPassword: 'StayX2026!',
      defaultCheckoutTime: '11 AM',
      gstRatePercent: 5,
      serviceChargePercent: 10,
      slaAcceptanceSeconds: 60,
      receptionOnline: true,
      isDemo: true,
    },
  });

  // Rooms
  const room508 = await prisma.room.upsert({
    where: { hotelId_roomNumber: { hotelId: hotel.id, roomNumber: '508' } },
    update: { isActive: true, roomType: 'Deluxe King Suite', floor: '5' },
    create: {
      hotelId: hotel.id,
      propertyId: hotel.propertyId,
      roomNumber: '508',
      floor: '5',
      roomType: 'Deluxe King Suite',
      wifiSsid: 'GrandPlaza-Guest',
      wifiPassword: 'StayX2026!',
    },
  });

  const room509 = await prisma.room.upsert({
    where: { hotelId_roomNumber: { hotelId: hotel.id, roomNumber: '509' } },
    update: { isActive: true, roomType: 'Executive Twin', floor: '5' },
    create: {
      hotelId: hotel.id,
      propertyId: hotel.propertyId,
      roomNumber: '509',
      floor: '5',
      roomType: 'Executive Twin',
    },
  });

  // Room QR Tokens (only hash stored in DB)
  const qr508Hash = hashQrToken(DEMO_QR_TOKEN_ROOM_508);
  await prisma.roomQRToken.upsert({
    where: { tokenHash: qr508Hash },
    update: { isRevoked: false, revokedAt: null },
    create: {
      hotelId: hotel.id,
      roomId: room508.id,
      propertyId: hotel.propertyId,
      tokenHash: qr508Hash,
      label: 'Room 508 Demo Stand',
    },
  });

  const qr509Hash = hashQrToken('stayx-demo-grand-plaza-room-509-token-v1');
  await prisma.roomQRToken.upsert({
    where: { tokenHash: qr509Hash },
    update: { isRevoked: false, revokedAt: null },
    create: {
      hotelId: hotel.id,
      roomId: room509.id,
      propertyId: hotel.propertyId,
      tokenHash: qr509Hash,
      label: 'Room 509 Demo Stand',
    },
  });

  // Reservation & Active Guest Session for Alex Morgan (Room 508)
  const now = new Date();
  const checkOut = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const reservation = await prisma.reservationReference.upsert({
    where: {
      hotelId_externalReservationId: {
        hotelId: hotel.id,
        externalReservationId: 'DEMO-RES-508',
      },
    },
    update: {
      guestName: 'Alex Morgan',
      status: 'CHECKED_IN',
      checkOutAtUtc: checkOut,
      checkoutDisplayTime: '11 AM',
      isDemo: true,
    },
    create: {
      hotelId: hotel.id,
      roomId: room508.id,
      propertyId: hotel.propertyId,
      externalReservationId: 'DEMO-RES-508',
      pmsFolioId: null,
      guestId: 'demo-guest-alex-morgan',
      guestName: 'Alex Morgan',
      guestEmail: 'alex.morgan@example.com',
      checkInAtUtc: now,
      checkOutAtUtc: checkOut,
      checkoutDisplayTime: '11 AM',
      status: 'CHECKED_IN',
      isDemo: true,
    },
  });

  const existingSession = await prisma.guestSession.findFirst({
    where: { hotelId: hotel.id, roomId: room508.id, reservationId: reservation.id },
  });
  const pinHash = await hashPin(DEMO_PIN_ROOM_508);
  const session = existingSession
    ? await prisma.guestSession.update({
        where: { id: existingSession.id },
        data: {
          pinHash,
          isActive: true,
          clearedAtUtc: null,
          clearedReason: null,
          failedPinAttempts: 0,
          pinLockedUntilUtc: null,
          expiresAtUtc: checkOut,
          isDemo: true,
        },
      })
    : await prisma.guestSession.create({
        data: {
          hotelId: hotel.id,
          roomId: room508.id,
          reservationId: reservation.id,
          propertyId: hotel.propertyId,
          guestId: reservation.guestId,
          guestName: reservation.guestName,
          pinHash,
          language: 'en',
          isActive: true,
          expiresAtUtc: checkOut,
          isDemo: true,
        },
      });

  // Menu Categories
  const catDefs = [
    {
      code: 'MAIN_COURSE',
      name: 'Main Course',
      sortOrder: 1,
      translations: {
        en: 'Main Course',
        hi: 'मुख्य भोजन',
        gu: 'મુખ્ય ભોજન',
        fr: 'Plat principal',
        de: 'Hauptgericht',
        ja: 'メイン料理',
        zh: '主菜',
        es: 'Plato principal',
      },
    },
    {
      code: 'BREADS',
      name: 'Breads',
      sortOrder: 2,
      translations: {
        en: 'Breads',
        hi: 'रोटी और पराठे',
        gu: 'રોટલી અને પરોઠા',
        fr: 'Pains',
        de: 'Brote',
        ja: 'ブレッド',
        zh: '面饼',
        es: 'Panes',
      },
    },
    {
      code: 'STARTERS',
      name: 'Starters',
      sortOrder: 3,
      translations: {
        en: 'Starters',
        hi: 'स्टार्टर्स',
        gu: 'સ્ટાર્ટર્સ',
        fr: 'Entrées',
        de: 'Vorspeisen',
        ja: '前菜',
        zh: '前菜',
        es: 'Entrantes',
      },
    },
    {
      code: 'DESSERTS',
      name: 'Desserts',
      sortOrder: 4,
      translations: {
        en: 'Desserts',
        hi: 'मिठाइयाँ',
        gu: 'મીઠાઈ',
        fr: 'Desserts',
        de: 'Desserts',
        ja: 'デザート',
        zh: '甜点',
        es: 'Postres',
      },
    },
  ];

  const categoryMap: Record<string, string> = {};
  for (const c of catDefs) {
    const record = await prisma.menuCategory.upsert({
      where: { hotelId_code: { hotelId: hotel.id, code: c.code } },
      update: { name: c.name, translations: c.translations, sortOrder: c.sortOrder },
      create: {
        hotelId: hotel.id,
        code: c.code,
        name: c.name,
        translations: c.translations,
        sortOrder: c.sortOrder,
      },
    });
    categoryMap[c.code] = record.id;
  }

  // Menu Items matching StayX_Guest_PWA_Final_Design_v8.pdf
  const menuItems = [
    {
      code: 'MASALA_OMELETTE',
      categoryCode: 'STARTERS',
      name: 'Masala Omelette',
      description: 'Three-egg omelette, onion, chilli, toast.',
      price: 280,
      mealTypes: ['BREAKFAST'],
      imageUrl: '/images/menu/masala-omelette.jpg',
      isVegetarian: false,
      isBestseller: false,
      isAvailable: true,
      servingInfo: 'Serves 1',
      prepTimeLabel: '15–20 min',
      prepTimeMinutes: 18,
      allergens: 'Eggs, gluten, dairy',
      sortOrder: 1,
      translations: {
        en: { name: 'Masala Omelette', description: 'Three-egg omelette, onion, chilli, toast.' },
        hi: { name: 'मसाला ऑमलेट', description: 'तीन अंडे का ऑमलेट, प्याज, मिर्च और टोस्ट।' },
        gu: { name: 'મસાલા ઓમલેટ', description: 'ત્રણ ઈંડાનું ઓમલેટ, ડુંગળી, મરચું અને ટોસ્ટ.' },
        fr: { name: 'Omelette Masala', description: 'Omelette aux trois œufs, oignon, piment, toast.' },
        de: { name: 'Masala-Omelett', description: 'Drei-Eier-Omelett, Zwiebel, Chili, Toast.' },
        ja: { name: 'マサラオムレツ', description: '卵3個のオムレツ、玉ねぎ、チリ、トースト付き。' },
        zh: { name: '玛萨拉煎蛋卷', description: '三蛋煎蛋卷，洋葱、辣椒与吐司。' },
        es: { name: 'Tortilla Masala', description: 'Tortilla de tres huevos, cebolla, chile y tostadas.' },
      },
    },
    {
      code: 'ALOO_PARATHA',
      categoryCode: 'BREADS',
      name: 'Aloo Paratha',
      description: 'Stuffed flatbread, curd, pickle.',
      price: 240,
      mealTypes: ['BREAKFAST'],
      imageUrl: '/images/menu/aloo-paratha.jpg',
      isVegetarian: true,
      isBestseller: true,
      isAvailable: true,
      servingInfo: 'Serves 1',
      prepTimeLabel: '15–20 min',
      prepTimeMinutes: 20,
      allergens: 'Gluten, dairy',
      sortOrder: 2,
      translations: {
        en: { name: 'Aloo Paratha', description: 'Stuffed flatbread, curd, pickle.' },
        hi: { name: 'आलू पराठा', description: 'भरवां पराठा, दही और अचार।' },
        gu: { name: 'આલૂ પરોઠા', description: 'ભરેલું પરોઠું, દહીં અને અથાણું.' },
        fr: { name: 'Aloo Paratha', description: 'Pain plat farci, yaourt et pickles.' },
        de: { name: 'Aloo Paratha', description: 'Gefülltes Fladenbrot, Joghurt, Pickles.' },
        ja: { name: 'アルーパラタ', description: 'スパイス入りポテトの平パン、ヨーグルトとピクルス添え。' },
        zh: { name: '土豆馅饼', description: '香煎土豆馅饼，配酸奶与腌菜。' },
        es: { name: 'Aloo Paratha', description: 'Pan plano relleno con yogur y encurtidos.' },
      },
    },
    {
      code: 'PANEER_TIKKA',
      categoryCode: 'STARTERS',
      name: 'Paneer Tikka',
      description: 'Tandoor-grilled cottage cheese.',
      price: 420,
      mealTypes: ['LUNCH', 'DINNER'],
      imageUrl: '/images/menu/paneer-tikka.jpg',
      isVegetarian: true,
      isBestseller: true,
      isAvailable: true,
      servingInfo: 'Serves 2',
      prepTimeLabel: '20–25 min',
      prepTimeMinutes: 25,
      allergens: 'Dairy',
      sortOrder: 3,
      translations: {
        en: { name: 'Paneer Tikka', description: 'Tandoor-grilled cottage cheese.' },
        hi: { name: 'पनीर टिक्का', description: 'तंदूर में भुना हुआ पनीर।' },
        gu: { name: 'પનીર ટિક્કા', description: 'તંદૂરમાં શેકેલું પનીર.' },
        fr: { name: 'Paneer Tikka', description: 'Fromage frais grillé au tandoor.' },
        de: { name: 'Paneer Tikka', description: 'Im Tandoor gegrillter Hüttenkäse.' },
        ja: { name: 'パニールティッカ', description: 'タンドールで焼き上げたカッテージチーズ。' },
        zh: { name: '烤奶酪块', description: '坦都里炭烤印度奶酪。' },
        es: { name: 'Paneer Tikka', description: 'Queso fresco asado al tandoor.' },
      },
    },
    {
      code: 'CHICKEN_BIRYANI',
      categoryCode: 'MAIN_COURSE',
      name: 'Chicken Biryani',
      description: 'Dum-cooked basmati, raita, salan.',
      price: 620,
      mealTypes: ['LUNCH', 'DINNER'],
      imageUrl: '/images/menu/chicken-biryani.jpg',
      isVegetarian: false,
      isBestseller: true,
      isAvailable: true,
      servingInfo: 'Serves 1',
      prepTimeLabel: '20–25 min',
      prepTimeMinutes: 25,
      allergens: 'May contain dairy, gluten, nuts',
      sortOrder: 4,
      translations: {
        en: { name: 'Chicken Biryani', description: 'Dum-cooked basmati, raita, salan.' },
        hi: { name: 'चिकन बिरयानी', description: 'दम-पकी बासमती बिरयानी, रायता और सालन।' },
        gu: { name: 'ચિકન બિરયાની', description: 'દમ-કુક્ડ બાસમતી, રાયતું અને સાલન.' },
        fr: { name: 'Biryani au Poulet', description: 'Riz basmati mijoté, raita et salan.' },
        de: { name: 'Hähnchen-Biryani', description: 'Dum-gekochter Basmati, Raita, Salan.' },
        ja: { name: 'チキンビリヤニ', description: 'ダム製法バスマティライス、ライタとサラン付き。' },
        zh: { name: '鸡肉香饭', description: '焖煮印度香米，配酸奶黄瓜与酱汁。' },
        es: { name: 'Biryani de Pollo', description: 'Arroz basmati cocido al vapor, raita y salan.' },
      },
    },
    {
      code: 'CHOCOLATE_BROWNIE',
      categoryCode: 'DESSERTS',
      name: 'Chocolate Brownie',
      description: 'Warm dark chocolate walnut brownie with vanilla scoop.',
      price: 320,
      mealTypes: ['LUNCH', 'DINNER'],
      imageUrl: '/images/menu/chocolate-brownie.jpg',
      isVegetarian: true,
      isBestseller: true,
      isAvailable: false,
      servingInfo: 'Serves 1',
      prepTimeLabel: '10–15 min',
      prepTimeMinutes: 15,
      allergens: 'Dairy, gluten, nuts',
      sortOrder: 5,
      translations: {
        en: { name: 'Chocolate Brownie', description: 'Warm dark chocolate walnut brownie with vanilla scoop.' },
        hi: { name: 'चॉकलेट ब्राउनी', description: 'वनीला आइसक्रीम के साथ गरमा-गरम चॉकलेट ब्राउनी।' },
        gu: { name: 'ચોકલેટ બ્રાઉની', description: 'વેનિલા આઈસ્ક્રીમ સાથે ગરમ ચોકલેટ બ્રાઉની.' },
        fr: { name: 'Brownie au Chocolat', description: 'Brownie chaud au chocolat noir et noix.' },
        de: { name: 'Schokoladen-Brownie', description: 'Warmer Schoko-Walnuss-Brownie.' },
        ja: { name: 'チョコレートブラウニー', description: '温かいダークチョコとくるみのブラウニー。' },
        zh: { name: '巧克力布朗尼', description: '温热黑巧克力核桃布朗尼配香草球。' },
        es: { name: 'Brownie de Chocolate', description: 'Brownie tibio de chocolate negro y nueces.' },
      },
    },
    {
      code: 'BUTTER_NAAN',
      categoryCode: 'BREADS',
      name: 'Garlic Butter Naan',
      description: 'Fluffy tandoor flatbread brushed with garlic butter.',
      price: 120,
      mealTypes: ['LUNCH', 'DINNER'],
      imageUrl: '/images/menu/butter-naan.jpg',
      isVegetarian: true,
      isBestseller: false,
      isAvailable: false,
      servingInfo: '2 pieces',
      prepTimeLabel: '10–15 min',
      prepTimeMinutes: 12,
      allergens: 'Gluten, dairy',
      sortOrder: 6,
      translations: {
        en: { name: 'Garlic Butter Naan', description: 'Fluffy tandoor flatbread brushed with garlic butter.' },
      },
    },
  ];

  for (const item of menuItems) {
    await prisma.menuItem.upsert({
      where: { hotelId_code: { hotelId: hotel.id, code: item.code } },
      update: {
        name: item.name,
        description: item.description,
        price: item.price,
        mealTypes: item.mealTypes,
        imageUrl: item.imageUrl,
        isVegetarian: item.isVegetarian,
        isBestseller: item.isBestseller,
        isAvailable: item.isAvailable,
        servingInfo: item.servingInfo,
        prepTimeLabel: item.prepTimeLabel,
        prepTimeMinutes: item.prepTimeMinutes,
        allergens: item.allergens,
        translations: item.translations,
        sortOrder: item.sortOrder,
        categoryId: categoryMap[item.categoryCode],
      },
      create: {
        hotelId: hotel.id,
        categoryId: categoryMap[item.categoryCode],
        code: item.code,
        name: item.name,
        description: item.description,
        price: item.price,
        currency: 'INR',
        mealTypes: item.mealTypes,
        imageUrl: item.imageUrl,
        isVegetarian: item.isVegetarian,
        isBestseller: item.isBestseller,
        isAvailable: item.isAvailable,
        servingInfo: item.servingInfo,
        prepTimeLabel: item.prepTimeLabel,
        prepTimeMinutes: item.prepTimeMinutes,
        allergens: item.allergens,
        translations: item.translations,
        sortOrder: item.sortOrder,
      },
    });
  }

  // Service Categories & Amenities (Housekeeping + Maintenance)
  const hkAmenityCat = await prisma.serviceCategory.upsert({
    where: { hotelId_code: { hotelId: hotel.id, code: 'GUEST_AMENITY' } },
    update: { name: 'Guest Supplies & Amenities' },
    create: {
      hotelId: hotel.id,
      department: 'HOUSEKEEPING',
      code: 'GUEST_AMENITY',
      name: 'Guest Supplies & Amenities',
      description: 'Request additional amenities and essentials for your room.',
      sortOrder: 1,
    },
  });

  const hkGeneralCat = await prisma.serviceCategory.upsert({
    where: { hotelId_code: { hotelId: hotel.id, code: 'GENERAL_HOUSEKEEPING' } },
    update: { name: 'General Housekeeping' },
    create: {
      hotelId: hotel.id,
      department: 'HOUSEKEEPING',
      code: 'GENERAL_HOUSEKEEPING',
      name: 'General Housekeeping',
      description: 'Request room cleaning and other housekeeping assistance.',
      sortOrder: 2,
    },
  });

  const amenities = [
    { code: 'BOTTLED_WATER', name: 'Bottled Water', desc: 'Complimentary 1L drinking water bottles.', img: '/images/amenities/water.jpg', sort: 0 },
    { code: 'BATH_TOWEL', name: 'Bath Towel', desc: 'Plush cotton bath towel delivered to your room.', img: '/images/amenities/bath-towel.jpg', sort: 1 },
    { code: 'HAND_TOWEL', name: 'Hand Towel', desc: 'Soft cotton hand towel.', img: '/images/amenities/hand-towel.jpg', sort: 2 },
    { code: 'BATH_MAT', name: 'Bath Mat', desc: 'Fresh absorbent bathroom floor mat.', img: '/images/amenities/bath-mat.jpg', sort: 3 },
    { code: 'TOOTHBRUSH_KIT', name: 'Toothbrush Kit', desc: 'Dental kit with toothbrush and toothpaste.', img: '/images/amenities/toothbrush-kit.jpg', sort: 4 },
    { code: 'SHAMPOO', name: 'Shampoo', desc: 'Botanical nourishing shampoo bottle.', img: '/images/amenities/shampoo.jpg', sort: 5 },
    { code: 'CONDITIONER', name: 'Conditioner', desc: 'Moisturizing hair conditioner bottle.', img: '/images/amenities/conditioner.jpg', sort: 6 },
    { code: 'EXTRA_PILLOW', name: 'Extra Pillow', desc: 'Delivered to your room by our housekeeping team.', img: '/images/amenities/extra-pillow.jpg', sort: 7 },
    { code: 'EXTRA_BLANKET', name: 'Extra Blanket', desc: 'Warm quilted comfort blanket.', img: '/images/amenities/extra-blanket.jpg', sort: 8 },
  ];

  for (const a of amenities) {
    await prisma.serviceItem.upsert({
      where: { hotelId_code: { hotelId: hotel.id, code: a.code } },
      update: { name: a.name, description: a.desc, imageUrl: a.img, sortOrder: a.sort, isAvailable: true },
      create: {
        hotelId: hotel.id,
        categoryId: hkAmenityCat.id,
        department: 'HOUSEKEEPING',
        code: a.code,
        name: a.name,
        description: a.desc,
        imageUrl: a.img,
        sortOrder: a.sort,
        isAvailable: true,
        billable: false,
        maxQuantity: 6,
      },
    });
  }

  for (const svc of [
    { code: 'ROOM_CLEANING', name: 'Room Cleaning', desc: 'Full room cleaning and bed making.' },
    { code: 'TURNDOWN_SERVICE', name: 'Turndown Service', desc: 'Evening room refresh and linen prep.' },
    { code: 'BED_LINEN_CHANGE', name: 'Bed Linen Change', desc: 'Replace sheets and pillow covers.' },
    { code: 'TRASH_REMOVAL', name: 'Trash Removal', desc: 'Empty room and bathroom bins.' },
    { code: 'LAUNDRY_PICKUP', name: 'Laundry Pickup', desc: 'Collect garments for pressing/laundry.' },
  ]) {
    await prisma.serviceItem.upsert({
      where: { hotelId_code: { hotelId: hotel.id, code: svc.code } },
      update: { name: svc.name, description: svc.desc },
      create: {
        hotelId: hotel.id,
        categoryId: hkGeneralCat.id,
        department: 'HOUSEKEEPING',
        code: svc.code,
        name: svc.name,
        description: svc.desc,
        isAvailable: true,
      },
    });
  }

  // Initial welcome chat conversation for Room 508
  const existingConv = await prisma.chatConversation.findFirst({
    where: { guestSessionId: session.id },
  });
  if (!existingConv) {
    const conv = await prisma.chatConversation.create({
      data: {
        hotelId: hotel.id,
        roomId: room508.id,
        guestSessionId: session.id,
        propertyId: hotel.propertyId,
        status: 'OPEN',
        isDemo: true,
      },
    });
    await prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        senderType: 'RECEPTION',
        senderName: 'Front Desk',
        body: 'Hello Alex! Welcome to StayX. How may we assist you today?',
      },
    });
  }

  console.log('Seed complete!');
  console.log(`Demo Room 508 QR route: /r/${DEMO_QR_TOKEN_ROOM_508}`);
  console.log(`Demo Room 508 PIN: ${DEMO_PIN_ROOM_508}`);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
