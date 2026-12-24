'use strict';

const baseGraph = require('../../data/knowledge/knowledge-graph-fa.json');
const categoryReference = require('../../data/research/digikala-category-reference-legacy-fa.json');
const naming = require('./category-naming');
const namingStandard = naming.getNamingStandard();

function normalizeFa(value) {
  return naming.normalizeSearchText(value);
}

function buildCategoryGraph() {
  const graph = {
    ...baseGraph,
    graph_version: '2.0.0',
    generated_at: '2026-12-24',
    status: 'category_hierarchy_reference_baseline',
    description: 'درخت دسته‌بندی با ریشه‌های مشاهده‌شده در منوی فعلی دیجی‌کالا و زیرشاخه‌های دانشی/تاریخی که سطح اعتبار هرکدام جداگانه مشخص شده است.',
    source_datasets: [...(baseGraph.source_datasets || []), 'data/research/digikala-category-reference-legacy-fa.json'],
    nodes: [...baseGraph.nodes],
    relations: [...baseGraph.relations],
    category_tree_policy: '۱۸ ریشه از منوی عمومی فعلی دیجی‌کالا مشاهده شده‌اند. زیرشاخه‌های واردشده از مرجع جامعه‌محور قدیمی با وضعیت legacy_reference_unverified مشخص‌اند و تا تأیید زنده، دسته جاری فروشگاه محسوب نمی‌شوند.'
  };

  const nodeById = new Map(graph.nodes.map(node => [node.id, node]));
  const relationParents = new Set(
    graph.relations
      .filter(edge => ['child_of', 'listed_under'].includes(edge.type))
      .map(edge => edge.source + '|' + edge.target)
  );

  const syntheticRoot = {
    id: 'store.root.all',
    node_type: 'store_category',
    axis: 'store_taxonomy',
    label: 'دسته‌بندی‌های دیجی‌کالا',
    description: 'ریشه نمایشی راه‌یاب برای مرور درخت از بالا به پایین؛ این عنوان یک دسته رسمی فروشگاه نیست.',
    aliases: [],
    status: 'synthetic_navigation_root',
    evidence_status: 'synthetic_navigation_root',
    display_order: 0
  };
  graph.nodes.push(syntheticRoot);
  nodeById.set(syntheticRoot.id, syntheticRoot);

  const officialRoots = graph.nodes
    .filter(node => /^store\.root\.\d{2}$/.test(node.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  officialRoots.forEach((node, index) => {
    node.display_order = index + 1;
    const signature = node.id + '|' + syntheticRoot.id;
    if (!relationParents.has(signature)) {
      graph.relations.push({
        id: 'rel.store.root.all.' + String(index + 1).padStart(2, '0'),
        type: 'child_of',
        source: node.id,
        target: syntheticRoot.id,
        confidence: 'high',
        note: 'پیوند ناوبری ریشه‌ای؛ عنوان بالادست صرفاً برای نمایش ساخته شده است.'
      });
      relationParents.add(signature);
    }
  });

  const sourceToGraphId = new Map();
  let importedCount = 0;
  for (const item of categoryReference.categories) {
    const parentId = item.parent_key
      ? sourceToGraphId.get(item.parent_key)
      : item.mapped_root_id;
    if (!parentId || !nodeById.has(parentId)) continue;

    const parent = nodeById.get(parentId);
    let targetId = null;
    if (parentId === item.mapped_root_id && normalizeFa(parent.label) === normalizeFa(item.name)) {
      targetId = parentId;
    } else {
      const match = graph.nodes.find(node =>
        node.node_type === 'store_category' &&
        normalizeFa(node.label) === normalizeFa(item.name) &&
        relationParents.has(node.id + '|' + parentId)
      );
      if (match) targetId = match.id;
    }

    if (!targetId) {
      targetId = 'store.community.' + item.key;
      const node = {
        id: targetId,
        node_type: 'store_category',
        axis: 'store_taxonomy',
        label: item.name,
        description: 'این شاخه از یک مرجع جامعه‌محور تاریخی استخراج شده و با منوی فعلی دیجی‌کالا تطبیق زنده نشده است.',
        aliases: [],
        status: 'legacy_reference_unverified',
        evidence_status: 'legacy_reference_unverified',
        taxonomy_origin: 'community_legacy_snapshot',
        taxonomy_source: 'BaseMax/DigikalaShopCategories',
        source_category_key: item.key,
        source_root_name: item.legacy_root_name,
        source_path: item.source_path,
        mapped_root_id: item.mapped_root_id,
        inherited_from_unlabelled_parent: Boolean(item.inherited_from_unlabelled_parent),
        mapping_note: item.mapping_note || null,
        observed_at: null
      };
      graph.nodes.push(node);
      nodeById.set(targetId, node);
      const signature = targetId + '|' + parentId;
      if (!relationParents.has(signature)) {
        graph.relations.push({
          id: 'rel.' + targetId.replace(/[^a-zA-Z0-9._-]/g, '.'),
          type: 'child_of',
          source: targetId,
          target: parentId,
          confidence: 'unverified',
          note: 'رابطه والد/فرزند از snapshot جامعه‌محور قدیمی؛ نیازمند تأیید با منوی زنده.'
        });
        relationParents.add(signature);
      }
      importedCount++;
    }
    sourceToGraphId.set(item.key, targetId);
  }

  // Keep the source term intact, but expose a single project-wide canonical Persian label.
  for (const node of graph.nodes.filter(item => item.node_type === 'store_category')) {
    const sourceLabel = String(node.source_label || node.label || '');
    const canonical = naming.getCategoryNaming(node.id, sourceLabel, node.aliases || []);
    node.source_label = sourceLabel;
    node.canonical_label = canonical.canonical_label;
    node.label = canonical.canonical_label;
    node.aliases = canonical.aliases;
    node.naming_standard_id = canonical.standard_id;
    node.naming_standard_version = canonical.standard_version;
  }

  // Materialize a consistent clickable breadcrumb for every category node.
  const categoryParents = new Map();
  for (const edge of graph.relations.filter(item => ['child_of', 'listed_under'].includes(item.type))) {
    const child = nodeById.get(edge.source);
    const parent = nodeById.get(edge.target);
    if (!child || !parent || child.node_type !== 'store_category' || parent.node_type !== 'store_category') continue;
    const existing = categoryParents.get(child.id);
    if (!existing || (edge.type === 'child_of' && existing.type !== 'child_of')) {
      categoryParents.set(child.id, { id: parent.id, type: edge.type });
    }
  }

  for (const node of graph.nodes.filter(item => item.node_type === 'store_category')) {
    const reversedPath = [];
    const visited = new Set([node.id]);
    let cursor = node;
    while (cursor && cursor.id !== syntheticRoot.id) {
      reversedPath.push(cursor);
      const parentInfo = categoryParents.get(cursor.id);
      if (!parentInfo || visited.has(parentInfo.id)) break;
      visited.add(parentInfo.id);
      cursor = nodeById.get(parentInfo.id);
    }
    const path = reversedPath.reverse();
    node.category_path = path.map(item => ({
      id: item.id,
      label: item.label,
      source_label: item.source_label || null
    }));
    node.category_path_label = node.category_path.map(item => item.label).join(' › ');
    node.category_level = path.length;
    const levels = namingStandard.core_model.hierarchy_levels || [];
    const level = levels.find(item => item.level === node.category_level) || levels[levels.length - 1];
    node.category_level_code = level ? level.code : 'detail';
    node.category_level_label = level ? level.label : 'زیرگونه';
  }

  graph.naming_standard = {
    id: namingStandard.standard_id,
    version: namingStandard.version,
    status: namingStandard.status,
    title: namingStandard.title
  };

  graph.category_tree_counts = {
    official_root_categories: officialRoots.length,
    source_reference_categories: categoryReference.categories.length,
    imported_legacy_nodes: importedCount
  };
  return graph;
}

const graph = buildCategoryGraph();
const nodeById = new Map(graph.nodes.map(node => [node.id, node]));
const relationByNode = new Map();

for (const relation of graph.relations) {
  for (const nodeId of [relation.source, relation.target]) {
    if (!relationByNode.has(nodeId)) relationByNode.set(nodeId, []);
    relationByNode.get(nodeId).push(relation);
  }
}

function getGraph() {
  return graph;
}

function getSummary() {
  const nodeTypes = {};
  const axes = {};
  const relationTypes = {};
  for (const node of graph.nodes) {
    nodeTypes[node.node_type] = (nodeTypes[node.node_type] || 0) + 1;
    axes[node.axis] = (axes[node.axis] || 0) + 1;
  }
  for (const relation of graph.relations) {
    relationTypes[relation.type] = (relationTypes[relation.type] || 0) + 1;
  }

  return {
    graph_id: graph.graph_id,
    graph_version: graph.graph_version,
    schema_version: graph.schema_version,
    status: graph.status,
    generated_at: graph.generated_at,
    counts: {
      nodes: graph.nodes.length,
      relations: graph.relations.length,
      products: graph.nodes.filter(node => node.node_type === 'product_observation').length,
      product_candidates: graph.nodes.filter(node => node.node_type === 'product_candidate').length,
      unresolved_concepts: graph.nodes.filter(node => node.node_type === 'concept' && node.status === 'needs_store_evidence').length,
      topics: graph.nodes.filter(node => node.node_type === 'topic').length,
      categories: graph.nodes.filter(node => node.node_type === 'store_category' && node.id !== 'store.root.all').length,
      official_root_categories: graph.category_tree_counts.official_root_categories,
      source_reference_categories: graph.category_tree_counts.source_reference_categories,
      imported_legacy_nodes: graph.category_tree_counts.imported_legacy_nodes,
      categories_with_standard_names: graph.nodes.filter(node => node.node_type === 'store_category' && node.naming_standard_version === namingStandard.version).length
    },
    naming_standard: graph.naming_standard,
    node_types: nodeTypes,
    axes,
    relation_types: relationTypes,
    availability_policy: graph.availability_policy,
    category_tree_policy: graph.category_tree_policy
  };
}

function productSummary(node) {
  return {
    node_id: node.id,
    node_type: node.node_type,
    title: node.label,
    product_id: node.product_id || null,
    candidate_product_id: node.candidate_product_id || null,
    identity_status: node.identity_status,
    evidence_status: node.evidence_status,
    availability_status: node.availability_status,
    digikala_url: node.digikala_url || null,
  };
}

function collectRelatedProducts(node) {
  if (node.node_type === 'product_observation' || node.node_type === 'product_candidate') return [node];

  const productIds = new Set();
  for (const relation of relationByNode.get(node.id) || []) {
    const sourceNode = nodeById.get(relation.source);
    const targetNode = nodeById.get(relation.target);
    if (sourceNode && ['product_observation', 'product_candidate'].includes(sourceNode.node_type)) productIds.add(sourceNode.id);
    if (targetNode && ['product_observation', 'product_candidate'].includes(targetNode.node_type)) productIds.add(targetNode.id);
  }
  return [...productIds].map(id => nodeById.get(id)).filter(Boolean);
}

function collectPaths(node) {
  const output = [];
  for (const relation of relationByNode.get(node.id) || []) {
    const otherId = relation.source === node.id ? relation.target : relation.source;
    const other = nodeById.get(otherId);
    if (!other || ['evidence_source', 'product_observation', 'product_candidate'].includes(other.node_type)) continue;
    output.push({
      relation: relation.type,
      node_id: other.id,
      node_type: other.node_type,
      axis: other.axis,
      label: other.label,
      confidence: relation.confidence || null,
    });
  }
  return output;
}

function searchKnowledge(query, options = {}) {
  const normalizedQuery = normalizeFa(query);
  if (!normalizedQuery) {
    return { query: String(query || ''), total: 0, results: [], error: 'عبارت جست‌وجو خالی است.' };
  }

  const allowedAxes = new Set(graph.axes.map(axis => axis.id));
  const axis = options.axis && allowedAxes.has(options.axis) ? options.axis : null;
  const limit = Math.max(1, Math.min(Number(options.limit) || 20, 50));
  const searchableTypes = new Set([
    'topic', 'concept', 'system', 'application', 'technical_feature',
    'store_category', 'product_observation', 'product_candidate'
  ]);

  const matches = [];
  for (const node of graph.nodes) {
    if (!searchableTypes.has(node.node_type)) continue;
    if (axis && node.axis !== axis) continue;

    const label = normalizeFa(node.canonical_label || node.label);
    const sourceLabel = normalizeFa(node.source_label || '');
    const aliases = Array.isArray(node.aliases) ? node.aliases.map(normalizeFa) : [];
    const categoryPath = normalizeFa(node.category_path_label || '');
    const description = normalizeFa(node.description || '');
    const idText = normalizeFa(node.id);
    let score = 0;
    let matchedBy = '';

    if (label === normalizedQuery) {
      score = 100; matchedBy = 'label_exact';
    } else if (sourceLabel && sourceLabel === normalizedQuery) {
      score = 97; matchedBy = 'source_label_exact';
    } else if (aliases.includes(normalizedQuery)) {
      score = 95; matchedBy = 'alias_exact';
    } else if (label.includes(normalizedQuery)) {
      score = 80; matchedBy = 'label_contains';
    } else if (aliases.some(alias => alias.includes(normalizedQuery))) {
      score = 75; matchedBy = 'alias_contains';
    } else if (categoryPath.includes(normalizedQuery)) {
      score = 65; matchedBy = 'category_path';
    } else if (description.includes(normalizedQuery) || idText.includes(normalizedQuery)) {
      score = 45; matchedBy = 'description_or_id';
    }

    if (!score) continue;
    matches.push({
      node_id: node.id,
      node_type: node.node_type,
      axis: node.axis,
      label: node.label,
      description: node.description || null,
      aliases: node.aliases || [],
      source_label: node.source_label || null,
      canonical_label: node.canonical_label || node.label,
      category_path: node.category_path || [],
      category_path_label: node.category_path_label || null,
      category_level: node.category_level || null,
      category_level_label: node.category_level_label || null,
      status: node.status || node.evidence_status || null,
      score,
      matched_by: matchedBy,
      paths: collectPaths(node),
      related_products: collectRelatedProducts(node).slice(0, 12).map(productSummary),
    });
  }

  const typePriority = {
    topic: -1,
    concept: 0,
    system: 1,
    application: 2,
    technical_feature: 3,
    store_category: 4,
    product_observation: 5,
    product_candidate: 6,
  };
  matches.sort((a, b) =>
    b.score - a.score ||
    (typePriority[a.node_type] ?? 99) - (typePriority[b.node_type] ?? 99) ||
    a.label.localeCompare(b.label, 'fa')
  );
  return {
    query: String(query),
    normalized_query: normalizedQuery,
    axis: axis || null,
    graph_version: graph.graph_version,
    total: matches.length,
    results: matches.slice(0, limit),
  };
}

function getNamingStandard() {
  return namingStandard;
}

module.exports = { getGraph, getSummary, searchKnowledge, normalizeFa, getNamingStandard };
