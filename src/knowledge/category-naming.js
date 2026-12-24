'use strict';

const standard = require('../../data/taxonomy/persian-category-naming-v1.json');

const rootNames = new Map((standard.root_labels || []).map(item => [item.node_id, item]));
const preferredPhrases = [...(standard.preferred_phrases || [])]
  .sort((a, b) => Math.max(...b.variants.map(value => value.length)) - Math.max(...a.variants.map(value => value.length)));

function normalizePersianLetters(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\u064b-\u065f\u0670]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0));
}

function normalizeSearchText(value) {
  return normalizePersianLetters(value)
    .toLowerCase()
    .replace(/[\u200b-\u200d]/g, ' ')
    .replace(/[\u200c]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyPreferredPhrases(value) {
  let output = value;
  for (const phrase of preferredPhrases) {
    for (const variant of [...phrase.variants].sort((a, b) => b.length - a.length)) {
      const parts = normalizePersianLetters(variant).trim().split(/\s+/).map(escapeRegExp);
      const body = parts.join('[\\s\\u200c]+');
      const pattern = new RegExp('(^|[\\s،,؛:()\\-/])(' + body + ')(?=$|[\\s،,؛:()\\-/])', 'gu');
      output = output.replace(pattern, (_, prefix) => prefix + phrase.canonical);
    }
  }
  return output;
}

function normalizeDisplayLabel(value) {
  let output = normalizePersianLetters(value)
    .replace(/[ \t\r\n]+/g, ' ')
    .replace(/\s+([،؛,:!?؟])/g, '$1')
    .replace(/([،؛,:])(?=\S)/g, '$1 ')
    .trim();
  output = applyPreferredPhrases(output);
  return output.replace(/\s+/g, ' ').trim();
}

function canonicalCategoryLabel(sourceLabel, nodeId = null) {
  const preferred = nodeId ? rootNames.get(nodeId) : null;
  if (preferred) return preferred.canonical_label;
  return normalizeDisplayLabel(sourceLabel);
}

function getCategoryNaming(nodeId, sourceLabel, existingAliases = []) {
  const original = String(sourceLabel || '').trim();
  const canonical = canonicalCategoryLabel(original, nodeId);
  const preferred = nodeId ? rootNames.get(nodeId) : null;
  const aliases = [...(Array.isArray(existingAliases) ? existingAliases : [])];
  if (original && normalizeSearchText(original) !== normalizeSearchText(canonical)) aliases.push(original);
  if (preferred) aliases.push(...preferred.aliases);
  return {
    source_label: original,
    canonical_label: canonical,
    aliases: [...new Set(
      aliases.map(value => String(value || '').trim()).filter(Boolean)
        .filter(value => normalizeSearchText(value) !== normalizeSearchText(canonical))
    )],
    standard_id: standard.standard_id,
    standard_version: standard.version
  };
}

function getNamingStandard() {
  return standard;
}

module.exports = {
  normalizePersianLetters,
  normalizeSearchText,
  normalizeDisplayLabel,
  canonicalCategoryLabel,
  getCategoryNaming,
  getNamingStandard
};
