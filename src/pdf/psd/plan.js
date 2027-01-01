/**
 * ساخت «نقشهٔ رندر» از قالب + داده.
 *
 * خروجی:
 *   visibility  Map(nodeId → boolean)  نمایش/عدم‌نمایش قطعی هر لایه و گروه
 *   text        Map(nodeId → string)   متن جایگزین لایه‌های آزاد
 *   report      گزارش پوشش: قواعد بی‌اثر، فیلدهای پیدا‌نشده، لایه‌های بی‌اتصال
 *
 * قاعده‌ها ممکن است مسیر کامل را بنویسند («ثابت / عنوان») یا فقط نام لایه را
 * («عنوان») یا مسیر را با « / » داخل یک رشته بدهند. تطبیق در دو مرحله انجام
 * می‌شود: اول تطبیق دقیق مسیر، و اگر نبود تطبیق با «انتهای مسیر». این کار جلوی
 * شکست خاموش (لایه‌ای که پیدا نمی‌شود و متنش عوض نمی‌شود) را می‌گیرد.
 */

import { bestChild, normalizeToken } from './bindings.js';

function isGroup(node) {
  return node.kind === 'group' || Array.isArray(node.children);
}

/** «متغیر ها / ظرفیت» → ['متغیر ها','ظرفیت'] ؛ نام‌هایی که خودشان «/» دارند دست نمی‌خورند. */
function splitPattern(pattern) {
  if (!Array.isArray(pattern)) return [String(pattern)];
  if (pattern.length > 1) return pattern.map((part) => String(part));
  const single = String(pattern[0] ?? '');
  const parts = single.split(/\s+\/\s+/);
  return parts.length > 1 ? parts : [single];
}

function pathKey(segments) {
  return segments.map((part) => normalizeToken(part)).join(' / ');
}

/** پیمایش درخت و ساختن فهرست تخت با کلید مسیر. */
function indexTree(nodes) {
  const entries = [];
  const walk = (list, path, parentId, parentVisible) => {
    for (const node of list) {
      const nodePath = [...path, node.name];
      const entry = {
        node,
        path: nodePath,
        key: pathKey(nodePath),
        segments: nodePath.map((part) => normalizeToken(part)),
        parentId,
        depth: nodePath.length,
        parentVisible,
        children: isGroup(node) ? node.children : []
      };
      entries.push(entry);
      if (entry.children.length) walk(entry.children, nodePath, node.id, parentVisible && node.visible !== false);
    }
  };
  walk(nodes, [], null, true);
  return entries;
}

/** کادر پوشای یک گره (برای تشخیص «گزینه‌های هم‌محل»). */
function nodeBand(node) {
  if (Array.isArray(node.bbox) && node.bbox[2] > node.bbox[0]) return node.bbox;
  let box = null;
  const walk = (n) => {
    if (Array.isArray(n.bbox) && n.bbox[2] > n.bbox[0] && n.bbox[3] > n.bbox[1]) {
      box = box
        ? [Math.min(box[0], n.bbox[0]), Math.min(box[1], n.bbox[1]), Math.max(box[2], n.bbox[2]), Math.max(box[3], n.bbox[3])]
        : n.bbox.slice();
    }
    for (const child of n.children || []) walk(child);
  };
  walk(node);
  return box;
}

function overlapRatio(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
  const h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  const areaA = (a[2] - a[0]) * (a[3] - a[1]);
  return areaA > 0 ? inter / areaA : 0;
}

function resolveTargets(entries, pattern) {
  const parts = splitPattern(pattern);
  const key = pathKey(parts);

  // مسیر با نویسهٔ عام: «درب استیل / *» یا «تابلو فرمان / * / *»
  if (parts.some((part) => part === '*')) {
    const wanted = parts.map((part) => (part === '*' ? '*' : normalizeToken(part)));
    const matches = entries.filter(
      (entry) =>
        entry.segments.length === wanted.length &&
        wanted.every((part, index) => part === '*' || part === entry.segments[index])
    );
    return { matches, mode: matches.length ? 'wildcard' : 'none' };
  }

  const exact = entries.filter((entry) => entry.key === key);
  if (exact.length) return { matches: exact, mode: 'exact' };
  const suffix = entries.filter((entry) => entry.key.endsWith(` / ${key}`) || entry.key === key);
  return { matches: suffix, mode: suffix.length ? 'suffix' : 'none' };
}

/** برگ‌های متنی یک گره (خودِ گره اگر برگ باشد). */
function textLeavesOf(node) {
  const out = [];
  const walk = (n) => {
    if (!n.children || !n.children.length) {
      if (n.text && n.text.lines && n.text.lines.length) out.push(n);
      return;
    }
    for (const child of n.children) walk(child);
  };
  walk(node);
  return out;
}

export function buildPlan(template, binding = {}, data = {}) {
  const visibility = new Map();
  const text = new Map();
  const report = {
    templateId: String(template.id),
    appliedRules: [],
    unmatchedRules: [],
    appliedFields: [],
    appliedTexts: [],
    missingFields: [],
    unresolvedVariants: [],
    counts: { groups: 0, textLayers: 0, graphics: 0, shown: 0, hidden: 0 }
  };

  const entries = indexTree(template.layers);
  const byId = new Map(entries.map((entry) => [entry.node.id, entry]));
  const variants = (binding.variants || []).slice();
  const fields = (binding.fields || []).slice();

  /** گروه‌هایی که قاعده دارند: id → مجموعهٔ فرزندانِ انتخاب‌شده */
  const controlled = new Map();
  const usedRules = new Set();

  variants.forEach((rule, index) => {
    const { matches, mode } = resolveTargets(entries.filter((e) => e.children.length), rule.group);
    if (!matches.length) {
      report.unmatchedRules.push(splitPattern(rule.group).join(' / '));
      return;
    }
    usedRules.add(index);
    let wanted = [];
    try {
      wanted = (rule.select ? rule.select(data, matches[0].node, matches[0].path) : []) || [];
    } catch (error) {
      report.unresolvedVariants.push({ path: matches[0].key, error: String(error) });
      return;
    }
    for (const groupEntry of matches) {
      const group = groupEntry.node;
      const chosen = controlled.get(group.id) || new Set();
      for (const want of wanted) {
        const exact = (group.children || []).find((c) => normalizeToken(c.name) === normalizeToken(want));
        const pick = exact || bestChild(group.children || [], want);
        if (pick) {
          chosen.add(pick.id);
          report.appliedRules.push({
            group: groupEntry.key,
            value: String(want),
            layer: pick.name,
            match: mode
          });
          // ?v=276 — فرود به داخل گزینهٔ انتخاب‌شده (مثل «موتور / بلولایت / ۱۰ نفره»)
          let target = pick;
          let descended = false;
          if (rule.descend) {
            let cursor = pick;
            let wantedDesc;
            try {
              wantedDesc = rule.descend(data, pick, groupEntry.path);
            } catch (error) {
              wantedDesc = undefined;
            }
            const chain = Array.isArray(wantedDesc) ? wantedDesc : [wantedDesc];
            for (const step of chain) {
              if (step === undefined || step === null || !cursor.children || !cursor.children.length) break;
              const next =
                cursor.children.find((c) => normalizeToken(c.name) === normalizeToken(step)) ||
                bestChild(cursor.children, step);
              if (!next) break;
              const own = controlled.get(cursor.id) || new Set();
              own.add(next.id);
              controlled.set(cursor.id, own);
              report.appliedRules.push({
                group: groupEntry.key,
                value: String(step),
                layer: next.name,
                match: 'descend'
              });
              cursor = next;
              descended = true;
            }
            target = cursor;
          }
          // ?v=276 — متن گزینه هم می‌تواند از فرم بیاید (وقتی مقدار فرم در PSD
          // نیست یا متن PSD چند مقدار را با هم می‌گوید). متن می‌تواند «سطر‌به‌سطر»
          // باشد تا چیدمان چندسطری PSD حفظ شود.
          if (rule.text) {
            const exactText = normalizeToken(target.name) === normalizeToken(want);
            const apply = rule.textMode === 'always' || !exactText || descended;
            if (apply) {
              for (const leaf of textLeavesOf(target)) {
                let value;
                try {
                  value = rule.text(data, leaf, { group, picked: target, leaf });
                } catch (error) {
                  report.unresolvedVariants.push({ path: leaf.path, error: String(error) });
                  continue;
                }
                if (value === undefined || value === null || value === '') continue;
                text.set(leaf.id, Array.isArray(value) ? value.map(String) : String(value));
                report.appliedTexts.push({ path: leaf.path, value: String(Array.isArray(value) ? value.join(' / ') : value) });
              }
            }
          }
        } else if (rule.ifPresent) {
          report.skippedRules = report.skippedRules || [];
          report.skippedRules.push({ path: groupEntry.key, value: String(want), reason: 'در این واریانت وجود ندارد' });
        } else {
          report.unresolvedVariants.push({ path: groupEntry.key, value: String(want) });
        }
      }
      if (chosen.size) controlled.set(group.id, chosen);
    }
  });

  // ── فیلدهای آزاد: تعیین متن لایه‌ها ──
  const usedFields = new Set();
  fields.forEach((field, index) => {
    const { matches, mode } = resolveTargets(
      entries.filter((e) => e.node.text && !e.children.length),
      field.layer
    );
    if (!matches.length) {
      report.missingFields.push({ path: splitPattern(field.layer).join(' / '), reason: 'لایه پیدا نشد' });
      return;
    }
    usedFields.add(index);
    for (const entry of matches) {
      let value;
      try {
        value = field.value ? field.value(data, entry.node) : undefined;
      } catch (error) {
        report.missingFields.push({ path: entry.key, error: String(error) });
        continue;
      }
      if (value === undefined || value === null || value === '') {
        report.missingFields.push({ path: entry.key, reason: 'مقدار خالی' });
        continue;
      }
      text.set(entry.node.id, String(value));
      report.appliedFields.push({ path: entry.key, value: String(value), match: mode });
    }
  });

  // ── محاسبهٔ نمایش نهایی ──
  // در یک گروه واریانت فقط «گزینه‌های هم‌محل» پنهان می‌شوند؛ گزینه‌های یک گروه
  // تخت (مثل «متغیر ها» در قالب ۱) ممکن است چند دستهٔ مستقل با مختصات جدا باشند
  // و نباید با انتخاب یک دسته، دسته‌های دیگر پنهان شوند.
  const ownVisible = new Map();
  for (const entry of entries) {
    const parent = entry.parentId ? byId.get(entry.parentId) : null;
    if (parent && controlled.has(parent.node.id)) {
      const chosen = controlled.get(parent.node.id);
      if (chosen.has(entry.node.id)) {
        ownVisible.set(entry.node.id, true);
      } else {
        const band = nodeBand(entry.node);
        let clashes = false;
        for (const sibling of parent.node.children) {
          if (!chosen.has(sibling.id)) continue;
          if (overlapRatio(band, nodeBand(sibling)) > 0.35) {
            clashes = true;
            break;
          }
        }
        // گزینه‌های هم‌محل پنهان؛ بقیه همان وضعیت PSD را نگه می‌دارند.
        ownVisible.set(entry.node.id, clashes ? false : entry.node.visible !== false);
      }
    } else {
      ownVisible.set(entry.node.id, entry.node.visible !== false);
    }
  }

  for (const entry of entries) {
    const parentVisible = entry.parentId ? visibility.get(entry.parentId) !== false : true;
    const visible = parentVisible && ownVisible.get(entry.node.id);
    visibility.set(entry.node.id, visible);
    if (entry.children.length) report.counts.groups += 1;
    else if (entry.node.text) report.counts.textLayers += 1;
    else report.counts.graphics += 1;
    if (visible) report.counts.shown += 1;
    else report.counts.hidden += 1;
  }

  variants.forEach((rule, index) => {
    if (!usedRules.has(index)) {
      const key = splitPattern(rule.group).join(' / ');
      if (!report.unmatchedRules.includes(key)) report.unmatchedRules.push(key);
    }
  });
  fields.forEach((field, index) => {
    if (!usedFields.has(index)) {
      const key = splitPattern(field.layer).join(' / ');
      report.missingFields.push({ path: key, reason: 'لایه پیدا نشد' });
    }
  });

  // ── رفع برخورد متن‌ها ──
  // گاهی متن‌های هم‌مختصات در شاخه‌های مختلف (نه خواهر و برادر) قرار دارند و با
  // قاعدهٔ «گزینه‌های هم‌محل» پنهان نمی‌شوند؛ اینجا هر دو متنِ روی‌هم‌افتاده
  // شناسایی و فقط یکی (متعلق به شاخهٔ دقیق‌ترِ انتخاب‌شده) نگه داشته می‌شود.
  const textLeaves = entries.filter((entry) => entry.node.text && !entry.children.length);
  const chosenDepth = new Map();
  for (const entry of entries) {
    let depth = 0;
    let cursor = entry;
    while (cursor) {
      const parent = cursor.parentId ? byId.get(cursor.parentId) : null;
      if (parent && controlled.has(parent.node.id) && controlled.get(parent.node.id).has(cursor.node.id)) depth += 1;
      cursor = parent;
    }
    chosenDepth.set(entry.node.id, depth);
  }

  const collisions = [];
  const visibleText = textLeaves.filter((entry) => visibility.get(entry.node.id));
  for (let i = 0; i < visibleText.length; i += 1) {
    for (let j = i + 1; j < visibleText.length; j += 1) {
      const a = visibleText[i];
      const b = visibleText[j];
      if (a.parentId === b.parentId) continue; // خواهرها قبلاً حل شده‌اند
      const bandA = nodeBand(a.node);
      const bandB = nodeBand(b.node);
      if (overlapRatio(bandA, bandB) < 0.6 && overlapRatio(bandB, bandA) < 0.6) continue;
      const sameText =
        normalizeToken(a.node.text.raw || '') === normalizeToken(b.node.text.raw || '');
      if (sameText) continue;
      collisions.push([a, b]);
    }
  }
  if (collisions.length) {
    report.hiddenByCollision = [];
    for (const [a, b] of collisions) {
      if (!visibility.get(a.node.id) || !visibility.get(b.node.id)) continue;
      const depthA = chosenDepth.get(a.node.id) || 0;
      const depthB = chosenDepth.get(b.node.id) || 0;
      const loser = depthA > depthB ? b : depthA < depthB ? a : b; // در تساوی، لایهٔ پایین‌تر پنهان می‌شود
      visibility.set(loser.node.id, false);
      report.hiddenByCollision.push({ path: loser.key, kept: (loser === a ? b : a).key });
    }
  }

  report.visibleIds = [...visibility.entries()].filter(([, v]) => v).map(([id]) => id);
  report.allIds = [...visibility.keys()];

  return {
    visibility,
    text,
    report,
    decide: (node) => (visibility.has(node.id) ? visibility.get(node.id) : undefined),
    override: (node) => (text.has(node.id) ? text.get(node.id) : undefined)
  };
}
