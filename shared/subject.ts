// What a chat is called: the subject of the first thing it was asked, the way most AI chats name a session.

/** The opening request in a few words: its first sentence, without the polite lead-in, cut at a word and never mid-word. */
export function subject(text: string, max = 46): string {
  let s = (text.split('\n').find((line) => line.trim()) ?? '').replace(/\s+/g, ' ').trim();
  // "slow 60 ..." keeps a scripted agent at its desk (docs/make-it-yours.md): it is not part of the subject.
  s = s.replace(/^slow \d+\s+/i, '');
  for (let i = 0; i < 3; i++) {
    s = s.replace(/^(hey|hi|hello|ok|okay|so|well|please|pls)\b[,!.]*\s+/i, '')
      .replace(/^(can|could|would|will) you\b(\s+please)?\s+/i, '')
      .replace(/^(i (want|need|would like) you to|i'd like you to|help me( to)?)\s+/i, '');
  }
  // The first sentence is the subject when it says enough on its own.
  const stop = s.search(/[.!?](\s|$)/);
  if (stop >= 10) s = s.slice(0, stop);
  s = s.replace(/[\s.,;:!?-]+$/, '');
  if (s.length > max) {
    s = s.slice(0, max);
    const space = s.lastIndexOf(' ');
    if (space > max * .5) s = s.slice(0, space);
    s = `${s.replace(/[\s.,;:!?-]+$/, '')}…`;
  }
  return s ? s[0].toUpperCase() + s.slice(1) : 'New chat';
}
