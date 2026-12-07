// האפליקציה יכולה לרוץ בשורש הדומיין (Vercel) או בתת-תיקייה (GitHub Pages: /maagal/)
export const BASE = import.meta.env.BASE_URL; // תמיד מסתיים ב-/

/** נתיב לקובץ סטטי מתיקיית public */
export const asset = (file: string) => `${BASE}${file.replace(/^\//, '')}`;

/** כתובת מלאה לנתיב באפליקציה, למשל לינק הזמנה */
export const appUrl = (path: string) => `${window.location.origin}${BASE.replace(/\/$/, '')}${path}`;
