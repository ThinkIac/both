// Shared history guards for local JavaScript conversations.
const NO_CONTENT_WORDS = new Set(["a", "about", "add", "after", "again", "ah", "am", "an", "and", "anyway", "anyways", "apologies", "apologise", "apologize", "are", "as", "at", "away", "back", "be", "been", "before", "being", "bit", "but", "carry", "carrying", "continue", "cut", "did", "distracted", "do", "does", "done", "down", "earlier", "eh", "fine", "for", "get", "gets", "go", "goes", "going", "gone", "got", "had", "half", "has", "have", "he", "hello", "hey", "hi", "hmm", "how", "i", "if", "in", "interrupted", "is", "it", "just", "kind", "lot", "me", "message", "messages", "mid", "midway", "missed", "my", "never", "new", "no", "nope", "nothing", "now", "of", "off", "oh", "ok", "okay", "on", "one", "or", "our", "out", "pause", "paused", "please", "quiet", "really", "replied", "replies", "reply", "resume", "right", "said", "same", "say", "saying", "says", "she", "silence", "so", "sorry", "sort", "still", "tell", "than", "thank", "thanks", "that", "the", "them", "then", "these", "they", "this", "those", "thought", "thread", "to", "told", "um", "unfinished", "up", "us", "very", "was", "we", "well", "went", "were", "what", "when", "where", "which", "who", "why", "with", "yeah", "yes", "you", "your"]);
const ANSWERS_AN_EARLIER_TURN = new Set(["good to hear", "glad to hear", "sounds alright", "sounds good", "nice one", "thanks for telling me", "thanks for that", "say more", "tell me more about that", "how did the rest of it go", "anything good in it", "same as before", "same answer", "same again", "nothing new to add", "that is still the thing to do", "as i said", "as you said", "like i said", "you said", "you told me", "you mentioned", "back to what we", "where we were", "where were we", "the same goes for", "how did that go", "what was the best"]);
const CLAIMS_A_PAST = new RegExp("\\b(?:where\\s+we\\s+(?:were|left\\s+off|got\\s+to)|what\\s+were\\s+we\\s+(?:saying|on\\s+about|up\\s+to)|what\\s+were\\s+you\\s+saying|as\\s+(?:i|we)\\s+said|as\\s+before|same\\s+as\\s+before|you\\s+mentioned|earlier\\s+(?:you|we)|last\\s+time\\s+(?:we|you|i)\\b|what\\s+did\\s+i\\s+say|remind\\s+me\\s+(?:what|where|which|how)|carry\\s+on\\s+where|before\\s+we\\s+(?:broke\\s+off|stopped)|still\\s+here\\s*,?\\s+(?:if|so)|what\\s+(?:are|were)\\s+we\\s+(?:working\\s+on|on|talking\\s+about)|whatever\\s+you(?:'ve|\\s+have)\\s+been\\s+(?:doing|up\\s+to)|(?:a\\s+)?break\\s+does\\s+(?:a\\s+lot\\s+of\\s+|you\\s+)?good|keep\\s+it\\s+going\\s+(?:for\\s+)?another|since\\s+we\\s+last\\s+spoke|last\\s+we\\s+spoke|(?:we|i)\\s+(?:talked|spoke)\\s+about\\s+(?:it|that|this)|where\\s+(?:were\\s+we|did\\s+we\\s+get\\s+to|did\\s+we\\s+leave|have\\s+we\\s+got\\s+to))\\b", "i");
const GREETS_A_RETURN = new RegExp("^\\s*(?:(?:oh|ah|well|hello|hi|hey|right|ok|okay|and|so)\\s*[,!.]?\\s*)?(?:welcome\\s+back|you(?:'re|\\s+are)\\s+back|back\\s+again|(?:good|nice)\\s+to\\s+(?:see|have)\\s+you\\s+(?:again|back)|(?:hello|hi|hey)\\s+again)\\b", "i");

const flat = text => String(text || '').trim().replace(/\s+/g, ' ');
export function earlierTurns(memory, text = '') {
  const mine = flat(text).toLowerCase();
  return (Array.isArray(memory?.turns) ? memory.turns : []).filter(row => row && typeof row === 'object' && !Array.isArray(row) && flat(row.user) && flat(row.user).toLowerCase() !== mine);
}
export const anEarlierTurn = (memory, text = '') => earlierTurns(memory, text).length > 0;
export function bringsNothingOfItsOwn(text) {
  return (String(text || '').toLowerCase().match(/[a-z0-9']+/g) || []).every(word => NO_CONTENT_WORDS.has(word));
}
export function aPastThatIsNotThere(reply, memory, said = null) {
  if (anEarlierTurn(memory)) return false;
  const low = flat(reply).toLowerCase();
  if (!low) return false;
  if (CLAIMS_A_PAST.test(low) || GREETS_A_RETURN.test(low)) return true;
  return said !== null && bringsNothingOfItsOwn(said) && [...ANSWERS_AN_EARLIER_TURN].some(frame => low.includes(frame));
}
const A_BARE_YES = new RegExp("^\\W*(?:yes|yeah|yep|no|nope|ok|okay|sure|thanks|thank you|ta|right|cool|nice|hmm+|ah+|oh+)\\W*$", "i");
const A_QUESTION = new RegExp("^\\W*(?:what|where|when|who|why|how|which|do|does|did|is|are|was|were|can|could|should|would|will|shall|have|has|any)\\b", "i");
const A_WANT = new RegExp("\\b(?:want|wants|wanting|need|needs|needed|hoping|hope to|planning|plan to|going to|thinking of|thinking about)\\b", "i");
const THEIR_NEWS = new RegExp("\\b(?:i|we|my|our|me|mine|us)\\b|\\bive\\b|\\bim\\b", "i");

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const turnsBefore = memory => Array.isArray(memory?.turns) ? memory.turns.filter(isRecord) : [];
export const theTurnBefore = memory => turnsBefore(memory).at(-1) ?? null;
export const nothingSaidBefore = memory => !turnsBefore(memory).length;
export function theLinesBefore(memory, lookBack = 8) {
  const turns = turnsBefore(memory);
  return (lookBack === 0 ? turns : turns.slice(-lookBack)).map(turn => String(turn.user || '').trim()).filter(Boolean);
}
export const theLineBefore = (memory, lookBack = 8) => theLinesBefore(memory, lookBack).at(-1) || '';
export function isTheirNews(line, words = 3) {
  const said = flat(line), low = said.toLowerCase();
  if ((said ? said.split(' ').length : 0) < words) return false;
  return !said.endsWith('?') && !A_QUESTION.test(low) && !A_BARE_YES.test(low) && !A_WANT.test(low) && THEIR_NEWS.test(low);
}
export const theNewsTurnBefore = (memory, words = 3) => theLinesBefore(memory).reverse().find(line => isTheirNews(line, words)) || '';
function patternTest(pattern) {
  const expression = typeof pattern === 'string' ? new RegExp(pattern, 'i') : pattern;
  return line => { expression.lastIndex = 0; return expression.test(line); };
}
export const theEarlierLine = (memory, pattern, lookBack = 8) => theLinesBefore(memory, lookBack).reverse().find(patternTest(pattern)) || '';
export const theEarlierLinesThat = (memory, pattern, lookBack = 8) => theLinesBefore(memory, lookBack).filter(patternTest(pattern));
export function onlyWithAnEarlierTurn(reader) {
  return function guarded(memory, ...args) {
    return nothingSaidBefore(memory) ? null : reader(memory, ...args);
  };
}
export function firstBotLine(memory) {
  const turn = turnsBefore(memory).find(turn => flat(turn.bot ?? ''));
  return turn ? flat(turn.bot) : '';
}
