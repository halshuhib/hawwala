import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function loadBrowserModules() {
  const ctx = vm.createContext({
    console,
    Math,
    Date,
    Set,
    Map,
    RegExp,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    Promise,
    Uint8Array,
    Uint8ClampedArray,
    ArrayBuffer,
    DataView,
    parseInt,
    parseFloat,
    isNaN,
    isFinite
  });
  for (const rel of ['js/utils.js', 'js/pdf-core.js', 'js/pdf-excel.js', 'js/pdf-word.js']) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return ctx;
}

const M = loadBrowserModules();

test('xlFixArabic preserves digit 5, standalone English letters, and valid Arabic words', () => {
  assert.equal(M.xlFixArabic('البند 5 فئة A أو B'), 'البند 5 فئة A أو B');
  assert.equal(M.xlFixArabic('المرحلة الثالثة من المشروع'), 'المرحلة الثالثة من المشروع');
  assert.equal(M.xlFixArabic('استخدام PDF و Word رقم 5'), 'استخدام PDF و Word رقم 5');
});

test('xlFixArabic fixes reversed Lam-Alef artifacts and strips BiDi junk / kashida', () => {
  assert.equal(M.xlFixArabic('األنظمة واإلدارة واآلليات'), 'الأنظمة والإدارة والآليات');
  assert.equal(M.xlFixArabic('مالحظات ومشكالت المعامالت'), 'ملاحظات ومشكلات المعاملات');
  assert.equal(M.xlFixArabic('الـتـقـريـر\u200F\u202A\u202C'), 'التقرير');
  assert.equal(M.xlFixArabic('\uF076 ملاحظة مهمة'), '❖ ملاحظة مهمة');
});

test('xlFixArabic detects and reverses visual-order Arabic while keeping LTR tokens', () => {
  assert.equal(M.xlFixArabic('2026 ةيبرعلا ةغللا'), 'اللغة العربية 2026');
  assert.equal(M.xlFixArabic('2026/12/20 PDF ةيبرعلا ةغللا'), 'اللغة العربية PDF 2026/12/20');
  // Presentation Forms in visual LTR order: (final alif) (initial b) (medial h) (isolated r) (initial m)
  const pfVisual = '\uFE8E\uFE92\uFEA4\uFEAE\uFEE3';
  assert.equal(M.xlFixArabic(pfVisual), 'مرحبا');
  // Visual-order Lam-Alef ligature stays in logical order after NFKC: (isolated lam-alef) (initial m) -> ملا? No: (final lam-alef) (isolated r) (initial m) = م + ر + لا
  assert.equal(M.xlFixArabic('\uFEFC\uFEAE\uFEE3'), 'مرلا');
});

test('xlJoinLine attaches separate diacritic items cleanly and preserves word spaces', () => {
  const items = [
    { s: 'م', x: 200, w: 10, h: 12 },
    { s: '\u064F', x: 203, w: 0, h: 12 },
    { s: 'ح', x: 190, w: 10, h: 12 },
    { s: '\u064E', x: 192, w: 0, h: 12 },
    { s: 'مد', x: 170, w: 18, h: 12 }
  ];
  assert.equal(M.xlJoinLine(items), 'مُحَمد');
  const words = [
    { s: 'تقرير', x: 200, w: 30, h: 12 },
    { s: 'العمل', x: 164, w: 30, h: 12 }
  ];
  assert.equal(M.xlJoinLine(words), 'تقرير العمل');
});

test('xlJoinLine handles mixed Arabic + LTR dates/words and diacritics properly', () => {
  // Visual RTL line: "تقرير" (right) "2026/12/20" (left, split into 3 tokens)
  const line = [
    { s: 'تقرير', x: 400, w: 40, h: 12 },
    { s: '2026', x: 300, w: 30, h: 12 },
    { s: '/', x: 332, w: 6, h: 12 },
    { s: '12', x: 340, w: 15, h: 12 },
    { s: '/', x: 356, w: 6, h: 12 },
    { s: '20', x: 363, w: 15, h: 12 }
  ];
  assert.equal(M.xlJoinLine(line), 'تقرير 2026/12/20');

  // Character-by-character Arabic word
  const chars = [
    { s: 'م', x: 200, w: 8, h: 12 },
    { s: 'ح', x: 190, w: 8, h: 12 },
    { s: 'م', x: 180, w: 8, h: 12 },
    { s: 'د', x: 170, w: 8, h: 12 }
  ];
  assert.equal(M.xlJoinLine(chars), 'محمد');
});

test('_opColorToHex handles byte RGB (including 1), fractional RGB, hex, gray, and CMYK', () => {
  assert.equal(M._opColorToHex('setFillRGBColor', ['#1a2b3c']), '1A2B3C');
  assert.equal(M._opColorToHex('setFillRGBColor', [1, 0, 0]), '010000');
  assert.equal(M._opColorToHex('setFillRGBColor', [229, 50, 45]), 'E5322D');
  assert.equal(M._opColorToHex('setFillRGBColor', [0.5, 0, 0.5]), '800080');
  assert.equal(M._opColorToHex('setFillGray', [0]), '000000');
  assert.equal(M._opColorToHex('setFillGray', [1]), 'FFFFFF');
  assert.equal(M._opColorToHex('setFillCMYKColor', [0, 1, 1, 0]), 'FF0000');
});

test('assessPageQuality detects ok, scanned, and garbled pages', () => {
  assert.equal(M.assessPageQuality({
    width: 600, height: 800,
    items: [{ s: 'مرحبا بكم في هذا التقرير الرسمي لعام 2026' }],
    images: []
  }).status, 'ok');

  assert.equal(M.assessPageQuality({
    width: 600, height: 800,
    items: [],
    images: [{ x: 0, y: 0, w: 580, h: 780 }]
  }).status, 'scanned');

  assert.equal(M.assessPageQuality({
    width: 600, height: 800,
    items: [{ s: '\uFFFD\uFFFD\uFFFD\uE123\uE124 نص معطوب \uFFFD\uFFFD' }],
    images: []
  }).status, 'garbled');
});

test('buildDocxFiles keeps two separate tables, real border colors, images, and per-page sectPr', () => {
  const mkTable = (yTop, color) => ({
    segs: [
      // horizontal
      { x1: 50, y1: yTop, x2: 500, y2: yTop, color, lw: 1 },
      { x1: 50, y1: yTop - 30, x2: 500, y2: yTop - 30, color, lw: 1 },
      { x1: 50, y1: yTop - 60, x2: 500, y2: yTop - 60, color, lw: 1 },
      // vertical
      { x1: 50, y1: yTop, x2: 50, y2: yTop - 60, color, lw: 1 },
      { x1: 275, y1: yTop, x2: 275, y2: yTop - 60, color, lw: 1 },
      { x1: 500, y1: yTop, x2: 500, y2: yTop - 60, color, lw: 1 }
    ],
    items: [
      { s: 'الاسم', x: 380, y: yTop - 18, w: 30, h: 11, bold: true },
      { s: 'القيمة', x: 140, y: yTop - 18, w: 30, h: 11, bold: true },
      { s: 'أحمد', x: 380, y: yTop - 48, w: 30, h: 11 },
      { s: '500', x: 140, y: yTop - 48, w: 24, h: 11 }
    ]
  });

  const t1 = mkTable(700, 'C81E1E');
  const t2 = mkTable(500, '0F766E');
  const pages = [
    {
      width: 595,
      height: 842,
      segs: [...t1.segs, ...t2.segs],
      rects: [],
      items: [
        { s: 'تقرير المبيعات', x: 240, y: 780, w: 120, h: 18, bold: true, color: 'C81E1E' },
        ...t1.items,
        ...t2.items
      ],
      embeddedImages: [
        { x: 480, y: 770, w: 60, h: 40, ext: 'png', bytes: new Uint8Array([137, 80, 78, 71]) }
      ],
      quality: { status: 'ok' }
    },
    {
      width: 842,
      height: 595,
      segs: [],
      rects: [],
      items: [{ s: 'صفحة أفقية', x: 360, y: 300, w: 100, h: 14 }],
      embeddedImages: [],
      quality: { status: 'ok' }
    }
  ];

  const { files, stats } = M.buildDocxFiles(pages);
  assert.equal(stats.tables, 2);
  assert.equal(stats.images, 1);

  const docXml = files['word/document.xml'];
  assert.equal((docXml.match(/<w:tbl>/g) || []).length, 2);
  assert.ok(docXml.includes('C81E1E'), 'first table border color preserved');
  assert.ok(docXml.includes('0F766E'), 'second table border color preserved');
  assert.ok(!docXml.includes('8EA9DB'), 'no hardcoded blue border fallback used');
  assert.ok(docXml.includes('<w:bidi/>') && docXml.includes('<w:bidiVisual/>') && docXml.includes('<w:rtl/>'));
  assert.ok(docXml.includes('w:orient="landscape"'), 'per-page landscape section preserved');
  assert.ok(docXml.includes('r:embed="rIdImg1"'), 'image reference included in document.xml');
  assert.ok(files['word/media/img1.png'] instanceof Uint8Array, 'image binary stored');
  assert.ok(files['[Content_Types].xml'].includes('Extension="png"'));
  assert.ok(files['word/_rels/document.xml.rels'].includes('media/img1.png'));
  assert.ok(files['word/settings.xml'].includes('ar-SA'));
  assert.ok(files['word/fontTable.xml'].includes('Cairo'));
});

test('buildXlsxFiles emits RTL workbook with safe XML escaping and numeric values', () => {
  const files = M.buildXlsxFiles([{
    name: 'تقرير <A&B>',
    colWidths: [18, 12],
    rows: [
      { height: 22, cells: [{ v: 'البند', bold: true, fill: '1E293B', color: 'FFFFFF', align: 'center' }, { v: 'المبلغ', bold: true, fill: '1E293B', color: 'FFFFFF', align: 'center' }] },
      { height: 20, cells: [{ v: 'مبيعات 5 & "A"', align: 'right' }, { v: 1250.5, align: 'center' }] }
    ]
  }]);
  assert.ok(files['xl/worksheets/sheet1.xml'].includes('rightToLeft="1"'));
  assert.ok(files['xl/worksheets/sheet1.xml'].includes('<v>1250.5</v>'));
  assert.ok(files['xl/worksheets/sheet1.xml'].includes('مبيعات 5 &amp; &quot;A&quot;'));
  assert.ok(files['xl/workbook.xml'].includes('تقرير &lt;A&amp;B&gt;'));
});

test('parsePageRanges validates input, supports Arabic digits and reversed ranges', () => {
  assert.deepEqual([...M.parsePageRanges('1-3, 5', 6).indices], [0, 1, 2, 4]);
  assert.deepEqual([...M.parsePageRanges('١-٢، ٤', 5).indices], [0, 1, 3]);
  assert.deepEqual([...M.parsePageRanges('4-2', 5).indices], [3, 2, 1]);
  assert.ok(M.parsePageRanges('abc', 5).error);
  assert.ok(M.parsePageRanges('9-12', 5).error);
  assert.deepEqual([...M.parsePageRanges('', 3).indices], [0, 1, 2]);
});

test('validateSaudiIban checks format and mod-97 checksum', () => {
  assert.equal(M.validateSaudiIban('').valid, true);
  assert.equal(M.validateSaudiIban('SA03 8000 0000 6080 1016 7519').valid, true);
  assert.equal(M.validateSaudiIban('SA03 8000 0000 6080 1016 7518').valid, false);
  assert.equal(M.validateSaudiIban('AE0380000000608010167519').valid, false);
});

test('xmlDecode and esc handle entities and XSS payloads safely', () => {
  assert.equal(M.xmlDecode('A &amp; B &lt;3&gt; &#65; &#x42; &quot;ok&quot; &apos;!&apos;'), 'A & B <3> A B "ok" \'!\'');
  assert.equal(M.esc('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
});

test('buildDocxFiles detects vertical merges (vMerge) when interior horizontal line is missing', () => {
  const pages = [{
    width: 595,
    height: 842,
    segs: [
      { x1: 100, y1: 700, x2: 500, y2: 700, color: '334155', lw: 1 },
      { x1: 100, y1: 670, x2: 300, y2: 670, color: '334155', lw: 1 }, // missing divider on right column [300..500]
      { x1: 100, y1: 640, x2: 500, y2: 640, color: '334155', lw: 1 },
      { x1: 100, y1: 700, x2: 100, y2: 640, color: '334155', lw: 1 },
      { x1: 300, y1: 700, x2: 300, y2: 640, color: '334155', lw: 1 },
      { x1: 500, y1: 700, x2: 500, y2: 640, color: '334155', lw: 1 }
    ],
    rects: [],
    items: [
      { s: 'المجموعة', x: 380, y: 682, w: 45, h: 11, bold: true },
      { s: 'بند 1', x: 180, y: 682, w: 30, h: 11 },
      { s: 'بند 2', x: 180, y: 652, w: 30, h: 11 }
    ],
    embeddedImages: [],
    quality: { status: 'ok' }
  }];
  const { files } = M.buildDocxFiles(pages);
  const xml = files['word/document.xml'];
  assert.ok(xml.includes('<w:vMerge w:val="restart"/>'), 'restart tag emitted');
  assert.ok(xml.includes('<w:vMerge/>'), 'continue tag emitted');
});

test('xlFixArabic fixes لألنظمة and لإلدارة without corrupting unrelated words like لألم', () => {
  assert.equal(M.xlFixArabic('الاستخدام الصحيح لألنظمة'), 'الاستخدام الصحيح للأنظمة');
  assert.equal(M.xlFixArabic('الرفع لإلدارة العامة'), 'الرفع للإدارة العامة');
  assert.equal(M.xlFixArabic('علاج لألم الظهر'), 'علاج لألم الظهر');
});

test('isGarbledArabicLine & assessPageQuality separate clean top from broken bottom section', () => {
  const cleanTop = [
    '- الإشراف على نظام الشؤون الإدارية والمالية "موارد" ونظام الرسائل النصية',
    'ومعالجة الملاحظات وتطويرهما.',
    '- اختبار الأنظمة قبل إطلاقها وبعد تحديثها للتحقق من جاهزيتها للعمل',
    '- دعم المستخدمين وتوجيههم للاستخدام الصحيح للأنظمة، والرد على الاستفسارات',
    '- التدريب على استخدام الأنظمة كنظام "موارد" و"تسهيل" و"الرسائل النصية"'
  ];
  for (const line of cleanTop) {
    assert.equal(M.isGarbledArabicLine(line), false, 'must NOT flag clean Arabic: ' + line);
  }

  const brokenBottom = [
    'هلل لللك ملللكت أسلتتم فلل جلللك لعملا أة سللت نجللل أل مللر أة ع تمللل ممللر كللة لتل',
    'لامرعمل رحنا عنس ة تيكامل ترسفتسلا لقر تةقرعجتم ترص مكختسملل طسيم م كختس لكأ',
    'للفتنة ام كلل ة تكللتل للم تللصتختة ا لية تأ للف مكختللليملا للصت لة كلل فل للم بلأ م كختل',
    'حجقك الستخك م م أة مت.',
    'مؤتمتلل بولك كرملا للمللة طن ة لمق ملل برلمنطقلا ل ملل لطلل تتللي التجل'
  ];
  for (const line of brokenBottom) {
    assert.equal(M.isGarbledArabicLine(line), true, 'MUST flag garbled Arabic: ' + line);
  }

  // محاكاة صفحة خطاب حقيقية: الجزء العلوي خط سليم (F1)، الجزء السفلي خط معطوب (F2)
  const items = [
    ...cleanTop.map((s, i) => ({ s, x: 60, y: 760 - i * 24, w: 480, h: 14, fontKey: 'F1' })),
    ...brokenBottom.map((s, i) => ({ s, x: 60, y: 500 - i * 22, w: 480, h: 13, fontKey: 'F2' })),
    { s: 'ذكتهر.', x: 460, y: 390, w: 50, h: 13, fontKey: 'F2' } // سطر قصير بنفس الخط المعطوب
  ];
  const page = { width: 595, height: 842, items, segs: [], rects: [], images: [] };
  page.quality = M.assessPageQuality(page);
  assert.equal(page.quality.status, 'partial-garbled');
  assert.ok(page.quality.brokenFonts.includes('F2'), 'F2 detected as broken');
  assert.ok(!page.quality.brokenFonts.includes('F1'), 'F1 stays healthy');

  const bands = M._findGarbledBands(page);
  assert.equal(bands.length, 1, 'bottom broken lines merged into 1 single rescue band');
  assert.ok(bands[0].items.some(it => it.s === 'ذكتهر.'), 'short broken-font line included in rescue band');
  assert.ok(!bands[0].items.some(it => it.fontKey === 'F1'), 'clean top lines NEVER touched');
});

test('buildDocxFiles merges wrapped continuation line into normal body paragraph without false Heading2', () => {
  const page = {
    width: 595,
    height: 842,
    segs: [],
    rects: [],
    embeddedImages: [],
    quality: { status: 'ok', brokenFonts: [] },
    items: [
      { s: '- الإشراف على نظام الشؤون الإدارية والمالية موارد ونظام الرسائل النصية', x: 60, y: 700, w: 470, h: 15, font: 'Tahoma', bold: false },
      { s: 'ومعالجة الملاحظات وتطويرهما.', x: 320, y: 678, w: 210, h: 15, font: 'Tahoma', bold: false },
      { s: '- اختبار الأنظمة قبل إطلاقها وبعد تحديثها للتحقق من جاهزيتها للعمل', x: 60, y: 650, w: 470, h: 15, font: 'Tahoma', bold: false },
      { s: 'الملاحظات ومتابعة إغلاقها.', x: 340, y: 628, w: 190, h: 15, font: 'Tahoma', bold: false }
    ]
  };
  const { files } = M.buildDocxFiles([page]);
  const xml = files['word/document.xml'];
  assert.ok(!xml.includes('Heading2'), 'wrapped continuation lines must NOT become Heading2');
  assert.ok(!xml.includes('<w:b/>'), 'normal non-bold wrapped lines must NOT turn bold');
  assert.ok(xml.includes('ونظام الرسائل النصية ومعالجة الملاحظات وتطويرهما.'), 'wrapped line merged cleanly into same paragraph');
});
