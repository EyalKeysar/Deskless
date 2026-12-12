// Works out what to do on the PC when the phone's text box changes. Comparing
// whole texts copes with autocorrect, swipe typing and any language.

const splitter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const split = (text) => [...splitter.segment(text)].map((s) => s.segment);

// Windows apps delete an emoji with one Backspace, but accents one at a time.
const backspaces = (char) => (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(char) ? 1 : [...char].length);

// Returns how many Backspaces to press, then what to type.
export function textChange(before, after) {
  const [a, b] = [split(before), split(after)];
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return { del: a.slice(same).reduce((n, char) => n + backspaces(char), 0), add: b.slice(same).join('') };
}
