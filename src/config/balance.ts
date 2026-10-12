// כל מספרי האיזון של המשחק במקום אחד.
// יחידות: מטרים, ₪, חודשי משחק. שנה = 12 חודשים, חודש = 30 ימים.

export type Category = 'residential' | 'commercial' | 'public' | 'utility' | 'park';
export type ServiceKey =
  | 'shop' | 'kindergarten' | 'school' | 'clinic' | 'hospital'
  | 'park' | 'community' | 'religion' | 'police';
export type RoadType = 'street' | 'avenue';

/** גודל משבצת בגריד (מטר). מבנים תופסים משבצות שלמות, ודרכים עוברות במרכזי משבצות. */
export const GRID = 20;

export interface BuildingDef {
  id: string;
  name: string;
  cat: Category;
  cw: number; // רוחב במשבצות (לאורך החזית)
  ch: number; // עומק במשבצות
  w: number; // רוחב במטרים (נגזר)
  h: number; // עומק במטרים (נגזר)
  cost: number;
  upkeep: number; // לחודש
  units?: number; // יח"ד
  jobs?: number; // מקומות עבודה
  taxPerJob?: number; // ארנונה עסקית לכל משרה מאוישת, לחודש
  shop?: { radius: number; needResidents: number }; // עסק שנשען על לקוחות בסביבה
  service?: { key: ServiceKey; radius: number }; // שירות שמשפר אטרקטיביות ברדיוס
  power?: number; // אספקת חשמל (יחידות עומס)
  water?: number; // אספקת מים (יחידות עומס)
  noise?: number; // רדיוס מפגע
  color: string;
  accent?: string;
  glyph: string; // אות קצרה שמוצגת על המבנה בזום קרוב
}

const RAW: Omit<BuildingDef, 'w' | 'h'>[] = [
  // מגורים
  { id: 'house', name: 'צמוד קרקע', cat: 'residential', cw: 1, ch: 1, cost: 60_000, upkeep: 150, units: 2, color: '#F6D55C', glyph: 'צ' },
  { id: 'apt4', name: 'בניין 4 קומות', cat: 'residential', cw: 1, ch: 2, cost: 380_000, upkeep: 1_200, units: 16, color: '#F2B33D', glyph: '4' },
  { id: 'apt8', name: 'בניין 8 קומות', cat: 'residential', cw: 2, ch: 2, cost: 1_000_000, upkeep: 3_500, units: 40, color: '#E8862A', glyph: '8' },
  { id: 'mixed', name: 'מגורים מעל מסחר', cat: 'residential', cw: 2, ch: 1, cost: 520_000, upkeep: 1_800, units: 12, jobs: 6, taxPerJob: 500, shop: { radius: 350, needResidents: 120 }, service: { key: 'shop', radius: 350 }, color: '#F2B33D', accent: '#E35D7A', glyph: 'מ' },

  // מסחר ותעסוקה
  { id: 'grocery', name: 'מכולת', cat: 'commercial', cw: 1, ch: 1, cost: 120_000, upkeep: 400, jobs: 4, taxPerJob: 650, shop: { radius: 400, needResidents: 150 }, service: { key: 'shop', radius: 400 }, color: '#E35D7A', glyph: 'מ' },
  { id: 'mall', name: 'מרכז מסחרי', cat: 'commercial', cw: 3, ch: 2, cost: 2_500_000, upkeep: 8_000, jobs: 80, taxPerJob: 700, shop: { radius: 1_200, needResidents: 3_000 }, service: { key: 'shop', radius: 600 }, color: '#C93C5E', glyph: 'ק' },
  { id: 'office', name: 'בניין משרדים', cat: 'commercial', cw: 2, ch: 2, cost: 1_500_000, upkeep: 5_000, jobs: 120, taxPerJob: 260, color: '#B39DDB', glyph: 'ע' },
  { id: 'industry', name: 'אזור תעשייה', cat: 'commercial', cw: 3, ch: 2, cost: 2_000_000, upkeep: 6_000, jobs: 200, taxPerJob: 320, noise: 260, color: '#6A4C93', glyph: 'ת' },

  // ציבור
  { id: 'kindergarten', name: 'גן ילדים', cat: 'public', cw: 1, ch: 1, cost: 250_000, upkeep: 2_200, service: { key: 'kindergarten', radius: 400 }, color: '#A0704A', glyph: 'ג' },
  { id: 'school', name: 'בית ספר', cat: 'public', cw: 3, ch: 2, cost: 2_000_000, upkeep: 10_000, jobs: 40, service: { key: 'school', radius: 800 }, color: '#8B5E3C', glyph: 'ס' },
  { id: 'clinic', name: 'מרפאה', cat: 'public', cw: 1, ch: 2, cost: 600_000, upkeep: 4_500, jobs: 10, service: { key: 'clinic', radius: 1_000 }, color: '#A0704A', glyph: '+' },
  { id: 'hospital', name: 'בית חולים', cat: 'public', cw: 3, ch: 2, cost: 12_000_000, upkeep: 55_000, jobs: 300, service: { key: 'hospital', radius: 4_000 }, color: '#7A4E2D', glyph: 'ח' },
  { id: 'community', name: 'מרכז קהילתי', cat: 'public', cw: 2, ch: 1, cost: 700_000, upkeep: 2_800, service: { key: 'community', radius: 800 }, color: '#A0704A', glyph: 'ק' },
  { id: 'synagogue', name: 'בית כנסת', cat: 'public', cw: 1, ch: 1, cost: 400_000, upkeep: 700, service: { key: 'religion', radius: 500 }, color: '#A0704A', glyph: 'כ' },
  { id: 'police', name: 'תחנת משטרה', cat: 'public', cw: 2, ch: 2, cost: 1_500_000, upkeep: 12_000, jobs: 25, service: { key: 'police', radius: 1_500 }, color: '#5B6C8F', glyph: 'מ' },

  // שירותים
  { id: 'solar', name: 'חוות סולארית', cat: 'utility', cw: 3, ch: 2, cost: 2_500_000, upkeep: 3_500, power: 900, color: '#7E95A8', glyph: '⚡' },
  { id: 'powerplant', name: 'תחנת כוח', cat: 'utility', cw: 2, ch: 3, cost: 7_000_000, upkeep: 18_000, jobs: 40, power: 4_500, noise: 200, color: '#5F7385', glyph: '⚡' },
  { id: 'water', name: 'מתקן מים', cat: 'utility', cw: 2, ch: 2, cost: 2_000_000, upkeep: 5_000, jobs: 10, water: 2_500, color: '#6F9FC0', glyph: '💧' },

  // פארקים ופיתוח
  { id: 'park_small', name: 'גינה', cat: 'park', cw: 1, ch: 1, cost: 150_000, upkeep: 500, service: { key: 'park', radius: 300 }, color: '#8CC572', glyph: '' },
  { id: 'park_large', name: 'פארק', cat: 'park', cw: 3, ch: 2, cost: 1_200_000, upkeep: 3_500, service: { key: 'park', radius: 700 }, color: '#6BAF5B', glyph: '' },
  { id: 'plaza', name: 'כיכר עירונית', cat: 'park', cw: 2, ch: 2, cost: 500_000, upkeep: 1_200, service: { key: 'park', radius: 350 }, color: '#D9D2C3', accent: '#8CC572', glyph: '' },
];

export const BUILDINGS: BuildingDef[] = RAW.map((b) => ({ ...b, w: b.cw * GRID, h: b.ch * GRID }));

export const BUILDING_BY_ID: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

export interface RoadDef {
  id: RoadType;
  name: string;
  width: number; // מטר
  costPerM: number;
  upkeepPerM: number; // לחודש
  color: string;
}

export const ROADS: Record<RoadType, RoadDef> = {
  street: { id: 'street', name: 'רחוב', width: 10, costPerM: 800, upkeepPerM: 2, color: '#CFCAC0' },
  avenue: { id: 'avenue', name: 'שדרה', width: 18, costPerM: 2_000, upkeepPerM: 6, color: '#BDB7AB' },
};

export const BALANCE = {
  map: { size: 3_000 },
  startBudgets: [5_000_000, 15_000_000, Infinity],
  daysPerSecondAt1x: 3, // 1x = חודש ב-10 שניות
  speeds: [0, 1, 2, 4],

  residentsPerUnit: 3.2,
  workforceShare: 0.45, // חלק מהתושבים שעובדים
  accessDistance: 14, // מרחק מקסימלי מקצה מבנה לשולי דרך (מטר)

  // אטרקטיביות מגורים: בסיס + תוספות לפי שירותים ברדיוס
  attract: {
    base: 0.35,
    shop: 0.12,
    kindergarten: 0.15,
    school: 0.12,
    clinic: 0.08,
    hospital: 0.04,
    park: 0.15,
    community: 0.05,
    religion: 0.05,
    police: 0.05,
    avenue: 0.08, // חזית לשדרה
    noisePenalty: 0.45,
    max: 1.2,
  },

  growthPerMonth: 0.18, // קצב אכלוס מקסימלי ביחס למספר יח"ד
  arnonaPerUnit: 380, // לחודש ליח"ד מאוכלסת, מוכפל בערך הקרקע
  landValue: { min: 0.6, perAttract: 0.6 },

  load: { perUnit: 1, perJob: 0.3 }, // עומס חשמל ומים
  demolishRefund: 0.25,
  shopCloseMonths: 4,
  shopCloseRatio: 0.3,
  shopReopenRatio: 0.5,

  undoDepth: 30,
  autosaveSeconds: 30,
};

export const WALK_RADIUS = 400; // לשכבת הנגישות בהליכה
export const WALK_SERVICES: ServiceKey[] = ['shop', 'kindergarten', 'school', 'park', 'clinic'];
