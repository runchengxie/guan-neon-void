import { getCompanionModePresentation } from './companion-identity.js';
import { COMPANION_MODE_ORDER } from './companion-modes.js';
import type { HangarPreview } from './hangar-preview.js';
import { portraitPath } from './portrait-path.js';
import { getCompanionVoicePack, PROLOGUE } from './story-data.js';
import type { PortraitMap } from './types/entities.js';
import type { CompanionMode } from './types/settings.js';

type Contact = CompanionMode | 'navigator';
type Mood = keyof PortraitMap;

// The same questions stay selected across calls so a player can follow
// a shared memory through the three XINGYU presets.
const TOPICS: Record<Mood, string> = {
  neutral: '在忙吗？',
  smile: '樱桃呢？',
  serious: '怎么配合？',
  battle: '来导弹了！',
};

const REPLIES: Record<Contact, Record<Mood, string>> = {
  assault: {
    neutral: '舰长，来得正好！我刚给开衫缝了颗扣子。您看，是不是缝高了一格？',
    smile: '冰箱里最后那颗？我藏起来了。您换个预设再问问我呀！',
    serious: '您咬住前面那架。我有两门炮，能帮您把旁边那架赶走。',
    battle: '放热诱弹！快，趁它转弯，咱们从它背后绕过去！',
  },
  repair: {
    neutral: '在补您的机翼。上回给您补的那块，今天只找回了铆钉。',
    smile: '您真换了预设来问呀？藏樱桃的也是我。去看看您的茶杯。',
    serious: '护盾快见底就叫我。我能修机身，也能让护盾恢复得快些。开火得靠您。',
    battle: '先放热诱弹！您躲一下，别拿我刚补好的机翼去挡！',
  },
  salvage: {
    neutral: '在找东西。您袖子里。有颗扣子。',
    smile: '杯底。给您的。',
    serious: '补给我去捡。您开火。',
    battle: '放热诱弹！别捡。那个会炸。',
  },
  navigator: {
    neutral: '我在校对航线。你看，土星背面有个小点，昨晚还没有。它刚才又挪了一下。',
    smile: '星羽一早就把樱桃放进你杯子里了。她还让我替她保密到午饭。我看表了，刚过十二点。',
    serious: '我会报前方的情况。听见自爆蜂就先拉开距离，别迎头飞过去。',
    battle: '快放热诱弹！……等等，你是不是又在值班室里排练？',
  },
};

function contactDetails(id: Contact) {
  if (id === 'navigator') return { name: '星', role: '领航员', portraits: PROLOGUE.portrait };
  const identity = getCompanionModePresentation(id);
  return {
    name: identity.persona,
    role: `XINGYU · ${identity.modeLabel}`,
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
  let contact: Contact = getMode();
  let mood: Mood = 'neutral';

  const refresh = () => {
    const { name, role, portraits } = contactDetails(contact);
    get('crew-name').textContent = name;
    get('crew-role').textContent = role;
    get('crew-channel').textContent = contact === 'navigator' ? '舰桥 · 领航频道' : '僚机 · 共享记忆';
    get('crew-response').textContent = REPLIES[contact][mood];
    photo.alt = `${name} · ${TOPICS[mood]}`;
    photo.src = portraitPath(portraits[mood]!);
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
      button.append(image, name);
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
