/** A single short, literal sentence from the task title. No model call or inferred progress. */
export function taskBubble(title: string, waiting = false) {
  const text = title.replace(/\s+/g, ' ').trim().split(/[.!?](?:\s|$)/, 1)[0].trim();
  if (!text) return waiting ? 'I need your input.' : 'I’m starting this task.';
  const name = text.length > 58 ? text.slice(0, 57).replace(/\s+\S*$/, '') + '…' : text;
  const action = /^(fix|prevent|count|add|build|check|review|compare|plan|test|update|write|run|create|implement|investigate|debug|design|make|deploy|verify|improve|find|remove|refactor) (.+)$/i.exec(name);
  if (action && !waiting) {
    const verb = action[1].toLowerCase();
    const stem = verb === 'plan' ? 'plann' : verb === 'run' ? 'runn' : verb === 'debug' ? 'debugg' : verb.replace(/e$/, '');
    return 'I’m ' + stem + 'ing ' + action[2] + (name.endsWith('…') ? '' : '.');
  }
  return (waiting ? 'I need input on ' : 'I’m working on ') + '“' + name + '”.';
}
