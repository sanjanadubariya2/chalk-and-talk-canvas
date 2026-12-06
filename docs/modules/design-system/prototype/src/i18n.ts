/**
 * Interface strings for the main navigation, the board dock and the sidebar.
 * Prototype coverage only: a production localisation pass (and review by native speakers) is still needed.
 */
export type Lang = 'en' | 'hi' | 'ta' | 'es' | 'te' | 'kn';
export const LANGS: { id: Lang; label: string; dir: 'ltr' | 'rtl' }[] = [
  { id: 'en', label: 'English', dir: 'ltr' },
  { id: 'hi', label: 'हिन्दी', dir: 'ltr' },
  { id: 'ta', label: 'தமிழ்', dir: 'ltr' },
  { id: 'es', label: 'Español', dir: 'ltr' },
  { id: 'te', label: 'తెలుగు', dir: 'ltr' },
  { id: 'kn', label: 'ಕನ್ನಡ', dir: 'ltr' },
];

const S = {
  'nav.boards': ['Boards', 'बोर्ड', 'பலகைகள்', 'Pizarras', 'బోర్డులు', 'ಬೋರ್ಡ್‌ಗಳು'],
  'nav.library': ['Library', 'लाइब्रेरी', 'நூலகம்', 'Biblioteca', 'లైబ్రరీ', 'ಗ್ರಂಥಾಲಯ'],
  'nav.toolbox': ['Toolbox', 'टूलबॉक्स', 'கருவிப்பெட்டி', 'Herramientas', 'టూల్‌బాక్స్', 'ಟೂಲ್‌ಬಾಕ್ಸ್'],
  'nav.settings': ['Settings', 'सेटिंग्स', 'அமைப்புகள்', 'Ajustes', 'సెట్టింగ్‌లు', 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು'],
  'nav.review': ['Design review', 'डिज़ाइन समीक्षा', 'வடிவமைப்பு மதிப்பாய்வு', 'Revisión de diseño', 'డిజైన్ సమీక్ష', 'ವಿನ್ಯಾಸ ಪರಿಶೀಲನೆ'],
  'cat.draw': ['Draw', 'बनाएँ', 'வரை', 'Dibujar', 'గీయండి', 'ಚಿತ್ರಿಸಿ'],
  'cat.text': ['Text', 'टेक्स्ट', 'உரை', 'Texto', 'వచనం', 'ಪಠ್ಯ'],
  'cat.shapes': ['Shapes', 'आकृतियाँ', 'வடிவங்கள்', 'Formas', 'ఆకారాలు', 'ಆಕಾರಗಳು'],
  'cat.maths': ['Maths', 'गणित', 'கணிதம்', 'Matemáticas', 'గణితం', 'ಗಣಿತ'],
  'cat.science': ['Science', 'विज्ञान', 'அறிவியல்', 'Ciencias', 'విజ్ఞానం', 'ವಿಜ್ಞಾನ'],
  'cat.geography': ['Geography', 'भूगोल', 'புவியியல்', 'Geografía', 'భూగోళం', 'ಭೂಗೋಳ'],
  'cat.classroom': ['Classroom', 'कक्षा', 'வகுப்பறை', 'Aula', 'తరగతి', 'ತರಗತಿ'],
  'cat.media': ['Media & web', 'मीडिया और वेब', 'ஊடகம் & இணையம்', 'Multimedia y web', 'మీడియా & వెబ్', 'ಮಾಧ್ಯಮ & ವೆಬ್'],
  'cat.live': ['Live lesson', 'लाइव पाठ', 'நேரடி பாடம்', 'Clase en vivo', 'ప్రత్యక్ష పాఠం', 'ನೇರ ಪಾಠ'],
  'cat.insert': ['Insert', 'जोड़ें', 'செருகு', 'Insertar', 'చొప్పించు', 'ಸೇರಿಸಿ'],
  'cat.tools': ['Tools', 'उपकरण', 'கருவிகள்', 'Herramientas', 'సాధనాలు', 'ಸಾಧನಗಳು'],
  'cat.geometry': ['Geometry', 'ज्यामिति', 'வடிவியல்', 'Geometría', 'జ్యామితి', 'ರೇಖಾಗಣಿತ'],
  'tab.properties': ['Properties', 'गुण', 'பண்புகள்', 'Propiedades', 'లక్షణాలు', 'ಗುಣಲಕ್ಷಣಗಳು'],
  'tab.toolbox': ['Toolbox', 'टूलबॉक्स', 'கருவிப்பெட்டி', 'Herramientas', 'టూల్‌బాక్స్', 'ಟೂಲ್‌ಬಾಕ್ಸ್'],
  'tab.library': ['Library', 'लाइब्रेरी', 'நூலகம்', 'Biblioteca', 'లైబ్రరీ', 'ಗ್ರಂಥಾಲಯ'],
  'tab.copilot': ['Copilot', 'कोपायलट', 'கோபைலட்', 'Copiloto', 'కోపైలట్', 'ಕೋಪೈಲಟ್'],
  'top.undo': ['Undo', 'पूर्ववत करें', 'செயல்தவிர்', 'Deshacer', 'రద్దు చేయి', 'ರದ್ದುಮಾಡಿ'],
  'top.redo': ['Redo', 'फिर से करें', 'மீண்டும் செய்', 'Rehacer', 'మళ్ళీ చేయి', 'ಮತ್ತೆ ಮಾಡಿ'],
  'top.share': ['Share', 'साझा करें', 'பகிர்', 'Compartir', 'పంచుకోండి', 'ಹಂಚಿಕೊಳ್ಳಿ'],
  'top.teach': ['Teach', 'पढ़ाएँ', 'கற்பி', 'Enseñar', 'బోధించు', 'ಕಲಿಸಿ'],
  'top.split': ['Split screen', 'विभाजित स्क्रीन', 'பிரிந்த திரை', 'Pantalla dividida', 'విభజిత స్క్రీన్', 'ವಿಭಜಿತ ಪರದೆ'],
  'top.find': ['Find on board', 'बोर्ड पर खोजें', 'பலகையில் தேடு', 'Buscar en la pizarra', 'బోర్డులో వెతకండి', 'ಬೋರ್ಡ್‌ನಲ್ಲಿ ಹುಡುಕಿ'],
  'top.pages': ['Pages', 'पृष्ठ', 'பக்கங்கள்', 'Páginas', 'పేజీలు', 'ಪುಟಗಳು'],
  'home.new': ['New board', 'नया बोर्ड', 'புதிய பலகை', 'Nueva pizarra', 'కొత్త బోర్డు', 'ಹೊಸ ಬೋರ್ಡ್'],
  'home.yours': ['Your boards', 'आपके बोर्ड', 'உங்கள் பலகைகள்', 'Tus pizarras', 'మీ బోర్డులు', 'ನಿಮ್ಮ ಬೋರ್ಡ್‌ಗಳು'],
  'home.start': ['Start a board', 'बोर्ड शुरू करें', 'பலகையைத் தொடங்கு', 'Empezar una pizarra', 'బోర్డు ప్రారంభించండి', 'ಬೋರ್ಡ್ ಪ್ರಾರಂಭಿಸಿ'],
  'status.saved': ['Saved on this device', 'इस डिवाइस पर सहेजा गया', 'இந்தச் சாதனத்தில் சேமிக்கப்பட்டது', 'Guardado en este dispositivo', 'ఈ పరికరంలో సేవ్ చేయబడింది', 'ಈ ಸಾಧನದಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ'],
  'status.offline': ['Offline', 'ऑफ़लाइन', 'ஆஃப்லைன்', 'Sin conexión', 'ఆఫ్‌లైన్', 'ಆಫ್‌ಲೈನ್'],
} as const;
export type StrKey = keyof typeof S;

const IDX: Record<Lang, number> = { en: 0, hi: 1, ta: 2, es: 3, te: 4, kn: 5 };
export function translate(lang: Lang, key: StrKey): string {
  return S[key][IDX[lang]] ?? S[key][0];
}
