# מתכנן – הנחיות לעבודה על הקוד

- המפרט המלא: `SPEC.md`. שלבים 1–3 בוצעו. הבא בתור: שלב 4 (מודל תנועה).
- ממשק בעברית בלבד, RTL. פיסוק: מירכאות ישרות ("), מקף רגיל (-), טווחים עם en dash (–) ורווחים. אסור em dash ואסור מקף עברי.
- מספרים בטקסט עברי: להשתמש ב-`money()` / `num()` מ-`src/ui/format.ts` (עוטפות מספרים ב-LTR isolate כדי שהסימן יוצג נכון).
- כל ערכי האיזון רק ב-`src/config/balance.ts`.
- שינוי במבנה השמירה: להעלות `saveVersion` ולהוסיף מיגרציה ב-`migrateWorld` (`src/game/world.ts`). אסור לשבור שמירות קיימות.
- ארכיטקטורה: `src/game` – לוגיקה טהורה ללא DOM (נבדקת ב-vitest). `src/render` – Canvas. `src/input` – מחוות. `src/ui` – DOM. `src/storage` – IndexedDB.
- אחרי כל שינוי במבנה העיר: `recomputeStructure(world)` (גישה, חשמל, מים, אטרקטיביות).
- לפני push: `npm test && npm run build`. ה-push ל-`main` מעלה אוטומטית ל-GitHub Pages.

## כבישים ופקקים (`kvishim/`)

משחק נפרד באותו מאגר, עם בנייה, manifest ו-service worker משלו. לקרוא את `kvishim/README.md` ואת `kvishim/STAGES.md`. כללי הפיסוק למעלה חלים גם עליו, ונבדקים ב-`kvishim/tests`. האיזון שלו ב-`kvishim/src/balance.js` ובשדה `rules` של כל שלב.
