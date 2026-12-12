/** A single short, literal sentence from the task title. No model call or inferred progress. */
export function taskBubble(title: string, waiting = false) {
  const text = title.replace(/\s+/g, ' ').trim().split(/[.!?](?:\s|$)/, 1)[0].trim();
  if (!text) return waiting ? 'I need your input.' : 'I’m starting this task.';
  const name = text.length > 58 ? text.slice(0, 57).replace(/\s+\S*$/, '') + '…' : text;
  return (waiting ? 'I need input on ' : 'I’m working on ') + '“' + name + '”.';
}
