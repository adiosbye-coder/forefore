// public/assets/plant/ 스캔 → src/data/plant_assets.ts 매니페스트 생성
// 실행: npm run assets:plants   (이미지 추가·교체 후 재실행)
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLANT = join(ROOT, 'public', 'assets', 'plant');
const OUT = join(ROOT, 'src', 'data', 'plant_assets.ts');
const IMG = /\.(png|jpe?g|webp)$/i;

/** Phase 별 폴더 매핑 (P4 는 루트의 4xxx.png 도 포함) */
const FOLDERS = [
  { phase: 'P1', dir: '상태1 선태식물' },
  { phase: 'P2', dir: '상태2 양치식물' },
  { phase: 'P3', dir: '상태3 종자식물' },
  { phase: 'P4', dir: '아마존 식재나무' },
];

const lead = (f) => parseInt(f.match(/^\d+/)?.[0] ?? '999', 10);
const nameOf = (f) => f.replace(IMG, '').replace(/^\d+\s*[.]?\s*/, '').trim() || f;
const byNum = (a, b) => lead(a) - lead(b) || a.localeCompare(b, 'ko');

const out = { P1: [], P2: [], P3: [], P4: [] };
for (const { phase, dir } of FOLDERS) {
  const abs = join(PLANT, dir);
  let files = [];
  try { files = readdirSync(abs).filter((f) => IMG.test(f) && statSync(join(abs, f)).isFile()); } catch { /* 폴더 없음 → 폴백 아이콘 */ }
  for (const f of files.sort(byNum)) out[phase].push({ name: nameOf(f), file: `${dir}/${f}`, cutout: /\.png$/i.test(f) });
}
// 루트 4xxx.png (투명 배경 고목 일러스트)
for (const f of readdirSync(PLANT).filter((f) => /^4\d{3}\.png$/i.test(f)).sort()) {
  out.P4.push({ name: `고목 ${f.slice(0, 4)}`, file: f, cutout: true });
}

const lines = [
  '// ⚠ 자동 생성 파일 — scripts/gen-plant-assets.mjs (npm run assets:plants) 로 재생성',
  '// public/assets/plant/ 폴더 스캔 결과. 한글 경로는 plantUrl() 에서 encodeURI 처리.',
  "import type { PhaseId } from './game_constants';",
  '',
  'export interface PlantAsset { name: string; file: string; cutout: boolean }',
  '',
  'export const PLANT_ASSETS: Record<PhaseId, PlantAsset[]> = {',
  ...Object.entries(out).map(([p, list]) => `  ${p}: [\n${list.map((a) => `    { name: ${JSON.stringify(a.name)}, file: ${JSON.stringify(a.file)}, cutout: ${a.cutout} },`).join('\n')}\n  ],`),
  '};',
  '',
];
writeFileSync(OUT, lines.join('\n'), 'utf8');
console.log('plant_assets.ts', Object.entries(out).map(([p, l]) => `${p}:${l.length}`).join(' '));
