/**
 * Services: initial content of the D1 `services` rows (seeded once by
 * scripts/migrate-legacy.ts; the administrator edits them afterwards) and the
 * fallback when D1 is unreachable. The parts that are not editable in the
 * admin stay here, keyed by `dbSlug`: types of systems shown, the extra list
 * (common faults) and the WhatsApp message of each page.
 *
 * Rules (DECISIONS D1, D2, D4): no response times, no 7/7, no guarantees,
 * no certifications. Extra services (heat pump, energy audit, refrigeration)
 * stay unpublished until the owner confirms them.
 *
 * AR/EN must be proof-read by a native speaker before launch.
 * Keep this file free of runtime imports: it is also read by
 * scripts/migrate-legacy.ts (Node type-stripping).
 */
import type { Locale } from '../i18n/config';

export type L<T> = Record<Locale, T>;
export type ServiceKey = 'installation' | 'maintenance' | 'repair' | 'residential' | 'commercial' | 'ventilation';
export type SystemKey = 'mono' | 'multi' | 'ducted' | 'cassette' | 'console' | 'reversible' | 'cabinet' | 'vrf';

export const SERVICE_ICONS = ['snowflake', 'wrench', 'shield-check', 'house', 'building', 'wind'] as const;
export type ServiceIconName = (typeof SERVICE_ICONS)[number];

export interface Service {
  key: ServiceKey;
  /** Canonical slug, stored in D1 `services.slug`. */
  dbSlug: string;
  slug: L<string>;
  icon: ServiceIconName;
  title: L<string>;
  summary: L<string>;
  intro: L<string[]>;
  included: L<string[]>;
  /** Optional second list (e.g. common symptoms for repairs). */
  extra?: { title: L<string>; items: L<string[]> };
  systems: SystemKey[];
  whatsapp: L<string>;
}

export const SERVICES: Service[] = [
  {
    key: 'installation',
    dbSlug: 'installation-climatisation',
    slug: { fr: 'installation-climatisation', ar: 'air-conditioning-installation', en: 'air-conditioning-installation' },
    icon: 'snowflake',
    title: { fr: 'Installation de climatisation', ar: 'تركيب المكيفات', en: 'Air-conditioning installation' },
    summary: {
      fr: 'Pose de climatiseurs muraux, multi-split, gainables et cassettes, avec mise en service.',
      ar: 'تركيب المكيفات الجدارية ومتعددة الوحدات والمخفية والكاسيت، مع التشغيل.',
      en: 'Wall-mounted, multi-split, ducted and cassette units, installed and commissioned.',
    },
    intro: {
      fr: [
        'Nous étudions votre espace (surface, exposition, nombre de pièces et usage) pour vous proposer le système adapté à votre besoin et à votre budget.',
        'Nous réalisons ensuite la pose, les raccordements et la mise en service, puis nous vous expliquons l’utilisation et l’entretien de votre installation.',
      ],
      ar: [
        'ندرس فضاءكم (المساحة، التعرض للشمس، عدد الغرف والاستعمال) لنقترح عليكم النظام المناسب لحاجتكم وميزانيتكم.',
        'ثم نقوم بالتركيب والربط والتشغيل، ونشرح لكم طريقة استعمال وصيانة جهازكم.',
      ],
      en: [
        'We look at your space (floor area, sun exposure, number of rooms and how it is used) to recommend the system that suits your needs and budget.',
        'We then install, connect and commission it, and explain how to use and look after your new system.',
      ],
    },
    included: {
      fr: [
        'Étude de votre besoin',
        'Conseil sur le type et la puissance de l’appareil',
        'Pose des unités intérieures et extérieures',
        'Raccordements frigorifiques, électriques et évacuation des condensats',
        'Mise en service et vérification du fonctionnement',
        'Explication de l’utilisation et de l’entretien',
      ],
      ar: [
        'دراسة حاجتكم',
        'النصح حول نوع الجهاز وقوته',
        'تركيب الوحدات الداخلية والخارجية',
        'توصيلات التبريد والكهرباء وتصريف المياه',
        'التشغيل والتحقق من حسن الاشتغال',
        'شرح طريقة الاستعمال والصيانة',
      ],
      en: [
        'Assessment of your needs',
        'Advice on the type and capacity of the unit',
        'Installation of indoor and outdoor units',
        'Refrigerant, electrical and condensate connections',
        'Commissioning and operating checks',
        'Explanation of use and maintenance',
      ],
    },
    systems: ['mono', 'multi', 'ducted', 'cassette', 'console', 'reversible'],
    whatsapp: {
      fr: 'Bonjour O&H PRO CLIM, je souhaite un devis pour une installation de climatisation.',
      ar: 'مرحبًا O&H PRO CLIM، أود الحصول على عرض سعر لتركيب مكيف.',
      en: 'Hello O&H PRO CLIM, I would like a quote for an air-conditioning installation.',
    },
  },
  {
    key: 'maintenance',
    dbSlug: 'maintenance-climatisation',
    slug: { fr: 'maintenance-climatisation', ar: 'air-conditioning-maintenance', en: 'air-conditioning-maintenance' },
    icon: 'wrench',
    title: { fr: 'Maintenance', ar: 'الصيانة', en: 'Maintenance' },
    summary: {
      fr: 'Nettoyage des filtres et des échangeurs, contrôles électriques et du circuit frigorifique.',
      ar: 'تنظيف المرشحات والمبادلات، وفحص الدائرة الكهربائية ودائرة التبريد.',
      en: 'Cleaning of filters and coils, electrical and refrigerant circuit checks.',
    },
    intro: {
      fr: [
        'Un entretien régulier aide votre climatisation à rester efficace, à mieux maîtriser sa consommation et à durer plus longtemps.',
        'Nous intervenons sur les installations des particuliers comme sur celles des locaux professionnels, ponctuellement ou dans le cadre d’un contrat d’entretien.',
      ],
      ar: [
        'تساعد الصيانة المنتظمة مكيفكم على الحفاظ على فعاليته وضبط استهلاكه وإطالة عمره.',
        'نتدخل في تجهيزات المنازل وكذلك المحلات المهنية، بشكل ظرفي أو في إطار عقد صيانة.',
      ],
      en: [
        'Regular maintenance helps your air conditioning stay efficient, keep its energy use under control and last longer.',
        'We service systems in homes and business premises, as a one-off visit or under a maintenance contract.',
      ],
    },
    included: {
      fr: [
        'Nettoyage des filtres',
        'Nettoyage des échangeurs intérieur et extérieur',
        'Contrôle de l’évacuation des condensats',
        'Vérification du circuit frigorifique',
        'Contrôle des connexions électriques',
        'Compte rendu des points vérifiés',
        'Contrats d’entretien annuels sur demande',
      ],
      ar: [
        'تنظيف المرشحات',
        'تنظيف المبادلات الداخلية والخارجية',
        'فحص تصريف المياه',
        'التحقق من دائرة التبريد',
        'فحص التوصيلات الكهربائية',
        'تقرير بالنقاط التي تم فحصها',
        'عقود صيانة سنوية عند الطلب',
      ],
      en: [
        'Filter cleaning',
        'Indoor and outdoor coil cleaning',
        'Condensate drain check',
        'Refrigerant circuit check',
        'Electrical connection check',
        'Report of the points checked',
        'Annual maintenance contracts on request',
      ],
    },
    systems: ['mono', 'multi', 'ducted', 'cassette', 'cabinet', 'vrf'],
    whatsapp: {
      fr: 'Bonjour O&H PRO CLIM, je souhaite un devis pour l’entretien de ma climatisation.',
      ar: 'مرحبًا O&H PRO CLIM، أود الحصول على عرض سعر لصيانة المكيف.',
      en: 'Hello O&H PRO CLIM, I would like a quote for air-conditioning maintenance.',
    },
  },
  {
    key: 'repair',
    dbSlug: 'reparation-climatisation',
    slug: { fr: 'reparation-climatisation', ar: 'air-conditioning-repair', en: 'air-conditioning-repair' },
    icon: 'shield-check',
    title: { fr: 'Réparation', ar: 'الإصلاح', en: 'Repair' },
    summary: {
      fr: 'Diagnostic de la panne et devis avant toute intervention.',
      ar: 'تشخيص العطل وتقديم عرض سعر قبل أي تدخل.',
      en: 'Fault diagnosis and a quote before any work.',
    },
    intro: {
      fr: [
        'Votre climatiseur ne refroidit plus, fuit ou fait un bruit inhabituel ? Nous recherchons l’origine de la panne et vous expliquons la réparation nécessaire avant d’intervenir.',
        'Pour gagner du temps, envoyez-nous par WhatsApp une photo de l’appareil, de sa plaque signalétique et, s’il y en a un, du code erreur affiché.',
      ],
      ar: [
        'مكيفكم لم يعد يبرد، أو يسرب الماء، أو يصدر صوتًا غير عادي؟ نبحث عن سبب العطل ونشرح لكم الإصلاح اللازم قبل التدخل.',
        'لربح الوقت، أرسلوا لنا عبر واتساب صورة للجهاز ولوحة بياناته، ورمز الخطأ الظاهر إن وجد.',
      ],
      en: [
        'Is your air conditioner no longer cooling, leaking or making an unusual noise? We find the cause of the fault and explain the repair needed before we start.',
        'To save time, send us a WhatsApp photo of the unit, its rating plate and any error code on the display.',
      ],
    },
    included: {
      fr: [
        'Diagnostic de la panne',
        'Devis avant intervention',
        'Remplacement des pièces défectueuses',
        'Recherche de fuite et recharge en fluide frigorigène',
        'Vérification du fonctionnement après réparation',
      ],
      ar: [
        'تشخيص العطل',
        'عرض سعر قبل التدخل',
        'تغيير القطع المعطلة',
        'البحث عن التسربات وإعادة شحن غاز التبريد',
        'التحقق من الاشتغال بعد الإصلاح',
      ],
      en: [
        'Fault diagnosis',
        'Quote before any work',
        'Replacement of faulty parts',
        'Leak detection and refrigerant recharge',
        'Operating check after the repair',
      ],
    },
    extra: {
      title: { fr: 'Pannes fréquentes', ar: 'أعطال شائعة', en: 'Common problems' },
      items: {
        fr: [
          'L’appareil ne refroidit plus ou ne chauffe plus',
          'Fuite d’eau de l’unité intérieure',
          'Bruit ou vibration anormale',
          'Code erreur sur l’écran ou la télécommande',
          'L’appareil ne démarre pas ou s’arrête seul',
        ],
        ar: [
          'الجهاز لم يعد يبرد أو يسخن',
          'تسرب الماء من الوحدة الداخلية',
          'صوت أو اهتزاز غير عادي',
          'رمز خطأ على الشاشة أو جهاز التحكم',
          'الجهاز لا يشتغل أو يتوقف من تلقاء نفسه',
        ],
        en: [
          'The unit no longer cools or heats',
          'Water leaking from the indoor unit',
          'Unusual noise or vibration',
          'Error code on the display or remote control',
          'The unit will not start or switches itself off',
        ],
      },
    },
    systems: [],
    whatsapp: {
      fr: 'Bonjour O&H PRO CLIM, j’ai une panne de climatisation. Voici le problème : ',
      ar: 'مرحبًا O&H PRO CLIM، لدي عطل في المكيف. المشكل هو: ',
      en: 'Hello O&H PRO CLIM, my air conditioning has a fault. Here is the problem: ',
    },
  },
  {
    key: 'residential',
    dbSlug: 'climatisation-residentielle',
    slug: { fr: 'climatisation-residentielle', ar: 'residential-air-conditioning', en: 'residential-air-conditioning' },
    icon: 'house',
    title: { fr: 'Climatisation résidentielle', ar: 'التكييف السكني', en: 'Residential air conditioning' },
    summary: {
      fr: 'Des solutions adaptées à chaque pièce, du studio à la villa.',
      ar: 'حلول ملائمة لكل غرفة، من الشقة الصغيرة إلى الفيلا.',
      en: 'Solutions for every room, from studio flats to villas.',
    },
    intro: {
      fr: [
        'Appartement, maison ou villa : nous vous aidons à choisir entre un climatiseur par pièce, un système multi-split ou une climatisation gainable invisible.',
        'Nous tenons compte de l’esthétique, du bruit, de l’emplacement de l’unité extérieure et de l’évacuation des condensats pour une installation discrète et durable.',
      ],
      ar: [
        'شقة أو منزل أو فيلا: نساعدكم على الاختيار بين مكيف لكل غرفة، أو نظام متعدد الوحدات، أو تكييف مخفي عبر القنوات.',
        'نأخذ بعين الاعتبار الجمالية والضجيج ومكان الوحدة الخارجية وتصريف المياه، من أجل تركيب متقن ودائم.',
      ],
      en: [
        'Flat, house or villa: we help you choose between one unit per room, a multi-split system or concealed ducted air conditioning.',
        'We take appearance, noise, the position of the outdoor unit and condensate drainage into account for a discreet, long-lasting installation.',
      ],
    },
    included: {
      fr: [
        'Étude pièce par pièce',
        'Choix des emplacements (esthétique, bruit, accès)',
        'Pose soignée dans un logement occupé',
        'Solutions réversibles chaud et froid',
        'Entretien de votre installation',
      ],
      ar: [
        'دراسة كل غرفة على حدة',
        'اختيار أماكن التركيب (الجمالية، الضجيج، الولوج)',
        'تركيب نظيف في منزل مأهول',
        'حلول عكسية للتبريد والتدفئة',
        'صيانة تجهيزاتكم',
      ],
      en: [
        'Room-by-room assessment',
        'Choice of unit positions (appearance, noise, access)',
        'Careful installation in an occupied home',
        'Reversible heating and cooling solutions',
        'Maintenance of your system',
      ],
    },
    systems: ['mono', 'multi', 'ducted', 'console', 'reversible'],
    whatsapp: {
      fr: 'Bonjour O&H PRO CLIM, je souhaite climatiser mon logement.',
      ar: 'مرحبًا O&H PRO CLIM، أود تكييف منزلي.',
      en: 'Hello O&H PRO CLIM, I would like air conditioning for my home.',
    },
  },
  {
    key: 'commercial',
    dbSlug: 'climatisation-commerciale',
    slug: { fr: 'climatisation-commerciale', ar: 'commercial-air-conditioning', en: 'commercial-air-conditioning' },
    icon: 'building',
    title: { fr: 'Climatisation commerciale', ar: 'التكييف التجاري', en: 'Commercial air conditioning' },
    summary: {
      fr: 'Bureaux, commerces, restaurants et hôtels : des systèmes dimensionnés pour vos locaux.',
      ar: 'مكاتب ومحلات ومطاعم وفنادق: أنظمة مصممة حسب مساحاتكم.',
      en: 'Offices, shops, restaurants and hotels: systems sized for your premises.',
    },
    intro: {
      fr: [
        'Les locaux professionnels ont des besoins particuliers : grandes surfaces, accueil du public, cuisines, horaires d’utilisation étendus.',
        'Nous installons et entretenons des cassettes, des gainables, des armoires et des systèmes centralisés VRV/VRF, avec les réseaux de gaines et de diffusion d’air associés.',
      ],
      ar: [
        'للمحلات المهنية حاجيات خاصة: مساحات كبيرة، استقبال العموم، مطابخ، وساعات استعمال طويلة.',
        'نقوم بتركيب وصيانة مكيفات الكاسيت والمكيفات المخفية والخزائن والأنظمة المركزية VRV/VRF، مع شبكات القنوات وتوزيع الهواء.',
      ],
      en: [
        'Business premises have specific needs: large floor areas, customer areas, kitchens and long operating hours.',
        'We install and maintain cassette, ducted and cabinet units and centralised VRV/VRF systems, together with the related ductwork and air distribution.',
      ],
    },
    included: {
      fr: [
        'Étude des besoins selon votre activité',
        'Systèmes centralisés VRV / VRF',
        'Réseaux de gaines et diffusion d’air',
        'Cassettes, gainables et armoires',
        'Maintenance des installations professionnelles',
      ],
      ar: [
        'دراسة الحاجيات حسب نشاطكم',
        'أنظمة مركزية VRV / VRF',
        'شبكات القنوات وتوزيع الهواء',
        'مكيفات الكاسيت والمخفية والخزائن',
        'صيانة التجهيزات المهنية',
      ],
      en: [
        'Needs assessment based on your activity',
        'Centralised VRV / VRF systems',
        'Ductwork and air distribution',
        'Cassette, ducted and cabinet units',
        'Maintenance of commercial systems',
      ],
    },
    systems: ['cassette', 'ducted', 'cabinet', 'vrf'],
    whatsapp: {
      fr: 'Bonjour O&H PRO CLIM, j’ai un projet de climatisation pour un local professionnel.',
      ar: 'مرحبًا O&H PRO CLIM، لدي مشروع تكييف لمحل مهني.',
      en: 'Hello O&H PRO CLIM, I have an air-conditioning project for business premises.',
    },
  },
  {
    key: 'ventilation',
    dbSlug: 'ventilation',
    slug: { fr: 'ventilation', ar: 'ventilation', en: 'ventilation' },
    icon: 'wind',
    title: { fr: 'Ventilation', ar: 'التهوية', en: 'Ventilation' },
    summary: {
      fr: 'Extraction et renouvellement d’air pour des locaux sains, cuisines professionnelles comprises.',
      ar: 'شفط الهواء وتجديده لفضاءات صحية، بما في ذلك المطابخ المهنية.',
      en: 'Air extraction and fresh-air supply for healthy premises, including commercial kitchens.',
    },
    intro: {
      fr: [
        'Une bonne ventilation renouvelle l’air et évacue la chaleur, les odeurs et l’humidité. Elle est indispensable dans les cuisines professionnelles et les locaux recevant du public.',
        'Nous réalisons des réseaux de gaines, d’extraction et de diffusion d’air, seuls ou associés à votre installation de climatisation.',
      ],
      ar: [
        'تضمن التهوية الجيدة تجديد الهواء والتخلص من الحرارة والروائح والرطوبة. وهي ضرورية في المطابخ المهنية والفضاءات التي تستقبل العموم.',
        'ننجز شبكات القنوات وشفط الهواء وتوزيعه، بشكل مستقل أو مرتبط بتجهيزات التكييف.',
      ],
      en: [
        'Good ventilation renews the air and removes heat, odours and humidity. It is essential in commercial kitchens and premises open to the public.',
        'We build ductwork, extraction and air-distribution systems, on their own or combined with your air-conditioning system.',
      ],
    },
    included: {
      fr: [
        'Étude du besoin de renouvellement d’air',
        'Extraction pour cuisines professionnelles',
        'Réseaux de gaines rigides et flexibles',
        'Bouches et diffuseurs d’air',
        'Raccordement aux unités de climatisation gainables',
      ],
      ar: [
        'دراسة الحاجة إلى تجديد الهواء',
        'شفط الهواء للمطابخ المهنية',
        'شبكات القنوات الصلبة والمرنة',
        'فتحات وموزعات الهواء',
        'الربط بوحدات التكييف المخفية',
      ],
      en: [
        'Assessment of fresh-air requirements',
        'Extraction for commercial kitchens',
        'Rigid and flexible ductwork',
        'Air grilles and diffusers',
        'Connection to ducted air-conditioning units',
      ],
    },
    systems: [],
    whatsapp: {
      fr: 'Bonjour O&H PRO CLIM, j’ai un projet de ventilation.',
      ar: 'مرحبًا O&H PRO CLIM، لدي مشروع تهوية.',
      en: 'Hello O&H PRO CLIM, I have a ventilation project.',
    },
  },
];

/**
 * Extra services from the legacy site, kept UNPUBLISHED until the owner
 * confirms they are offered (DECISIONS D4). Seeded in D1 as `draft` only.
 */
export const DRAFT_SERVICES = [
  { dbSlug: 'pompe-a-chaleur', title: { fr: 'Pompe à chaleur', ar: 'مضخة حرارية', en: 'Heat pump' } },
  { dbSlug: 'bilan-energetique', title: { fr: 'Bilan énergétique', ar: 'تقييم طاقي', en: 'Energy assessment' } },
  { dbSlug: 'refrigeration', title: { fr: 'Réfrigération', ar: 'التبريد', en: 'Refrigeration' } },
] as const;

/** Types of systems (educational, from the legacy "Types de climatisation" section). */
export const SYSTEMS: Record<SystemKey, { name: L<string>; text: L<string> }> = {
  mono: {
    name: { fr: 'Mono-split', ar: 'مكيف أحادي', en: 'Single split' },
    text: {
      fr: 'Une unité intérieure reliée à une unité extérieure : la solution simple pour une pièce.',
      ar: 'وحدة داخلية مرتبطة بوحدة خارجية: الحل البسيط لغرفة واحدة.',
      en: 'One indoor unit connected to one outdoor unit: the simple solution for a single room.',
    },
  },
  multi: {
    name: { fr: 'Multi-split', ar: 'متعدد الوحدات', en: 'Multi-split' },
    text: {
      fr: 'Plusieurs unités intérieures sur une seule unité extérieure, pour climatiser plusieurs pièces.',
      ar: 'عدة وحدات داخلية على وحدة خارجية واحدة، لتكييف عدة غرف.',
      en: 'Several indoor units on a single outdoor unit, to cool several rooms.',
    },
  },
  ducted: {
    name: { fr: 'Gainable', ar: 'مكيف مخفي بالقنوات', en: 'Ducted' },
    text: {
      fr: 'L’unité est cachée dans le faux plafond ; l’air est distribué par des gaines et des grilles discrètes.',
      ar: 'تُخفى الوحدة في السقف المستعار ويُوزَّع الهواء عبر قنوات وفتحات غير ظاهرة.',
      en: 'The unit is hidden in the ceiling void; air is distributed through ducts and discreet grilles.',
    },
  },
  cassette: {
    name: { fr: 'Cassette', ar: 'كاسيت', en: 'Cassette' },
    text: {
      fr: 'Encastrée au plafond, elle diffuse l’air dans plusieurs directions : idéale pour les commerces et bureaux.',
      ar: 'مدمجة في السقف وتوزع الهواء في عدة اتجاهات: مثالية للمحلات والمكاتب.',
      en: 'Built into the ceiling, it spreads air in several directions: ideal for shops and offices.',
    },
  },
  console: {
    name: { fr: 'Console', ar: 'كونسول', en: 'Floor console' },
    text: {
      fr: 'Posée au sol ou en bas de mur, pratique lorsque la pose murale n’est pas possible.',
      ar: 'توضع على الأرض أو أسفل الجدار، عملية عندما يتعذر التركيب الجداري.',
      en: 'Installed on the floor or low on the wall, useful when a wall unit is not possible.',
    },
  },
  reversible: {
    name: { fr: 'Réversible', ar: 'عكسي', en: 'Reversible' },
    text: {
      fr: 'Le même appareil rafraîchit en été et chauffe en hiver.',
      ar: 'نفس الجهاز يبرد في الصيف ويدفئ في الشتاء.',
      en: 'The same unit cools in summer and heats in winter.',
    },
  },
  cabinet: {
    name: { fr: 'Armoire', ar: 'خزانة تكييف', en: 'Cabinet unit' },
    text: {
      fr: 'Unité verticale de forte puissance pour les grands volumes et les locaux techniques.',
      ar: 'وحدة عمودية عالية القدرة للفضاءات الكبيرة والمحلات التقنية.',
      en: 'High-capacity vertical unit for large spaces and plant rooms.',
    },
  },
  vrf: {
    name: { fr: 'VRV / VRF', ar: 'VRV / VRF', en: 'VRV / VRF' },
    text: {
      fr: 'Système centralisé à débit de réfrigérant variable pour les grands bâtiments : hôtels, bureaux, commerces.',
      ar: 'نظام مركزي بتدفق متغير لغاز التبريد للبنايات الكبيرة: فنادق ومكاتب ومحلات.',
      en: 'Centralised variable refrigerant flow system for large buildings: hotels, offices, shops.',
    },
  },
};

export function serviceByDbSlug(dbSlug: string | null | undefined): Service | undefined {
  return dbSlug ? SERVICES.find((s) => s.dbSlug === dbSlug) : undefined;
}
