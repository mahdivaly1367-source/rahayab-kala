'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getGraph, getSummary, searchKnowledge, normalizeFa } = require('../src/knowledge/knowledge-service');

test('graph has stable version and populated multidimensional axes', () => {
  const graph = getGraph();
  const summary = getSummary();
  assert.equal(graph.graph_version, '2.0.0');
  assert.equal(summary.counts.topics, 13);
  assert.ok(summary.counts.nodes > 100);
  assert.ok(summary.counts.relations > 100);
  assert.ok(summary.axes.nature > 0);
  assert.ok(summary.axes.system > 0);
  assert.ok(summary.axes.application > 0);
  assert.ok(summary.axes.store_taxonomy > 0);
});

test('category tree starts at a synthetic root with the 18 current top-level store categories', () => {
  const graph = getGraph();
  const root = graph.nodes.find(node => node.id === 'store.root.all');
  assert.ok(root);
  assert.equal(root.label, 'دسته‌بندی‌های دیجی‌کالا');
  assert.equal(root.status, 'synthetic_navigation_root');
  const top = graph.relations.filter(edge => edge.type === 'child_of' && edge.target === root.id)
    .map(edge => graph.nodes.find(node => node.id === edge.source))
    .filter(Boolean);
  assert.equal(top.length, 18);
  assert.ok(top.every(node => node.id.startsWith('store.root.') && node.id !== 'store.root.all'));
  assert.equal(top[0].label, 'موبایل');
  assert.equal(top[17].label, 'محصولات بومی و محلی');
});

test('legacy category references remain visibly unverified', () => {
  const graph = getGraph();
  const legacy = graph.nodes.filter(node => node.taxonomy_origin === 'community_legacy_snapshot');
  assert.ok(legacy.length > 100);
  assert.ok(legacy.every(node => node.evidence_status === 'legacy_reference_unverified'));
  assert.ok(legacy.some(node => node.label === 'موتور برق'));
  assert.ok(graph.category_tree_counts.source_reference_categories >= legacy.length);
  assert.match(graph.category_tree_policy, /legacy_reference_unverified/);
});
test('topic aliases are indexed by semantic search', () => {
  const result = searchKnowledge('فناوری');
  assert.ok(result.results.some(item => item.node_id === 'topic.technology'));
});

test('Persian normalization unifies Arabic and Persian character variants', () => {
  assert.equal(normalizeFa('موتور كولر'), normalizeFa('موتور کولر'));
  assert.equal(normalizeFa('استپر‌موتور'), normalizeFa('استپر موتور'));
});

test('search for motor returns multiple semantic concepts instead of one flat product bucket', () => {
  const result = searchKnowledge('موتور');
  assert.ok(result.total > 0);
  const ids = result.results.map(item => item.node_id);
  assert.ok(ids.includes('concept.generator'));
  assert.ok(ids.includes('concept.electric-motor') || ids.includes('concept.motion-power'));
});

test('search distinguishes automotive idle stepper from industrial stepper', () => {
  const result = searchKnowledge('استپر موتور');
  const ids = result.results.map(item => item.node_id);
  assert.ok(ids.includes('concept.automotive-idle-stepper'));
  assert.ok(ids.includes('concept.industrial-stepper'));
});

test('greenhouse search exposes the collection route and evidenced product observations', () => {
  const result = searchKnowledge('گلخانه');
  assert.ok(result.total > 0);
  const greenhouse = result.results.find(item => item.node_id === 'system.greenhouse');
  assert.ok(greenhouse);
  assert.ok(greenhouse.related_products.some(product => product.product_id === 'dkp-7669891'));
});

test('unverified candidate is never represented as an available or verified product', () => {
  const graph = getGraph();
  const candidate = graph.nodes.find(node => node.node_type === 'product_candidate');
  assert.ok(candidate);
  assert.equal(candidate.identity_status, 'unverified_candidate');
  assert.equal(candidate.availability_status, 'unknown');
  assert.equal(candidate.digikala_url, null);
});
