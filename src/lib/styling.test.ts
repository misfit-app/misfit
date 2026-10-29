import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { normalizeGarment, organization, STARTER_TARGETS, analyzeLook, withUsage, canFinishReferences, referenceAttributes } from './styling';
const garment = (id: string, category = 'top') => normalizeGarment({ id, category, colour: 'cream' });
describe('real wardrobe rules', () => {
  test('onboarding requires between fifteen and twenty references', () => {
    assert.equal(canFinishReferences(14), false);
    assert.equal(canFinishReferences(15), true);
    assert.equal(canFinishReferences(20), true);
    assert.equal(canFinishReferences(21), false);
  });
  test('reference duel choices seed the initial style profile', () => {
    assert.equal(referenceAttributes([3, 5, 9]).colour, 'expressive colour');
    assert.equal(referenceAttributes([0, 7, 12]).fit, 'tailored');
  });
  test('proportion and fit influence manual analysis', () => {
    const wide = [garment('1'), garment('2', 'bottom')].map(x => ({ ...x, proportion: 'wide' }));
    assert.equal(analyzeLook(wide).reasons[2], 'Generous proportions');
  });
  test('one garment immediately triggers gaps for absent categories', () => {
    const result = organization([garment('1')], STARTER_TARGETS);
    assert.equal(result.rows.find(x => x.category === 'bottom')?.gap, true);
    assert.equal(result.rows.find(x => x.category === 'top')?.percentage, 100);
  });
  test('category proportions use actual garment counts', () => {
    const result = organization([garment('1'), garment('2'), garment('3', 'bottom'), garment('4', 'shoe')], STARTER_TARGETS);
    assert.equal(result.rows.find(x => x.category === 'top')?.percentage, 50);
    assert.equal(result.rows.find(x => x.category === 'bottom')?.percentage, 25);
  });
  test('editable targets change gaps', () => {
    assert.equal(organization([garment('1')], { ...STARTER_TARGETS, bottom: 0 }).rows.find(x => x.category === 'bottom')?.gap, false);
  });
  test('manual analysis uses selected colour and texture attributes', () => {
    assert.deepEqual(analyzeLook([garment('1'), garment('2', 'bottom')]).reasons, ['Cohesive palette', 'Consistent texture', 'Complete silhouette']);
  });
  test('only saved looks contribute to garment usage', () => {
    const looks = [{ id: 'l', garmentIds: ['1'], status: 'saved' as const, analysis: '', reasons: [], date: '' }, { id: 'd', garmentIds: ['1'], status: 'discarded' as const, analysis: '', reasons: [], date: '' }];
    assert.equal(withUsage([garment('1')], looks)[0].usageCount, 1);
  });
  test('thirty wardrobe items are accepted without count monetization', () => {
    assert.equal(organization(Array.from({ length: 30 }, (_, i) => garment(String(i))), STARTER_TARGETS).rows[0].count, 30);
  });
});