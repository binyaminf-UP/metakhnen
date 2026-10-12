import '@fontsource/rubik/hebrew-400.css';
import '@fontsource/rubik/hebrew-600.css';
import '@fontsource/rubik/hebrew-700.css';
import '@fontsource/rubik/latin-400.css';
import '@fontsource/rubik/latin-600.css';
import '@fontsource/rubik/latin-700.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { requestPersistence, type SaveFile, type SlotId } from './storage/save';
import { GameScreen } from './ui/gameScreen';
import { showMenu } from './ui/menuScreen';
import type { World } from './game/world';

registerSW({ immediate: true });
requestPersistence();

const app = document.getElementById('app')!;

function menu() {
  showMenu(app, { play });
}

function play(slot: SlotId, save: SaveFile | null, newWorld?: World) {
  const world = save?.world ?? newWorld!;
  const g = new GameScreen(app, world, slot, save?.camera ?? null, () => menu());
  // מאפשר בדיקה מהקונסול
  (window as any).__game = g;
}

menu();
