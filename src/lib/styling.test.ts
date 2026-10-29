import { describe, expect, test } from 'bun:test';
import { normalizeGarment, organization, STARTER_TARGETS, analyzeLook, withUsage } from './styling';
const garment = (id: string, category = 'top') => normalizeGarment({ id, category, colour: 'cream' });
describe('real wardrobe rules', () => {
  test('one garment immediately triggers gaps for absent categories', () => {
    const result = organization([garment('1')], STARTER_TARGETS);
    expect(result.rows.find(x => x.category === 'bottom')?.gap).toBe(true);
    expect(result.rows.find(x => x.category === 'top')?.percentage).toBe(100);
  });
  test('category proportions use actual garment counts', () => {
    const result = organization([garment('1'), garment('2'), garment('3', 'bottom'), garment('4', 'shoe')], STARTER_TARGETS);
    expect(result.rows.find(x => x.category === 'top')?.percentage).toBe(50);
    expect(result.rows.find(x => x.category === 'bottom')?.percentage).toBe(25);
  });
  test('editable targets change gaps', () => {
    expect(organization([garment('1')], { ...STARTER_TARGETS, bottom: 0 }).rows.find(x => x.category === 'bottom')?.gap).toBe(false);
  });
  test('manual analysis uses selected colour and texture attributes', () => {
    expect(analyzeLook([garment('1'), garment('2', 'bottom')]).reasons).toEqual(['Cohesive palette', 'Consistent texture', 'Complete silhouette']);
  });
  test('only saved looks contribute to garment usage', () => {
    const looks = [{ id: 'l', garmentIds: ['1'], status: 'saved' as const, analysis: '', reasons: [], date: '' }, { id: 'd', garmentIds: ['1'], status: 'discarded' as const, analysis: '', reasons: [], date: '' }];
    expect(withUsage([garment('1')], looks)[0].usageCount).toBe(1);
  });
  test('thirty wardrobe items are accepted without count monetization', () => {
    expect(organization(Array.from({ length: 30 }, (_, i) => garment(String(i))), STARTER_TARGETS).rows[0].count).toBe(30);
  });
});