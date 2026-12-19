// Moves the real Windows cursor, presses real buttons and keys, types text and
// magnifies the screen.
import koffi from 'koffi';

const user32 = koffi.load('user32.dll');
const SendInput = user32.func('uint32_t __stdcall SendInput(uint32_t count, void *inputs, int size)');
const GetCursorPos = user32.func('int __stdcall GetCursorPos(void *point)');
const GetSystemMetrics = user32.func('int __stdcall GetSystemMetrics(int index)');
koffi.struct('POINT', { x: 'int32_t', y: 'int32_t' });
const MonitorFromPoint = user32.func('intptr_t __stdcall MonitorFromPoint(POINT point, uint32_t flags)');
const GetMonitorInfoW = user32.func('int __stdcall GetMonitorInfoW(intptr_t monitor, void *info)');
const magnification = koffi.load('Magnification.dll');
const MagInitialize = magnification.func('int __stdcall MagInitialize()');
const MagSetFullscreenTransform = magnification.func('int __stdcall MagSetFullscreenTransform(float level, int x, int y)');
const SetProcessDpiAwarenessContext = user32.func('int __stdcall SetProcessDpiAwarenessContext(intptr_t value)');

SetProcessDpiAwarenessContext(-4); // real pixels on every monitor, whatever its scaling

const INPUT_SIZE = 40; // sizeof(INPUT) on 64-bit Windows
const MOVE = 0x0001, ABSOLUTE = 0x8000, VIRTUAL_DESKTOP = 0x4000, WHEEL = 0x0800;
const BACK_DOWN = 0x0080, BACK_UP = 0x0100, BACK_BUTTON = 1; // the extra button on the side of many mice
const BUTTONS = { left: [0x0002, 0x0004], right: [0x0008, 0x0010] };
const EXTENDED = 0x0001, KEY_UP = 0x0002, UNICODE = 0x0004;
const KEYS = { backspace: 0x08, tab: 0x09, enter: 0x0d, escape: 0x1b, left: 0x25, right: 0x27, windows: 0x5b,
  mute: 0xad, volumedown: 0xae, volumeup: 0xaf, next: 0xb0, previous: 0xb1, play: 0xb3 };
const EXTENDED_KEYS = new Set(['left', 'right', 'windows', 'mute', 'volumedown', 'volumeup', 'next', 'previous', 'play']);

function sendMouse(flags, { x = 0, y = 0, data = 0 } = {}) {
  const input = Buffer.alloc(INPUT_SIZE); // type 0 is mouse
  input.writeInt32LE(x, 8);
  input.writeInt32LE(y, 12);
  input.writeInt32LE(data, 16);
  input.writeUInt32LE(flags, 20);
  SendInput(1, input, INPUT_SIZE);
}

// Each event is { code } for a key or { unit } for a character, plus flags.
function sendKeys(events) {
  const input = Buffer.alloc(INPUT_SIZE * events.length);
  events.forEach(({ code = 0, unit = 0, flags }, i) => {
    const at = i * INPUT_SIZE;
    input.writeUInt32LE(1, at); // type 1 is keyboard
    input.writeUInt16LE(code, at + 8);
    input.writeUInt16LE(unit, at + 10);
    input.writeUInt32LE(flags, at + 12);
  });
  SendInput(events.length, input, INPUT_SIZE);
}

let magnifierReady = false;

export const windowsInput = {
  // Size of the main monitor. Its top left corner is always 0, 0.
  mainScreen() { return { w: GetSystemMetrics(0), h: GetSystemMetrics(1) }; },
  // The monitor at a spot, or the closest one. right and bottom are its last pixels.
  monitorAt(x, y) {
    const info = Buffer.alloc(40);
    info.writeUInt32LE(40, 0);
    GetMonitorInfoW(MonitorFromPoint({ x: Math.round(x), y: Math.round(y) }, 2), info); // 2: nearest
    const [left, top, right, bottom] = [4, 8, 12, 16].map((at) => info.readInt32LE(at));
    return { left, top, right: right - 1, bottom: bottom - 1 };
  },
  position() {
    const point = Buffer.alloc(8);
    GetCursorPos(point);
    return { x: point.readInt32LE(0), y: point.readInt32LE(4) };
  },
  move(x, y) {
    // SendInput wants 0..65535 across the box around all monitors.
    const [left, top, width, height] = [76, 77, 78, 79].map((i) => GetSystemMetrics(i));
    const scale = (n, from, size) => Math.floor(((n - from + 0.5) * 65536) / size);
    sendMouse(MOVE | ABSOLUTE | VIRTUAL_DESKTOP, { x: scale(x, left, width), y: scale(y, top, height) });
  },
  button(name, down) { sendMouse(BUTTONS[name][down ? 0 : 1]); },
  // 120 is one notch of a mouse wheel; smaller steps scroll smoothly.
  scroll(amount) { sendMouse(WHEEL, { data: amount }); },
  tap(key) {
    const flags = EXTENDED_KEYS.has(key) ? EXTENDED : 0;
    sendKeys([{ code: KEYS[key], flags }, { code: KEYS[key], flags: flags | KEY_UP }]);
  },
  // Goes back in the browser or folder under the cursor.
  back() {
    sendMouse(BACK_DOWN, { data: BACK_BUTTON });
    sendMouse(BACK_UP, { data: BACK_BUTTON });
  },
  // Windows + Tab: shows every open window to choose from.
  showWindows() {
    const [win, tab] = [KEYS.windows, KEYS.tab];
    sendKeys([{ code: win, flags: EXTENDED }, { code: tab, flags: 0 }, { code: tab, flags: KEY_UP }, { code: win, flags: EXTENDED | KEY_UP }]);
  },
  // Types any language or emoji, whatever keyboard layout the PC is set to.
  type(text) {
    const events = [];
    for (let i = 0; i < text.length; i++) {
      const unit = text.charCodeAt(i);
      events.push({ unit, flags: UNICODE }, { unit, flags: UNICODE | KEY_UP });
    }
    if (events.length) sendKeys(events);
  },
  // Magnifies all monitors: a desktop spot d is shown at (d - offset) * level.
  // Windows undoes it when this program ends. Returns false if Windows refuses.
  zoom(level, x, y) {
    magnifierReady ||= !!MagInitialize();
    return magnifierReady && !!MagSetFullscreenTransform(level, Math.round(x), Math.round(y));
  },
};
