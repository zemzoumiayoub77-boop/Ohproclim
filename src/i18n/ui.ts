/**
 * Interface strings (navigation, buttons, footer…).
 * Page content lives in D1 or page files. AR/EN must be proof-read by a native
 * speaker before launch (REQUIRED_FROM_OWNER E1).
 *
 * Rule: no unverified claims (DECISIONS D1–D2). No "free quote", no response
 * times, no 7/7, no certifications.
 */
import type { Locale } from './config';

const fr = {
  'site.name': 'O&H PRO CLIM',
  'site.tagline': 'Climatisation · Ventilation',
  'skip': 'Aller au contenu',
  'nav.home': 'Accueil',
  'nav.about': 'L’entreprise',
  'nav.services': 'Services',
  'nav.projects': 'Réalisations',
  'nav.reviews': 'Avis clients',
  'nav.faq': 'FAQ',
  'nav.contact': 'Contact',
  'nav.menu': 'Menu',
  'nav.open': 'Ouvrir le menu',
  'nav.close': 'Fermer le menu',
  'nav.main': 'Navigation principale',
  'lang.switch': 'Changer de langue',
  'cta.quote': 'Demander un devis',
  'cta.whatsapp': 'Écrire sur WhatsApp',
  'cta.call': 'Appeler',
  'cta.more': 'En savoir plus',
  'cta.allProjects': 'Voir toutes les réalisations',
  'whatsapp.label': 'Nous contacter sur WhatsApp',
  'whatsapp.prefill': 'Bonjour O&H PRO CLIM, je souhaite des informations sur vos services.',
  'footer.about': 'Installation, maintenance et réparation de systèmes de climatisation et de ventilation pour les particuliers et les professionnels.',
  'footer.navigation': 'Navigation',
  'footer.services': 'Services',
  'footer.contact': 'Contact',
  'footer.follow': 'Suivez-nous',
  'footer.privacy': 'Politique de confidentialité',
  'footer.rights': 'Tous droits réservés.',
  'service.installation': 'Installation de climatisation',
  'service.maintenance': 'Maintenance',
  'service.repair': 'Réparation',
  'service.residential': 'Climatisation résidentielle',
  'service.commercial': 'Climatisation commerciale',
  'service.ventilation': 'Ventilation',
  'review.ratingLabel': 'Note : {n} sur 5',
  'review.verified': 'Avis publié',
  'project.city': 'Ville',
  'form.required': 'Obligatoire',
  'form.optional': 'Facultatif',
} as const;

export type UiKey = keyof typeof fr;

const ar: Record<UiKey, string> = {
  'site.name': 'O&H PRO CLIM',
  'site.tagline': 'التكييف · التهوية',
  'skip': 'الانتقال إلى المحتوى',
  'nav.home': 'الرئيسية',
  'nav.about': 'من نحن',
  'nav.services': 'الخدمات',
  'nav.projects': 'إنجازاتنا',
  'nav.reviews': 'آراء الزبناء',
  'nav.faq': 'الأسئلة الشائعة',
  'nav.contact': 'اتصل بنا',
  'nav.menu': 'القائمة',
  'nav.open': 'فتح القائمة',
  'nav.close': 'إغلاق القائمة',
  'nav.main': 'التنقل الرئيسي',
  'lang.switch': 'تغيير اللغة',
  'cta.quote': 'اطلب عرض سعر',
  'cta.whatsapp': 'راسلنا عبر واتساب',
  'cta.call': 'اتصل',
  'cta.more': 'اعرف المزيد',
  'cta.allProjects': 'عرض جميع الإنجازات',
  'whatsapp.label': 'تواصل معنا عبر واتساب',
  'whatsapp.prefill': 'مرحبًا O&H PRO CLIM، أود الحصول على معلومات حول خدماتكم.',
  'footer.about': 'تركيب وصيانة وإصلاح أنظمة التكييف والتهوية للأفراد والمهنيين.',
  'footer.navigation': 'التنقل',
  'footer.services': 'الخدمات',
  'footer.contact': 'اتصل بنا',
  'footer.follow': 'تابعونا',
  'footer.privacy': 'سياسة الخصوصية',
  'footer.rights': 'جميع الحقوق محفوظة.',
  'service.installation': 'تركيب المكيفات',
  'service.maintenance': 'الصيانة',
  'service.repair': 'الإصلاح',
  'service.residential': 'التكييف السكني',
  'service.commercial': 'التكييف التجاري',
  'service.ventilation': 'التهوية',
  'review.ratingLabel': 'التقييم: {n} من 5',
  'review.verified': 'رأي منشور',
  'project.city': 'المدينة',
  'form.required': 'إلزامي',
  'form.optional': 'اختياري',
};

const en: Record<UiKey, string> = {
  'site.name': 'O&H PRO CLIM',
  'site.tagline': 'Air conditioning · Ventilation',
  'skip': 'Skip to content',
  'nav.home': 'Home',
  'nav.about': 'About us',
  'nav.services': 'Services',
  'nav.projects': 'Projects',
  'nav.reviews': 'Reviews',
  'nav.faq': 'FAQ',
  'nav.contact': 'Contact',
  'nav.menu': 'Menu',
  'nav.open': 'Open menu',
  'nav.close': 'Close menu',
  'nav.main': 'Main navigation',
  'lang.switch': 'Change language',
  'cta.quote': 'Request a quote',
  'cta.whatsapp': 'Message us on WhatsApp',
  'cta.call': 'Call',
  'cta.more': 'Learn more',
  'cta.allProjects': 'View all projects',
  'whatsapp.label': 'Contact us on WhatsApp',
  'whatsapp.prefill': 'Hello O&H PRO CLIM, I would like some information about your services.',
  'footer.about': 'Installation, maintenance and repair of air-conditioning and ventilation systems for homes and businesses.',
  'footer.navigation': 'Navigation',
  'footer.services': 'Services',
  'footer.contact': 'Contact',
  'footer.follow': 'Follow us',
  'footer.privacy': 'Privacy policy',
  'footer.rights': 'All rights reserved.',
  'service.installation': 'Air-conditioning installation',
  'service.maintenance': 'Maintenance',
  'service.repair': 'Repair',
  'service.residential': 'Residential HVAC',
  'service.commercial': 'Commercial HVAC',
  'service.ventilation': 'Ventilation',
  'review.ratingLabel': 'Rating: {n} out of 5',
  'review.verified': 'Published review',
  'project.city': 'City',
  'form.required': 'Required',
  'form.optional': 'Optional',
};

const DICTS: Record<Locale, Record<UiKey, string>> = { fr, ar, en };

export function useTranslations(locale: Locale) {
  return (key: UiKey, vars?: Record<string, string | number>): string => {
    let s = DICTS[locale][key] ?? fr[key];
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}
