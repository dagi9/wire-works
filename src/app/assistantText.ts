import { presentCommandLine } from './actionPresentation';

interface CommandRule {
  pattern: RegExp;
  label: string;
}

const NUMBER = '-?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const NAME = '(?:"[^"\\r\\n]+"|[A-Z][A-Za-z0-9_-]*)';
const ID = '[A-Za-z0-9_-]+';
const KEY_VALUE = '[A-Za-z_]\\w*=\\S+';

const COMMAND_RULES: CommandRule[] = [
  { pattern: new RegExp(`^name\\s+${NAME}`), label: 'Rename the project' },
  { pattern: new RegExp(`^tol\\s+(?:modelling|fabrication|print)\\s+${NUMBER}`), label: 'Change a tolerance' },
  { pattern: new RegExp(`^sketch\\s+${NAME}`), label: 'Create a sketch' },
  { pattern: new RegExp(`^rename\\s+sk_${ID}\\s+${NAME}`), label: 'Rename a sketch' },
  { pattern: new RegExp(`^line\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}`), label: 'Add a wire path' },
  { pattern: new RegExp(`^circle\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}`), label: 'Add a wire path' },
  { pattern: new RegExp(`^arc\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}`), label: 'Add a wire path' },
  { pattern: new RegExp(`^cubic\\s+${NUMBER}(?:\\s+${NUMBER}){7}`), label: 'Add a wire path' },
  { pattern: new RegExp(`^shape\\s+(?:rect|ellipse|polygon|star)\\s+${NUMBER}(?:\\s+${NUMBER}){2,4}`), label: 'Add a shape' },
  { pattern: new RegExp(`^curve\\s+splitat\\s+${ID}\\s+${ID}`), label: 'Split crossing wire paths' },
  { pattern: new RegExp(`^curve\\s+split\\s+${ID}(?:\\s+${NUMBER})?`), label: 'Split a wire path' },
  { pattern: new RegExp(`^curve\\s+offset\\s+${ID}\\s+${NUMBER}`), label: 'Offset a wire path' },
  { pattern: new RegExp(`^curve\\s+fillet\\s+${ID}\\s+${ID}\\s+${NUMBER}`), label: 'Round a corner' },
  { pattern: new RegExp(`^curve\\s+wire\\s+${ID}\\s+(?:off|${NUMBER})`), label: 'Change a wire diameter' },
  { pattern: new RegExp(`^curve\\s+delete\\s+${ID}`), label: 'Delete a wire path' },
  { pattern: new RegExp(`^mirror\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}`), label: 'Mirror the selection' },
  { pattern: new RegExp(`^strand\\s+(?:sk_${ID}\\s+)?${NAME}`), label: 'Create a strand' },
  { pattern: new RegExp(`^underlay\\s+(?:remove|data:\\S+|https?:\\S+)(?:\\s+${KEY_VALUE})*`), label: 'Change the reference image' },
  { pattern: new RegExp(`^stroke\\s+${NUMBER}(?:\\s+${NUMBER}){3,}(?:\\s+${KEY_VALUE})*`), label: 'Add a freehand stroke' },
  { pattern: new RegExp(`^trace\\s+${ID}\\s+(?:curve\\s+${ID}|points\\s+${NUMBER}(?:\\s+${NUMBER})*)`), label: 'Trace a silhouette' },
  { pattern: new RegExp(`^stone\\s+add\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}(?:\\s+${NAME})?(?:\\s+${KEY_VALUE})*`), label: 'Add a stone' },
  { pattern: new RegExp(`^bead\\s+add\\s+${NUMBER}\\s+${NUMBER}(?:\\s+${NAME})?(?:\\s+${KEY_VALUE})*`), label: 'Add a bead' },
  { pattern: new RegExp(`^resin\\s+add\\s+${NUMBER}\\s+${NUMBER}\\s+${NUMBER}(?:\\s+${NAME})?(?:\\s+${KEY_VALUE})*`), label: 'Add a resin region' },
  { pattern: new RegExp(`^finding\\s+add\\s+${ID}(?:\\s+${NAME})?(?:\\s+${KEY_VALUE})*`), label: 'Add a finding' },
  { pattern: new RegExp(`^component\\s+remove\\s+${ID}`), label: 'Delete a part' },
  { pattern: new RegExp(`^group\\s+(?:add|rename)\\s+${NAME}(?:\\s+${ID})*`), label: 'Change a named section' },
  { pattern: new RegExp(`^group\\s+(?:join|leave)\\s+${ID}(?:\\s+${ID})*`), label: 'Change a named section' },
  { pattern: new RegExp(`^group\\s+(?:lock|unlock|hide|show|delete)\\s+${ID}(?:\\s+${ID})*`), label: 'Change a named section' },
  { pattern: new RegExp(`^param\\s+(?:(?:set|remove)\\s+)?${KEY_VALUE}`), label: 'Change a parameter' },
  { pattern: new RegExp(`^relation\\s+(?:wrap|tangent|concentric|symmetric|offset|length|remove)\\s+${ID}(?:\\s+${ID})*(?:\\s+${KEY_VALUE})*`), label: 'Change a design relation' },
  { pattern: new RegExp(`^library\\s+add\\s+(?:stone|bead|finding|technique|recipe)\\s+${NAME}(?:\\s+${KEY_VALUE})*`), label: 'Save a library entry' },
  { pattern: new RegExp(`^library\\s+remove\\s+${ID}`), label: 'Remove a library entry' },
  { pattern: new RegExp(`^recipe\\s+rcp_${ID}(?:\\s+${KEY_VALUE})*`), label: 'Insert a technique' },
  { pattern: new RegExp(`^jig\\s+(?:v2\\s+)?${NAME}(?:\\s+${KEY_VALUE})*`), label: 'Generate a jig' },
  { pattern: new RegExp(`^(?:ring|pendant|cuff)\\s+${KEY_VALUE}(?:\\s+${KEY_VALUE})*`), label: 'Generate a piece' },
  { pattern: new RegExp(`^(?:ring|pendant|cuff)(?=\\s*(?:$|[.!?,]))`), label: 'Generate a piece' },
  { pattern: new RegExp(`^material\\s+${KEY_VALUE}(?:\\s+${KEY_VALUE})*`), label: 'Record a material batch' },
  { pattern: new RegExp(`^calibration\\s+${ID}\\s+${NUMBER}\\s+${NUMBER}\\s+[A-Za-z,-]+(?:\\s+[A-Za-z,-]+)?`), label: 'Record a calibration set' },
  { pattern: new RegExp(`^fixture\\s+${NAME}\\s+(?:mandrels|angle-bend|coil|pull-through|surface|other)(?:\\s+${KEY_VALUE})*`), label: 'Record a fixture' },
  { pattern: new RegExp(`^measure\\s+(?:reject\\s+${ID}\\s+${NAME}|${KEY_VALUE}(?:\\s+${KEY_VALUE})*)`), label: 'Record a measurement' },
  { pattern: new RegExp(`^specimen\\s+${KEY_VALUE}(?:\\s+${KEY_VALUE})*`), label: 'Record a physical specimen' },
  { pattern: new RegExp(`^test\\s+result\\s+${ID}\\s+${KEY_VALUE}(?:\\s+${KEY_VALUE})*`), label: 'Record a physical result' },
  { pattern: new RegExp(`^release\\s+feat_${ID}\\s+(?:Preview|ManufacturingValidated)`), label: 'Set the release label' },
  { pattern: new RegExp(`^weave\\s+generate\\s+${ID}(?:\\s+${KEY_VALUE})*`), label: 'Create a weave' }
];

interface CommandMatch {
  length: number;
  rule: CommandRule;
}

function matchCommand(value: string): CommandMatch | null {
  for (const rule of COMMAND_RULES) {
    const match = rule.pattern.exec(value);
    if (match) return { length: match[0].length, rule };
  }
  return null;
}

function present(command: string, rule: CommandRule): string {
  const normalized = command.replace(/"([^"]*)"/g, '$1');
  const presentation = presentCommandLine(normalized);
  if (presentation.title !== 'Assistant action') {
    const detail = presentation.detail?.replace(/"([^"]*)"/g, '$1');
    return detail && detail !== 'The assistant asked to change the project.'
      ? `${presentation.title} — ${detail}`
      : presentation.title;
  }
  return rule.label;
}

function replaceCommandPrefix(value: string): string {
  const match = matchCommand(value);
  if (!match) return value;
  return `${present(value.slice(0, match.length), match.rule)}${value.slice(match.length)}`;
}

function sanitizeBackticks(value: string): string {
  return value.replace(/`([^`\r\n]+)`/g, (whole, content: string) => {
    const match = matchCommand(content.trim());
    if (!match) return whole;
    const leading = content.slice(0, content.indexOf(content.trim()));
    const trailing = content.slice(content.trimEnd().length);
    const command = content.trim().slice(0, match.length);
    return `${leading}${present(command, match.rule)}${trailing}`;
  });
}

function sanitizeExplicitPrefixes(value: string): string {
  const prefix = /\b(?:run|command):\s*/i.exec(value);
  if (!prefix) return value;
  const restStart = prefix.index + prefix[0].length;
  return value.slice(0, restStart) + replaceCommandPrefix(value.slice(restStart));
}

function sanitizeLine(line: string): string {
  const withBackticks = sanitizeBackticks(line);
  const withPrefix = sanitizeExplicitPrefixes(withBackticks);
  const lineMatch = /^(\s*(?:(?:[-*]|\d+[.)])\s+)?)(.*)$/.exec(withPrefix);
  if (!lineMatch) return withPrefix;
  const [, prefix, body] = lineMatch;
  return prefix + replaceCommandPrefix(body);
}

export function sanitizeAssistantText(text: string): string {
  return text
    .split('\n')
    .map(sanitizeLine)
    .join('\n')
    .replace(/\blist_commands\b/gi, 'the available app actions')
    .replace(/\brun_command\b/gi, 'an app action');
}
