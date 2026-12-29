// Invented players, invented results and the demo profile. Nothing here is calculated or fetched.

// Names a profile can take. Pip is not one of them: it belongs to the guest example.
export const HANDLES = { juno: 'Juno', luma: 'Luma', tock: 'Tock', fern: 'Fern', biscuit: 'Biscuit', nimbus: 'Nimbus' };
export const AVATARS = ['lamp', 'bat', 'axolotl', 'golem', 'moth', 'mole', 'gecko', 'beetle'];
export const FIRST_AVATAR = 'lamp';
export const GUEST_EXAMPLE = { name: 'Pip', avatar: FIRST_AVATAR };

/** The one demo result. Whoever is at the controls gets this same prewritten run. */
export const RUN = { rank: 4, time: '01:08.420', previous: '01:09.670', gain: '1.250', health: 90 };

export const RIVALS = [
  { rank: 1, name: 'Brio', avatar: 'golem', tone: 'amber', time: '01:05.310', health: 96 },
  { rank: 2, name: 'Quill', avatar: 'moth', tone: 'slate', time: '01:06.180', health: 88 },
  { rank: 3, name: 'Saffron', avatar: 'bat', tone: 'teal', time: '01:07.940', health: 100 },
  { rank: 5, name: 'Marble', avatar: 'mole', tone: 'plum', time: '01:09.050', health: 72 },
  { rank: 6, name: 'Ziggy', avatar: 'gecko', tone: 'plum', time: '01:10.760', health: 84 },
  { rank: 7, name: 'Onyx', avatar: 'beetle', tone: 'amber', time: '01:12.230', health: 61 },
  { rank: 8, name: 'Wick', avatar: 'axolotl', tone: 'teal', time: '01:14.900', health: 78 },
];

const KEY = 'arcade-club-demo';
const GUEST = { active: null, profiles: [] };

const isHandle = (id) => typeof id === 'string' && Object.hasOwn(HANDLES, id);

/** Turns stored text back into a state. Only ids from the lists above survive. */
export function parse(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { return GUEST; }
  if (!Array.isArray(saved?.profiles)) return GUEST;
  const profiles = [];
  for (const entry of saved.profiles) {
    if (!isHandle(entry?.handle) || !AVATARS.includes(entry.avatar)) continue;
    if (profiles.some((other) => other.handle === entry.handle)) continue;
    profiles.push({ handle: entry.handle, avatar: entry.avatar, shown: entry.shown === true });
  }
  const active = profiles.some((profile) => profile.handle === saved.active) ? saved.active : null;
  return { active, profiles };
}

export function reduce(state, action) {
  const change = (patch) => ({
    ...state,
    profiles: state.profiles.map((profile) => (profile.handle === state.active ? { ...profile, ...patch } : profile)),
  });
  switch (action.type) {
    case 'create':
      if (!isHandle(action.handle) || !AVATARS.includes(action.avatar)) return state;
      if (state.profiles.some((profile) => profile.handle === action.handle)) return state;
      return { active: action.handle, profiles: [...state.profiles, { handle: action.handle, avatar: action.avatar, shown: false }] };
    case 'switch':
      return state.profiles.some((profile) => profile.handle === action.handle) ? { ...state, active: action.handle } : state;
    case 'guest':
      return { ...state, active: null };
    case 'avatar':
      return AVATARS.includes(action.avatar) ? change({ avatar: action.avatar }) : state;
    case 'shown':
      return change({ shown: action.shown === true });
    case 'reset':
      return change({ avatar: FIRST_AVATAR, shown: false });
    case 'delete':
      return { active: null, profiles: state.profiles.filter((profile) => profile.handle !== state.active) };
    default:
      return state;
  }
}

/** Tab storage when the browser allows it, memory when it does not. */
export function openStore() {
  let storage = null;
  let state = GUEST;
  try {
    storage = globalThis.sessionStorage ?? null;
    state = parse(storage?.getItem(KEY));
  } catch { storage = null; }
  return {
    get state() { return state; },
    send(action) {
      state = reduce(state, action);
      try {
        if (state.profiles.length) storage?.setItem(KEY, JSON.stringify(state));
        else storage?.removeItem(KEY);
      } catch { storage = null; }
    },
  };
}

export const activeProfile = (state) => state.profiles.find((profile) => profile.handle === state.active) ?? null;
export const freeHandles = (state) =>
  Object.keys(HANDLES).filter((id) => !state.profiles.some((profile) => profile.handle === id));
