import { getCompanionModePresentation } from '../companions/companion-identity.js';
import { COMPANION_MODE_ORDER } from '../companions/companion-modes.js';
import { t } from '../i18n.js';
import { getCompanionVoicePack, PROLOGUE } from '../story/story-data.js';
import type { PortraitMap } from '../types/entities.js';
import type { CompanionMode } from '../types/settings.js';
import type { HangarPreview } from './hangar-preview.js';
import { portraitPath } from './portrait-path.js';

type Contact = CompanionMode | 'navigator';
type Mood = keyof PortraitMap;

// The same questions stay selected across calls so a player can follow
// a shared memory through the three XINGYU presets.
const TOPICS: Record<Mood, string> = {
  neutral: t('crew.room.topic.neutral'),
  smile: t('crew.room.topic.smile'),
  serious: t('crew.room.topic.serious'),
  battle: t('crew.room.topic.battle'),
};

const REPLIES: Record<Contact, Record<Mood, string>> = {
  assault: {
    neutral: t('crew.room.assault.neutral'),
    smile: t('crew.room.assault.smile'),
    serious: t('crew.room.assault.serious'),
    battle: t('crew.room.assault.battle'),
  },
  repair: {
    neutral: t('crew.room.repair.neutral'),
    smile: t('crew.room.repair.smile'),
    serious: t('crew.room.repair.serious'),
    battle: t('crew.room.repair.battle'),
  },
  salvage: {
    neutral: t('crew.room.salvage.neutral'),
    smile: t('crew.room.salvage.smile'),
    serious: t('crew.room.salvage.serious'),
    battle: t('crew.room.salvage.battle'),
  },
  navigator: {
    neutral: t('crew.room.navigator.neutral'),
    smile: t('crew.room.navigator.smile'),
    serious: t('crew.room.navigator.serious'),
    battle: t('crew.room.navigator.battle'),
  },
};

function contactDetails(id: Contact) {
  if (id === 'navigator') return { name: t('crew.room.name'), role: t('crew.room.role'), portraits: PROLOGUE.portrait };
  const identity = getCompanionModePresentation(id);
  return {
    name: identity.persona,
    role: t('crew.room.preset', { mode: identity.modeLabel }),
    portraits: getCompanionVoicePack(id).portrait,
  };
}

export function setupCrewQuarters(
  doc: Document,
  preview: HangarPreview | null,
  getMode: () => CompanionMode,
) {
  const get = (id: string) => doc.getElementById(id)!;
  const room = get('crew-room');
  const shipButton = get('btn-hangar-ship');
  const roomButton = get('btn-crew');
  const photo = get('crew-portrait') as HTMLImageElement;
  const motion = get('crew-motion');
  const eyes = motion.querySelector('image')!;
  photo.onpointermove = e => {
    if (!motion.clientWidth) return;
    const x = e.offsetX / photo.clientWidth - 0.5;
    const y = e.offsetY / photo.clientHeight - 0.5;
    eyes.style.transform = 'translate(' + x * 5 + 'px,' + y * 4 + 'px)';
  };
  photo.onpointerleave = () => { eyes.style.transform = ''; };
  let contact: Contact = getMode();
  let mood: Mood = 'neutral';

  const refresh = () => {
    const { name, role, portraits } = contactDetails(contact);
    get('crew-name').textContent = name;
    get('crew-role').textContent = role;
    get('crew-channel').textContent = contact === 'navigator' ? t('crew.room.bridge') : t('crew.room.shared');
    get('crew-response').textContent = REPLIES[contact][mood];
    photo.alt = `${name} · ${TOPICS[mood]}`;
    photo.src = portraitPath(portraits[mood]!);
    const idle = contact === 'assault' && mood === 'neutral';
    motion.dataset.idle = idle ? 'yes' : 'no';
    if (idle) eyes.setAttribute('href', photo.src);
    for (const button of room.querySelectorAll<HTMLButtonElement>('button')) {
      const selected = button.dataset.contact === contact || button.dataset.mood === mood;
      button.setAttribute('aria-pressed', String(selected));
    }
  };

  function mountChoices() {
    for (const id of [...COMPANION_MODE_ORDER, 'navigator'] as const) {
      const { name, portraits } = contactDetails(id);
      const button = doc.createElement('button');
      button.type = 'button';
      button.dataset.contact = id;
      const image = doc.createElement('img');
      image.alt = '';
      image.src = portraitPath(portraits.neutral!);
      button.append(image, id === 'navigator' ? name : t(`crew.room.${id}.tab`));
      button.addEventListener('click', () => { contact = id; refresh(); });
      get('crew-contacts').append(button);
    }
    for (const key of Object.keys(TOPICS) as Mood[]) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.dataset.mood = key;
      button.textContent = TOPICS[key];
      button.addEventListener('click', () => { mood = key; refresh(); });
      get('crew-topics').append(button);
    }
  }

  function showRoom(visible: boolean) {
    get('hangar-ship').classList.toggle('hidden', visible);
    room.classList.toggle('hidden', !visible);
    shipButton.setAttribute('aria-pressed', String(!visible));
    roomButton.setAttribute('aria-pressed', String(visible));
  }

  function showShip() {
    showRoom(false);
    preview?.start();
  }

  function openRoom() {
    if (!room.classList.contains('hidden')) return;
    preview?.stop();
    if (!get('crew-contacts').childElementCount) mountChoices();
    contact = getMode();
    mood = 'neutral';
    refresh();
    showRoom(true);
    roomButton.focus({ preventScroll: true });
  }
  roomButton.addEventListener('click', openRoom);
  shipButton.addEventListener('click', showShip);
  get('btn-hangar-back').addEventListener('click', () => showRoom(false));
  get('hangar').addEventListener('keydown', event => {
    if (event.key !== 'Escape' || room.classList.contains('hidden')) return;
    showShip();
    shipButton.focus();
  });
  return openRoom;
}
