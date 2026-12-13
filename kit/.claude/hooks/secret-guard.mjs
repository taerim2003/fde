// PreToolUse 훅(Write|Edit|MultiEdit|Bash): API 키가 파일·로그·브라우저로 새는 걸 막는다.
// 막을 때는 exit 2 + stderr로 이유와 안전한 대안을 Claude에게 돌려준다(도구 호출은 실행되지 않음).
//
// 막는 것
//  1) 파일 내용에 실제 비밀값(환경변수 중 KEY/TOKEN/SECRET 값)이나 키 패턴(sk-ant-…, sk-…, AIza…, ghp_…, 개인키)이 들어감
//  2) .env 파일에 비밀값을 적음 (.env.example의 빈 값은 허용)
//  3) 브라우저 코드(public/, *.html, VITE_/NEXT_PUBLIC_/REACT_APP_ 변수)에 키를 넣거나 LLM API를 직접 호출함
//  4) 터미널에서 비밀값을 그대로 출력하는 명령(env, printenv, echo $…KEY, cat .env 등), .env를 git에 올리는 명령
import { readStdinJSON } from './lib.mjs';

const input = await readStdinJSON();
const tool = input?.tool_name;
const ti = input?.tool_input || {};

const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD)/i;
const KEY_PATTERNS = [
  [/sk-ant-[A-Za-z0-9_\-]{16,}/, 'Anthropic 키 형식'],
  [/\bsk-(?:proj-)?[A-Za-z0-9_\-]{20,}/, 'OpenAI 키 형식'],
  [/\bAIza[0-9A-Za-z_\-]{30,}/, 'Google 키 형식'],
  [/\bghp_[A-Za-z0-9]{30,}/, 'GitHub 토큰 형식'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '개인키'],
];
// 지금 환경에 실제로 들어 있는 비밀값들(16자 이상만)
const LIVE_SECRETS = Object.entries(process.env)
  .filter(([k, v]) => SECRET_NAME.test(k) && typeof v === 'string' && v.length >= 16)
  .map(([k, v]) => [k, v]);

function block(reason, fix) {
  console.error(`[secret-guard] 차단: ${reason}\n대안: ${fix}`);
  process.exit(2);
}

function findSecret(text) {
  for (const [name, value] of LIVE_SECRETS) if (text.includes(value)) return `환경변수 ${name}의 실제 값`;
  for (const [re, label] of KEY_PATTERNS) if (re.test(text)) return label;
  return null;
}

if (tool === 'Write' || tool === 'Edit' || tool === 'MultiEdit') {
  const file = String(ti.file_path || '');
  const text = [ti.content, ti.new_string, ...(Array.isArray(ti.edits) ? ti.edits.map((e) => e?.new_string) : [])]
    .filter((x) => typeof x === 'string')
    .join('\n');
  const base = file.split(/[\\/]/).pop() || '';

  const hit = findSecret(text);
  if (hit) block(`${base}에 ${hit}이 들어감`, '값을 코드·문서에 적지 말고 서버에서 process.env.이름 으로만 읽을 것.');

  if (/^\.env(\..+)?$/.test(base) && !/\.example$|\.sample$|\.template$/.test(base)) {
    const filled = text.split('\n').find((l) => /^\s*[A-Z0-9_]*(KEY|TOKEN|SECRET|PASSWORD)[A-Z0-9_]*\s*=\s*\S{8,}/.test(l));
    if (filled) block(`${base}에 비밀값을 적음`, '키는 이미 환경변수로 주입돼 있으면 그대로 쓰고, .env에는 적지 말 것. 예시는 .env.example에 빈 값으로.');
  }

  const isBrowserFile = /(^|[\\/])(public|static|client|frontend)[\\/]/.test(file) || /\.(html|jsx|tsx|vue|svelte)$/.test(file);
  const exposesEnv = /\b(VITE_|NEXT_PUBLIC_|REACT_APP_)[A-Z0-9_]*(KEY|TOKEN|SECRET)/.test(text);
  const directLlm = /api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com/.test(text);
  if (exposesEnv) block(`${base}에서 브라우저로 노출되는 환경변수(VITE_/NEXT_PUBLIC_/REACT_APP_)에 키를 둠`, '브라우저는 우리 서버의 /api/... 만 부르고, LLM 호출은 서버에서 할 것.');
  if (isBrowserFile && directLlm) block(`${base}(브라우저 코드)에서 LLM API를 직접 호출함`, '브라우저 → 우리 서버(/api/...) → LLM 순서로 바꿀 것. 키는 서버에만.');
}

if (tool === 'Bash') {
  const cmd = String(ti.command || '');
  const masked = /sed\s+['"]?s\/=\.\*\/|cut\s+-d\s*['"]?=['"]?\s+-f\s*1|awk\s+-F\s*['"]?=['"]?\s+['"]?\{\s*print\s+\$1/.test(cmd);

  const hit = findSecret(cmd);
  if (hit) block(`명령에 ${hit}이 들어감(터미널 로그에 남음)`, '값을 명령에 직접 쓰지 말고 환경변수 이름으로 참조할 것.');

  const prints = [
    [/(^|[;&|]\s*)(env|printenv|set|export\s+-p)\s*($|[;&|])/, '환경변수 전체 출력'],
    [/(^|[;&|]\s*)printenv\s+\w*(KEY|TOKEN|SECRET)/i, '비밀 환경변수 출력'],
    [/\b(echo|printf)\b[^|;&]*\$\{?\w*(KEY|TOKEN|SECRET|PASSWORD)/i, '비밀 환경변수 출력'],
    [/console\.log\([^)]*process\.env(\.|\[)\s*['"]?\w*(KEY|TOKEN|SECRET)/i, 'node로 비밀 환경변수 출력'],
    [/print\([^)]*(os\.environ|os\.getenv|getenv)[^)]*(KEY|TOKEN|SECRET)/i, 'python으로 비밀 환경변수 출력'],
    [/print\(\s*(dict\()?os\.environ\s*\)?\s*\)/, 'python으로 환경변수 전체 출력'],
    [/\b(cat|less|more|head|tail|bat)\s+[^|;&]*\.env(\s|$)/, '.env 내용 출력'],
  ];
  const existenceOnly = /print\(\s*(bool|len)\(|is not None|!= None/.test(cmd); // 값 대신 있는지만 확인하는 건 허용
  for (const [re, label] of prints) {
    if (re.test(cmd) && !masked && !(existenceOnly && /python/.test(label))) {
      block(`${label} → 터미널 로그에 값이 남음`, `이름만 확인: env | grep -iE "anthropic|openai|key|base_url" | sed 's/=.*/=***/'  / 값이 있는지만: [ -n "$ANTHROPIC_API_KEY" ] && echo set  (python: print(bool(os.getenv("ANTHROPIC_API_KEY"))))`);
    }
  }
  if (/\bgit\s+add\b[^;&|]*(\s|\/)\.env(\s|$)/.test(cmd)) block('.env를 git에 추가함', '.env는 .gitignore에 두고 커밋하지 말 것.');
}

process.exit(0);
