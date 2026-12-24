'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'public', 'knowledge-explorer.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public', 'knowledge-explorer.css'), 'utf8');
const typography = fs.readFileSync(path.join(root, 'public', 'typography.css'), 'utf8');
const { getGraph } = require('../src/knowledge/knowledge-service');
const graph = getGraph();

test('homepage opens with live search and a graphical topic explorer', () => {
  const liveSearchIndex = html.indexOf('<section class="hero">');
  const explorerIndex = html.indexOf('id="knowledgeExplorer"');
  assert.ok(liveSearchIndex >= 0, 'live search section is missing');
  assert.ok(explorerIndex > liveSearchIndex, 'topic explorer follows the general search entry');
  assert.doesNotMatch(html, /id="discovery"|function renderDiscovery\(/);
  assert.doesNotMatch(html, /id="kgAxes"/, 'flat axis selector must stay removed');
  assert.match(html, /id="kgGraphViewport"/);
  assert.match(html, /id="kgGraph"/);
  assert.match(html, /id="kgShowAllRoots"/);
  assert.match(html, /href="\/knowledge-explorer\.css"/);
  assert.match(html, /src="\/knowledge-explorer\.js"/);
});

test('graph explorer loads the versioned knowledge graph and semantic search', () => {
  assert.match(js, /fetch\(['"]\/api\/knowledge\/graph['"]/);
  assert.match(js, /fetch\(['"]\/api\/knowledge\/search\?/);
  assert.match(js, /graph\.relations/);
  assert.match(js, /node\.node_type === 'topic'/);
  assert.match(js, /topic_contains/);
});

test('the main navigator is rooted in Digikala store categories, not editorial topics', () => {
  assert.match(html, /درخت دسته‌بندی دیجی‌کالا؛ از بالا به پایین/);
  assert.match(html, /دسته‌های سطح اول دیجی‌کالا/);
  assert.match(html, /درخت عمودی دسته‌بندی‌های دیجی‌کالا/);
  const root = graph.nodes.find(node => node.id === 'store.root.all');
  assert.ok(root);
  const top = graph.relations.filter(edge => edge.type === 'child_of' && edge.target === root.id);
  assert.equal(top.length, 18);
});

test('automotive and motorcycle categories are branches of the observed vehicle root', () => {
  const vehicleRoot = graph.nodes.find(node => node.id === 'store.root.09');
  assert.ok(vehicleRoot);
  const motorcycle = graph.nodes.find(node =>
    node.axis === 'store_taxonomy' && node.source_label === 'موتور سیکلت' &&
    node.taxonomy_origin === 'community_legacy_snapshot'
  );
  assert.ok(motorcycle);
  assert.ok(graph.relations.some(edge =>
    edge.type === 'child_of' && edge.source === motorcycle.id && edge.target === vehicleRoot.id
  ));
});

test('historical community categories are explicitly marked and documented as unverified', () => {
  assert.match(html, /مرجع تاریخی؛ تأیید جاری نشده/);
  assert.match(html, /GPL-3\.0/);
  const legacy = graph.nodes.find(node => node.taxonomy_origin === 'community_legacy_snapshot');
  assert.ok(legacy);
  assert.equal(legacy.evidence_status, 'legacy_reference_unverified');
});

test('category naming standard and breadcrumb teach the same path structure across the interface', () => {
  assert.match(html, /استاندارد فارسی راه‌یاب نسخه ۰٫۱/);
  assert.match(js, /hit\.category_path_label/);
  assert.match(js, /kg-breadcrumb-trail/);
  assert.match(js, /مسیر دسته‌بندی/);
  assert.match(js, /node\.source_label/);
  assert.match(css, /\.kg-category-breadcrumb/);
  const motorcycle = graph.nodes.find(node =>
    node.node_type === 'store_category' && node.source_label === 'موتور سیکلت'
  );
  assert.ok(motorcycle);
  assert.ok(motorcycle.category_path_label);
  assert.match(motorcycle.category_path_label, /خودرو و موتورسیکلت/);
});

test('the explorer retains semantic concept traversal alongside the category tree', () => {
  for (const axis of ['nature', 'system', 'application', 'technical_feature', 'store_taxonomy']) {
    assert.ok(js.includes("node.axis === '" + axis + "'"), 'missing traversal for axis: ' + axis);
  }
  assert.match(js, /function relationChildren\(node\)/);
  assert.match(js, /function rootNodes\(\)/);
  assert.match(js, /function focusNode\(node\)/);
});

test('top-down category tree supports expansion, focus, pan and zoom', () => {
  assert.match(js, /kg-svg-link/);
  assert.match(js, /kg-svg-node/);
  assert.match(js, /expanded\.has/);
  assert.match(js, /function zoomBy/);
  assert.match(js, /verticalGap = 196/);
  assert.match(js, /const startY = entry.y \+ layout.nodeHeight/);
  assert.match(js, /const endY = child.y/);
  assert.match(js, /pointerdown/);
  assert.match(js, /scrollLeft/);
  assert.match(html, /id="kgZoomIn"/);
  assert.match(html, /id="kgZoomOut"/);
  assert.match(html, /id="kgFocusButton"/);
  assert.match(css, /kg-svg-link/);
  assert.match(css, /@keyframes kgFlow/);
});


test('the entire site uses a consistent, readable Persian typography system', () => {
  assert.match(html, /fonts\\.googleapis|cdn\\.jsdelivr\\.net\\/gh\\/rastikerdar\\/vazirmatn@v33\\.003\\/Vazirmatn-Variable-font-face\\.css/);
  assert.match(html, /href="\\/typography\\.css"/);
  assert.match(typography, /--rahayab-font:"Vazirmatn"/);
  assert.match(typography, /body\\{[^}]*font-size:15px/);
  assert.match(typography, /font-weight:var\\(--rahayab-weight-regular\\)/);
  assert.match(typography, /font-size:14px;font-weight:700/);
  assert.match(typography, /font-size:13px;font-weight:500/);
  assert.match(typography, /@media\\(max-width:600px\\)/);
  assert.match(typography, /\\.producttitle\\{font-size:14px/);
  assert.match(typography, /\\.kg-inspector p\\{font-size:14px/);
});

test('homepage does not launch a motor search automatically', () => {
  assert.doesNotMatch(html, /id="query"[^>]*value="موتور"/);
  assert.doesNotMatch(html, /search\(\);\s*<\/script>/);
  assert.match(html, /data-query="فناوری"/);
  assert.match(html, /data-query="خانه"/);
  assert.match(html, /data-query="کشاورزی"/);
});

test('product evidence is not presented as confirmed stock or price', () => {
  assert.match(js, /موجودی: بررسی‌نشده/);
  assert.match(js, /قیمت: مشاهده نشده/);
  assert.match(js, /فروشنده: مشاهده نشده/);
  const candidate = graph.nodes.find(node => node.node_type === 'product_candidate');
  assert.ok(candidate, 'candidate record must remain represented separately');
  assert.equal(candidate.availability_status, 'unknown');
  assert.equal(candidate.digikala_url, null);
});

test('live product search remains available independently of topic navigation', () => {
  assert.match(html, /id="query"/);
  assert.match(html, /id="searchBtn"/);
  assert.match(html, /function search\(categoryId=null/);
  assert.match(js, /rahayabLiveSearch|searchBtn/);
});

test('explorer layout remains responsive and pannable', () => {
  assert.match(css, /@media\(max-width:900px\)/);
  assert.match(css, /@media\(max-width:600px\)/);
  assert.match(css, /overflow:auto/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(js, /pointermove/);
});

test('graph inspector loads product photos through the local image proxy', () => {
  assert.match(html, /id="kgImageGallery"/);
  assert.match(js, /async function loadPhotoGallery/);
  assert.match(js, /fetch\('\/api\/search\?/);
  assert.match(js, /isTrustedProductImage/);
  assert.match(js, /imageProxyUrl\(product\.image\)/);
  assert.match(js, /imageByNodeId/);
  assert.match(css, /\.kg-gallery-grid/);
  assert.match(css, /\.kg-photo-frame/);
});

test('graph nodes and Persian labels use the corrected spacious card layout', () => {
  assert.match(js, /const nodeWidth = 320/);
  assert.match(js, /const nodeHeight = 150/);
  assert.match(js, /class: 'kg-node-image'/);
  assert.match(css, /#kgGraph \.kg-svg-label\{[^}]*font-size:15px/);
  assert.match(css, /\.kg-inspector h3\{[^}]*font-size:17px/);
  assert.match(css, /@media\(max-width:600px\)/);
});

test('long Persian and Latin names are wrapped within graph nodes and cards', () => {
  assert.match(js, /function wrapLabel\(label, maxChars = 21, maxLines = 3\)/);
  assert.match(js, /const labelStartY/);
  assert.match(js, /nodeHeight = 150/);
  assert.match(css, /overflow-wrap:anywhere/);
  assert.match(css, /\.kg-inspector-link span,.kg-inspector-link small/);
  assert.match(html, /\.producttitle,.meta,.tag/);
});


test('Persian graph labels are right-aligned inside each card and never positioned outside the box', () => {
  assert.equal((js.match(/'text-anchor': 'start'/g) || []).length, 2);
  assert.match(js, /direction: 'rtl'/);
  assert.match(js, /wrapLabel\(subText, 28, 2\)/);
  assert.match(js, /x: layout\.nodeWidth - 24/);
  assert.match(js, /x: layout\.nodeWidth - 16/);
  assert.match(css, /unicode-bidi:plaintext/);
  assert.match(css, /#kgGraph \.kg-svg-label\{[^}]*font-size:15px/);
  assert.match(css, /#kgGraph \.kg-svg-subtitle\{[^}]*font-size:11\.5px/);
});

test('only approved Affilio media and product-specific links can be used for commission tracking', () => {
  assert.match(html, /fetch\('\/api\/affiliate\/config'/);
  assert.match(html, /function affiliateLinkFor\(productId, directUrl\)/);
  assert.match(html, /const match = destination\.match/);
  assert.match(html, /affiliateConfig\.tracking_enabled/);
  assert.match(html, /sponsored nofollow noopener noreferrer/);
  assert.match(html, /خرید از دیجی‌کالا/);
  assert.match(html, /پورسانتی برای راه‌یاب رهگیری نمی‌شود/);
  assert.match(html, /این سه جست‌وجوی بیرونی لینک افیلیت نیستند/);
  assert.match(html, /destination\.match/);
  assert.match(js, /rahayabAffiliateLinkFor/);
});

test('Digikala-inspired visual palette does not claim official ownership', () => {
  assert.match(html, /--green:#ef394e/);
  assert.match(html, /رسانه مستقل راهنمای خرید/);
  assert.match(html, /راه‌یاب کالا یک رسانه مستقل است/);
  assert.match(css, /\.kg-svg-node\.topic \.kg-svg-card/);
});

test('photo gallery does not imply verified price or availability', () => {
  assert.match(js, /تطبیق قطعی با رکورد انتخاب‌شده نیست/);
  assert.match(js, /قیمت، فروشنده و موجودی نیز تأیید نشده‌اند/);
  assert.match(js, /موجودی: بررسی‌نشده/);
  assert.match(js, /قیمت: مشاهده نشده/);
});
