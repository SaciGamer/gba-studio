import { createHash } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { compileTransitionMask, transitionMaskKey, TRANSITION_HEIGHT, TRANSITION_WIDTH } from '../../../shared/transitionMask';
import { transitionPresetFilename } from '../../../shared/transitionPresets';
import { withEventContext } from '../events/EventDiagnostics';
import type { RuntimeResource } from '../types/RuntimeResources';
import type AssetBuilder from './AssetBuilder';
import { writeBuildFileIfChanged } from './WriteBuildFile';
import { transitionPresetPath } from '../../services/transitionPresetAssets';
import { compileTransitionSpriteTiles } from './TransitionSpriteTiles';

export async function prepareTransitionMasks(resources: RuntimeResource[], directory: string, output: string, assets: AssetBuilder): Promise<ReadonlyMap<string, string>> {
  const references = new Map<string, { filename: string; invert: boolean; event: { id: string; command: string } }>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const object = value as Record<string, unknown>;
    const args = object.args as Record<string, unknown> | undefined;
    if (typeof object.command === 'string' && ['EVENT_FADE_IN', 'EVENT_FADE_OUT', 'EVENT_CHANGE_SCENE'].includes(object.command) && typeof args?.transitionMask === 'string' && args.transitionMask) {
      const filename = args.transitionMask;
      const invert = args.invertTransition === true;
      references.set(transitionMaskKey(filename, invert), { filename, invert, event: { id: String(object.id), command: object.command } });
    }
    Object.values(object).forEach(visit);
  };
  visit(resources);

  const symbols = new Map<string, string>();
  const definitions = ['#include "resource_types.h"'];
  for (const [key, { filename, invert, event }] of references) {
    try {
      if (path.basename(filename) !== filename || !/\.png$/i.test(filename)) throw new Error('Expected a PNG filename from assets/transitions');
      const projectPath = path.join(directory, filename);
      const renamedProjectPath = path.join(directory, transitionPresetFilename(filename));
      const source = [projectPath, renamedProjectPath].find(candidate => fs.existsSync(candidate)) ?? transitionPresetPath(filename) ?? projectPath;
      const { width, height, rgba } = await assets.readTransitionPixels(source);
      if (width !== TRANSITION_WIDTH || height !== TRANSITION_HEIGHT) throw new Error('Expected a 240 × 160 transition mask');
      const mask = compileTransitionMask(rgba, invert);
      const symbol = `gba_transition_${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
      if (mask.kind === 'window') {
        definitions.push(`static const uint16_t ${symbol}_rows[] = {${mask.rows.join(',')}};`);
        definitions.push(`static const uint8_t ${symbol}_indices[] = {${mask.indices.join(',')}};`);
        definitions.push(`extern const TransitionMaskData ${symbol} = { ${symbol}_rows, ${symbol}_indices, ${mask.outside} };`);
      } else {
        const { tiles, maps, indices } = compileTransitionSpriteTiles(mask.pixels);
        definitions.push(`static const uint32_t ${symbol}_tiles[] = {${tiles.join(',')}};`);
        definitions.push(`static const uint16_t ${symbol}_maps[] = {${maps.join(',')}};`);
        definitions.push(`static const uint8_t ${symbol}_indices[] = {${indices.join(',')}};`);
        definitions.push(`extern const TransitionMaskData ${symbol} = { nullptr, ${symbol}_indices, false, ${symbol}_tiles, ${symbol}_maps };`);
      }
      symbols.set(key, symbol);
    } catch (error) {
      throw withEventContext(event, new Error(`${filename}: ${(error as Error).message}`));
    }
  }
  if (symbols.size) writeBuildFileIfChanged(output, definitions.join('\n') + '\n', 'utf8');
  else if (fs.existsSync(output)) fs.unlinkSync(output);
  return symbols;
}
