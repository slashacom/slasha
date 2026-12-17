import type { IconComponent } from '~/components/icons/types';
import { BracketsCurlyOutline18 } from '~/components/icons/nucleo/BracketsCurlyOutline18';
import { CodeOutline18 } from '~/components/icons/nucleo/CodeOutline18';
import { FileContentOutline18 } from '~/components/icons/nucleo/FileContentOutline18';
import { FileImageOutline18 } from '~/components/icons/nucleo/FileImageOutline18';
import { FileLockOutline18 } from '~/components/icons/nucleo/FileLockOutline18';
import { FileOutline18 } from '~/components/icons/nucleo/FileOutline18';
import { FileSettingsOutline18 } from '~/components/icons/nucleo/FileSettingsOutline18';
import { FileZipOutline18 } from '~/components/icons/nucleo/FileZipOutline18';
import { HashtagOutline18 } from '~/components/icons/nucleo/HashtagOutline18';
import { SquareTerminalOutline18 } from '~/components/icons/nucleo/SquareTerminalOutline18';

const NAME_MAP: Record<string, IconComponent> = {
  dockerfile: SquareTerminalOutline18,
  makefile: SquareTerminalOutline18,
  gnumakefile: SquareTerminalOutline18,
  '.gitignore': FileSettingsOutline18,
  '.gitattributes': FileSettingsOutline18,
  '.env': FileLockOutline18,
  '.env.local': FileLockOutline18,
  '.env.example': FileLockOutline18,
  'cargo.toml': FileSettingsOutline18,
  'cargo.lock': FileLockOutline18,
  'package.json': BracketsCurlyOutline18,
  'package-lock.json': FileLockOutline18,
  'pnpm-lock.yaml': FileLockOutline18,
  'yarn.lock': FileLockOutline18,
  'tsconfig.json': FileSettingsOutline18,
  'readme.md': FileContentOutline18,
  license: FileContentOutline18,
};

const EXT_MAP: Record<string, IconComponent> = {
  ts: CodeOutline18,
  tsx: CodeOutline18,
  js: CodeOutline18,
  jsx: CodeOutline18,
  mjs: CodeOutline18,
  cjs: CodeOutline18,
  rs: CodeOutline18,
  go: CodeOutline18,
  py: CodeOutline18,
  rb: CodeOutline18,
  java: CodeOutline18,
  kt: CodeOutline18,
  swift: CodeOutline18,
  c: CodeOutline18,
  cpp: CodeOutline18,
  h: CodeOutline18,
  hpp: CodeOutline18,
  php: CodeOutline18,
  lua: CodeOutline18,
  zig: CodeOutline18,
  vue: CodeOutline18,
  svelte: CodeOutline18,
  sh: SquareTerminalOutline18,
  bash: SquareTerminalOutline18,
  zsh: SquareTerminalOutline18,
  fish: SquareTerminalOutline18,
  json: BracketsCurlyOutline18,
  jsonc: BracketsCurlyOutline18,
  yaml: BracketsCurlyOutline18,
  yml: BracketsCurlyOutline18,
  toml: BracketsCurlyOutline18,
  xml: BracketsCurlyOutline18,
  html: CodeOutline18,
  css: FileOutline18,
  scss: FileOutline18,
  sass: FileOutline18,
  less: FileOutline18,
  md: FileContentOutline18,
  mdx: FileContentOutline18,
  txt: FileContentOutline18,
  rst: FileContentOutline18,
  png: FileImageOutline18,
  jpg: FileImageOutline18,
  jpeg: FileImageOutline18,
  gif: FileImageOutline18,
  webp: FileImageOutline18,
  svg: FileImageOutline18,
  ico: FileImageOutline18,
  avif: FileImageOutline18,
  zip: FileZipOutline18,
  tar: FileZipOutline18,
  gz: FileZipOutline18,
  rar: FileZipOutline18,
  '7z': FileZipOutline18,
  sql: HashtagOutline18,
  graphql: HashtagOutline18,
  prisma: HashtagOutline18,
};

export function getFileIcon(filename: string): IconComponent {
  const lower = filename.toLowerCase();

  if (NAME_MAP[lower]) {
    return NAME_MAP[lower];
  }
  if (lower.startsWith('dockerfile')) {
    return SquareTerminalOutline18;
  }
  if (lower.startsWith('.env')) {
    return FileLockOutline18;
  }

  const ext = lower.split('.').pop() ?? '';
  return EXT_MAP[ext] ?? FileContentOutline18;
}
