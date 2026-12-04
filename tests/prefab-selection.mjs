import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const left = fs.readFileSync('src/renderer/frontend/src/components/LeftPanel.tsx', 'utf8');
const world = fs.readFileSync('src/renderer/frontend/src/components/gameWorld/GameWorld.tsx', 'utf8');
const select = left.match(/const selectPrefabForEdit = .*?\n  };/s)?.[0];
const remove = world.match(/const deleteSelection = .*?\n    };/s)?.[0];
assert.ok(select && remove, 'Selection and Delete handlers must be present');
const compiled = ts.transpile(`${select}\n${remove}`, { target: ts.ScriptTarget.ES2020 });

for (const type of ['actor', 'trigger']) {
  let selection = { id: 'scene', _resourceType: 'scene' };
  let utils = { selectedSceneIds: ['scene'], tileEditSceneId: 'scene', activeSceneObject: { id: 'object' }, activeTriggerId: 'object', pendingPrefabPlacement: 'prefab' };
  let selectedKey;
  const context = vm.createContext({
    setElementSelected: value => { selection = value; },
    setSettingUtils: update => { utils = update(utils); },
    setGlobalSelectedKey: value => { selectedKey = value; },
    elementSelectedRef: { get current() { return selection; } },
    settingUtilsRef: { get current() { return utils; } },
  });
  vm.runInContext(`${compiled}\nselectPrefabForEdit({id:'prefab',type:'${type}'});`, context);
  assert.equal(selection._resourceType, 'prefab');
  assert.equal(utils.selectedSceneIds.length, 0);
  assert.equal(utils.activeSceneObject, null);
  assert.equal(utils.tileEditSceneId, null);
  assert.equal(selectedKey, 'prefabs-prefab:prefab');
  // Stale scene selection must never reach the scene deletion path.
  utils = { ...utils, selectedSceneIds: ['scene'] };
  vm.runInContext('deleteSelection();', context);
  assert.equal(selection, null);
  assert.equal(utils.selectedSceneIds.length, 0);
}
console.log('Prefab selection and Delete regression checks passed.');
