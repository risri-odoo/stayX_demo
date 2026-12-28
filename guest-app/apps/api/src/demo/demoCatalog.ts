import { prisma } from '../database/prisma.js';

/**
 * StayX's demo catalog (menu, add-ons, housekeeping and maintenance items), moved here from
 * prisma/seed.ts so the HAIP sync script (src/scripts/syncFromHaip.ts) can load it into the
 * real hotel too. Safe to run again: every row is an upsert by code.
 */
export async function seedDemoCatalog(hotel: { id: string; currency: string }): Promise<void> {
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
        currency: hotel.currency,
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
}
