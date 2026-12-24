'use strict';

const { getGraph } = require('../src/knowledge/knowledge-service');
const graph = getGraph();
const errors = [];
const warnings = [];

const fail = message => errors.push(message);
const nodeTypes = new Set(graph.node_types || []);
const axes = new Set((graph.axes || []).map(axis => axis.id));
const relationSpecs = new Map((graph.relation_types || []).map(item => [item.id, item]));
const nodes = new Map();

if (graph.schema_version !== '1.0.0') fail('Unsupported schema_version.');
if (!graph.graph_id || !graph.graph_version) fail('Missing graph_id or graph_version.');
if (!Array.isArray(graph.nodes) || !Array.isArray(graph.relations)) fail('nodes and relations must be arrays.');

for (const node of graph.nodes || []) {
  if (!node.id || typeof node.id !== 'string') { fail('Node without a string id.'); continue; }
  if (nodes.has(node.id)) fail('Duplicate node id: ' + node.id);
  nodes.set(node.id, node);
  if (!nodeTypes.has(node.node_type)) fail('Unknown node_type on ' + node.id + ': ' + node.node_type);
  if (!axes.has(node.axis)) fail('Unknown axis on ' + node.id + ': ' + node.axis);
  if (typeof node.label !== 'string' || !node.label.trim()) fail('Missing label on ' + node.id);
  if (node.aliases != null && !Array.isArray(node.aliases)) fail('aliases must be an array on ' + node.id);
  if (node.node_type === 'evidence_source' && node.url != null && !(node.url.startsWith('https://') || node.url.startsWith('http://'))) fail('Evidence URL must be absolute or null: ' + node.id);
}

const dkpReferences = new Map();
for (const node of nodes.values()) {
  if (node.node_type !== 'product_observation' && node.node_type !== 'product_candidate') continue;
  const dkp = node.product_id || node.candidate_product_id;
  if (!/^dkp-\d+$/.test(String(dkp || ''))) fail('Invalid DKP reference on ' + node.id);
  if (dkpReferences.has(dkp)) fail('Duplicate DKP reference: ' + dkp);
  dkpReferences.set(dkp, node.id);
  if (node.availability_status !== 'unknown') fail('Product availability must remain unknown until live verification: ' + node.id);
  if (node.node_type === 'product_observation') {
    if (node.identity_status !== 'affiliate_redirect_target_identified') fail('Unexpected product identity status: ' + node.id);
    if (!/^https:\/\/www\.digikala\.com\/product\/dkp-\d+\/$/.test(node.digikala_url || '')) fail('Invalid canonical product URL: ' + node.id);
  } else {
    if (node.identity_status !== 'unverified_candidate') fail('Candidate node must be marked unverified: ' + node.id);
    if (node.digikala_url !== null) fail('Unverified candidate must not expose a verified Digikala URL: ' + node.id);
  }
}

const relationIds = new Set();
const relationCounts = new Set();
for (const relation of graph.relations || []) {
  if (relationIds.has(relation.id)) fail('Duplicate relation id: ' + relation.id);
  relationIds.add(relation.id);
  if (relation.source === relation.target) fail('Self-referential relation: ' + relation.id);
  const source = nodes.get(relation.source);
  const target = nodes.get(relation.target);
  if (!source) { fail('Dangling relation source: ' + relation.id + ' -> ' + relation.source); continue; }
  if (!target) { fail('Dangling relation target: ' + relation.id + ' -> ' + relation.target); continue; }
  const spec = relationSpecs.get(relation.type);
  if (!spec) { fail('Unknown relation type: ' + relation.type); continue; }
  const allowedFrom = spec.from.split('|');
  const allowedTo = spec.to.split('|');
  if (!allowedFrom.includes(source.node_type)) fail('Invalid source type for ' + relation.type + ': ' + relation.id);
  if (!allowedTo.includes(target.node_type)) fail('Invalid target type for ' + relation.type + ': ' + relation.id);
  const signature = relation.source + '|' + relation.target + '|' + relation.type;
  if (relationCounts.has(signature)) fail('Duplicate semantic relation: ' + signature);
  relationCounts.add(signature);
}

for (const node of nodes.values()) {
  if (node.node_type !== 'product_observation' && node.node_type !== 'product_candidate') continue;
  const outgoing = (graph.relations || []).filter(relation => relation.source === node.id);
  for (const required of ['classified_as','used_in','serves_application','has_evidence']) {
    if (!outgoing.some(relation => relation.type === required)) fail('Product node missing required relation ' + required + ': ' + node.id);
  }
  if (!outgoing.some(relation => relation.type === 'has_evidence' && nodes.get(relation.target)?.node_type === 'evidence_source')) {
    fail('Product node missing evidence source: ' + node.id);
  }
}

const topics = [...nodes.values()].filter(node => node.node_type === 'topic');
if (topics.length < 10) fail('Topic-first navigation requires at least 10 broad topic roots.');
for (const topic of topics) {
  if (topic.axis !== 'topic') fail('Topic root must use the topic axis: ' + topic.id);
  if (!(graph.relations || []).some(relation => relation.type === 'topic_contains' && relation.source === topic.id)) {
    fail('Topic root has no child branches: ' + topic.id);
  }
}
if ((graph.axes || []).every(axis => axis.id !== 'topic')) fail('Missing topic axis.');
if (!relationSpecs.has('topic_contains')) fail('Missing topic_contains relation type.');

const taxonomyRoot = nodes.get('store.root.all');
if (!taxonomyRoot || taxonomyRoot.node_type !== 'store_category') fail('Missing synthetic category navigation root.');
const officialRoots = [...nodes.values()].filter(node =>
  node.id.startsWith('store.root.') && node.id !== 'store.root.all'
);
if (officialRoots.length !== 18) fail('Expected 18 observed top-level store categories.');
for (const root of officialRoots) {
  if (!(graph.relations || []).some(edge => edge.type === 'child_of' && edge.source === root.id && edge.target === taxonomyRoot.id)) {
    fail('Top-level category is not attached to the navigation root: ' + root.id);
  }
}
const namingStandard = graph.naming_standard;
if (!namingStandard || namingStandard.version !== '0.1.0') fail('Missing or unsupported Persian category naming standard.');
for (const node of nodes.values()) {
  if (node.node_type !== 'store_category') continue;
  if (!node.canonical_label || node.canonical_label !== node.label) fail('Store category is missing its canonical display label: ' + node.id);
  if (node.naming_standard_version !== '0.1.0') fail('Store category is missing naming standard version: ' + node.id);
  if (!Array.isArray(node.category_path)) fail('Store category is missing category_path: ' + node.id);
  if (node.category_path.length && node.category_path[node.category_path.length - 1].id !== node.id) {
    fail('Category breadcrumb must end at the selected category: ' + node.id);
  }
  if (node.aliases != null && !Array.isArray(node.aliases)) fail('Category aliases must be an array: ' + node.id);
}

for (const node of nodes.values()) {
  if (node.taxonomy_origin === 'community_legacy_snapshot' && node.evidence_status !== 'legacy_reference_unverified') {
    fail('Legacy imported category is not explicitly marked unverified: ' + node.id);
  }
}

for (const relation of graph.relations || []) {
  if (relation.type === 'discovery_route_in_store') {
    if (!relation.evidence_id || !nodes.has(relation.evidence_id)) fail('Store discovery route missing valid evidence_id: ' + relation.id);
    if (relation.confidence === 'low' && !relation.note) warnings.push('Low-confidence route has no note: ' + relation.id);
  }
  if (relation.type === 'has_evidence' && nodes.get(relation.target)?.node_type !== 'evidence_source') {
    fail('has_evidence must point to evidence_source: ' + relation.id);
  }
}

if (errors.length) {
  console.error('Knowledge graph validation failed:');
  for (const item of errors) console.error(' - ' + item);
  process.exitCode = 1;
} else {
  const products = [...nodes.values()].filter(node => node.node_type === 'product_observation').length;
  const candidates = [...nodes.values()].filter(node => node.node_type === 'product_candidate').length;
  console.log('Knowledge graph validation passed.');
  console.log('Nodes: ' + nodes.size + ' | Relations: ' + graph.relations.length);
  console.log('Product observations: ' + products + ' | Unverified candidates: ' + candidates);
  console.log('Warnings: ' + warnings.length);
}
