// bot/memory/filler.py, Apache-2.0. Keep semantic words such as 'right' and 'as well'.
const tailOff = new Set('tho though lol lmao haha ha hehe tbh ngl imo idk innit x xx xxx actually btw'.split(' '));
const phrases = ['by the way', 'out of interest', 'while im at it', 'whilst im at it', 'as it happens', 'if thats ok', "if that's ok", 'if you dont mind', "if you don't mind", 'come to think of it', 'now i think of it', 'now that i think of it'];
const askTail = [...phrases, 'btw', 'actually'].sort((a, b) => b.length - a.length);
const inTheWay = new Set('actually really honestly literally genuinely basically'.split(' '));
const words = value => String(value || '').trim().split(/\s+/).filter(Boolean);
const bare = word => word.toLowerCase().replace(/^[.,;:!?]+|[.,;:!?]+$/g, '');
function stripPhrases(value, tails) {
  let text = words(value).join(' '), changed = true;
  while (changed && text) {
    changed = false;
    const stripped = text.replace(/[ .,;:!?]+$/, ''), low = stripped.toLowerCase();
    for (const phrase of tails) {
      if (!low.endsWith(` ${phrase}`) && low !== phrase) continue;
      const cut = stripped.slice(0, -phrase.length).replace(/[ ,;:-]+$/, '');
      if (cut) { text = words(cut).join(' '); changed = true; }
      break;
    }
  }
  return text;
}
export function withoutFiller(value) {
  const parts = words(value);
  while (parts.length > 1 && tailOff.has(bare(parts.at(-1)))) parts.pop();
  return stripPhrases(parts.join(' '), phrases);
}
export const withoutTheEndShrug = value => stripPhrases(value, askTail);
export function withoutTheShrug(value) {
  const parts = words(value), kept = parts.filter(word => !inTheWay.has(bare(word)));
  return (kept.length ? kept : parts).join(' ');
}
