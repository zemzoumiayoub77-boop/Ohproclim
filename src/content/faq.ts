/**
 * FAQ: rewritten from the legacy site without unverified claims
 * (DECISIONS D1: no response-time guarantee, no 7/7, no warranty duration).
 * AR/EN to be proof-read before launch.
 */
import type { Locale } from '../i18n/config';

export interface Faq {
  q: string;
  a: string;
}

export const FAQ: Record<Locale, Faq[]> = {
  fr: [
    {
      q: 'Quel type de climatisation choisir pour mon logement ?',
      a: 'Cela dépend de la surface, du nombre de pièces, de l’exposition et de votre budget. Pour une seule pièce, un mono-split suffit souvent ; pour plusieurs pièces, un multi-split ou une climatisation gainable est plus adapté. Nous vous conseillons après étude de votre besoin.',
    },
    {
      q: 'Combien coûte une installation de climatisation ?',
      a: 'Le prix dépend du type et de la puissance de l’appareil, de la distance entre les unités intérieure et extérieure et des conditions d’accès. Nous vous remettons un devis détaillé après étude de votre besoin. Des photos envoyées par WhatsApp nous aident à le préparer.',
    },
    {
      q: 'À quelle fréquence entretenir ma climatisation ?',
      a: 'Un entretien au moins une fois par an est recommandé pour un usage résidentiel, et plus souvent pour les locaux professionnels ou les usages intensifs. Entre deux visites, les filtres peuvent être nettoyés régulièrement en suivant la notice de l’appareil.',
    },
    {
      q: 'Que faire en cas de panne ?',
      a: 'Contactez-nous par WhatsApp ou par téléphone en décrivant le problème. Une photo de l’appareil et du code erreur éventuel nous aide à préparer l’intervention. Nous vous indiquons nos disponibilités et établissons un devis avant toute réparation.',
    },
    {
      q: 'Dans quelles villes intervenez-vous ?',
      a: 'Nos réalisations se situent notamment à Rabat, Kénitra, Casablanca, Marrakech et Bouznika. Contactez-nous pour vérifier que nous intervenons dans votre ville.',
    },
    {
      q: 'Vos prestations sont-elles garanties ?',
      a: 'Les conditions de garantie du matériel et de la main-d’œuvre sont précisées dans votre devis, avant le début des travaux.',
    },
  ],
  ar: [
    {
      q: 'ما نوع المكيف المناسب لمسكني؟',
      a: 'يعتمد ذلك على المساحة وعدد الغرف والتعرض للشمس والميزانية. لغرفة واحدة يكفي غالبًا مكيف أحادي، أما لعدة غرف فالأنسب نظام متعدد الوحدات أو مكيف مخفي بالقنوات. نقدم لكم النصيحة بعد دراسة حاجتكم.',
    },
    {
      q: 'كم تكلفة تركيب مكيف؟',
      a: 'يعتمد السعر على نوع الجهاز وقوته، والمسافة بين الوحدة الداخلية والخارجية، وظروف الولوج. نقدم لكم عرض سعر مفصلًا بعد دراسة حاجتكم. الصور المرسلة عبر واتساب تساعدنا على إعداده.',
    },
    {
      q: 'كم مرة يجب صيانة المكيف؟',
      a: 'يُنصح بالصيانة مرة واحدة في السنة على الأقل للاستعمال المنزلي، وبشكل أكثر للمحلات المهنية أو الاستعمال المكثف. بين زيارتين، يمكن تنظيف المرشحات بانتظام حسب دليل الجهاز.',
    },
    {
      q: 'ماذا أفعل في حالة عطل؟',
      a: 'تواصلوا معنا عبر واتساب أو الهاتف مع وصف المشكل. صورة للجهاز ولرمز الخطأ إن وجد تساعدنا على تحضير التدخل. نخبركم بمواعيدنا المتاحة ونقدم عرض سعر قبل أي إصلاح.',
    },
    {
      q: 'في أي مدن تتدخلون؟',
      a: 'توجد إنجازاتنا خاصة في الرباط والقنيطرة والدار البيضاء ومراكش وبوزنيقة. تواصلوا معنا للتأكد من أننا نتدخل في مدينتكم.',
    },
    {
      q: 'هل خدماتكم مضمونة؟',
      a: 'تُحدَّد شروط ضمان المعدات واليد العاملة في عرض السعر، قبل بدء الأشغال.',
    },
  ],
  en: [
    {
      q: 'Which type of air conditioning suits my home?',
      a: 'It depends on the floor area, the number of rooms, sun exposure and your budget. A single-split unit often suits one room; for several rooms a multi-split or ducted system is better. We advise you after assessing your needs.',
    },
    {
      q: 'How much does an air-conditioning installation cost?',
      a: 'The price depends on the type and capacity of the unit, the distance between the indoor and outdoor units and access conditions. We send you a detailed quote after assessing your needs. Photos sent on WhatsApp help us prepare it.',
    },
    {
      q: 'How often should my air conditioning be serviced?',
      a: 'At least once a year is recommended for homes, and more often for business premises or heavy use. Between visits, filters can be cleaned regularly following the unit’s manual.',
    },
    {
      q: 'What should I do if my unit breaks down?',
      a: 'Contact us on WhatsApp or by phone and describe the problem. A photo of the unit and of any error code helps us prepare. We let you know when we are available and give you a quote before any repair.',
    },
    {
      q: 'Which cities do you work in?',
      a: 'Our projects are mainly in Rabat, Kenitra, Casablanca, Marrakech and Bouznika. Contact us to check that we cover your city.',
    },
    {
      q: 'Is your work guaranteed?',
      a: 'The warranty terms for equipment and labour are set out in your quote, before any work starts.',
    },
  ],
};
