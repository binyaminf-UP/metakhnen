/* כל ערכי האיזון במקום אחד. שלב יכול לדרוס כל ערך ב-RULES דרך השדה rules שלו ב-regions.js. */
export const DAY = 40; // שניות אמת ליום משחק במהירות רגילה

// speed = משבצות ליחידת זמן, cap = זרם שבו נוצר פקק, cost = מחיר למשבצת, keep = תחזוקה למשבצת ליום
export const KIND = {
  1: { speed: 1, cap: 11, cost: 1, keep: 0.03 },
  2: { speed: 1.6, cap: 28, cost: 2, keep: 0.08 },
  3: { speed: 2.8, cap: 75, cost: 4, keep: 0.24 },
  4: { speed: 2.4, cap: 60, cost: 5, keep: 0.26 }, // מסילה
};
export const RAIL = 4;
export const JUNC = {
  plain: { delay: 0.5, cap: 11, cost: 0 },
  round: { delay: 0.5, cap: 24, cost: 10 },
  light: { delay: 0.9, cap: 42, cost: 16 },
  over: { delay: 0, cap: 1e9, cost: 20 },
  inter: { delay: 0.1, cap: 150, cost: 40 },
};
export const GROUND = { hill: 2, peak: 8, tunnel: 12, bridge: 3, dry: 9 };
export const BUS = { cap: 1.5, cost: 1.2, keep: 0.05 }; // נתיב אוטובוסים על כביש אזורי או מהיר
export const TRAINS = { max: 3, cost: 1.5 }; // הוספת רכבות לקו: מכפילה את הקיבולת

export const LINKS = [0, 1, 2, 4]; // חיבורים לפי גודל: כפר, עיירה, עיר
export const SPOT_LINKS = 4;
export const START_POP = [0, 9, 24, 46, 74]; // לפי דרגה: כפר, עיירה, עיר, עיר ראשית
export const MAX_POP = [0, 19, 41, 95, 160];

export const TYPES = { work: 0.36, study: 0.16, shop: 0.17, fun: 0.11, health: 0.08, tour: 0.07, air: 0.05 };
export const FAVOURITE = 1.7; // יעד שמשקלו מעל זה הוא "יעד מועדף"
export const TRIP = {
  favouritePay: 1.5, directPay: 1.2, stopPay: 0.07, // כל תחנה בדרך מורידה 7% מהתשלום
  favouriteCare: 1.6, stopSat: 0.14, // כל תחנה בדרך מורידה 14% משביעות הרצון
};

export const RULES = {
  start: 80, base: 6, per: 55, bonus: 45, // כסף התחלתי, הכנסה קבועה ליום, כמה נסיעות טובות שוות יחידת כסף, מענק כשהאזור מבוסס
  keep: 1, demand: 1, motor: 0.05, motorMax: 2.6, // תחזוקה, מכפיל נסיעות, גידול יומי בנסיעות לתושב, תקרה
  refund: 0.5, undo: 40, // החזר במחיקה, כמה פעולות אפשר לבטל
  slack: 3, // סבלנות: פי כמה מהזמן האידיאלי עד שנסיעה שווה אפס
  satMin: 0.4, risk: 1, calm: 8, // סף שביעות רצון, קצב עליית סיכון הפסילה, קצב הירידה
  deadline: 0, lateRisk: 14, // יום היעד לסיום השלב (0 = בלי), וכמה סיכון מצטבר בכל יום איחור
  events: 0, // אירועים ליום בשלב הפיתוח
  nearReserve: 1.5, noRail: false, railDay: 5, railCap: 1, railCost: 1, railSpeed: 1, trainsMax: 0, ferry: false, floodAll: false, reserveAnger: 0, tunnels: false,
  baseSat: 0.6, baseHold: 2, finalSat: 0.6, finalHold: 3,
};
