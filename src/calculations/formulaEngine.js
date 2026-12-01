export class FormulaError extends Error {}

const CELL_RE = /^[A-Z]{1,2}\d{1,4}$/;

function isBlank(v) {
  return v === null || v === undefined || v === "";
}

function toNumber(v) {
  if (isBlank(v)) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function toBool(v) {
  if (typeof v === "boolean") return v;
  if (isBlank(v)) return false;
  if (typeof v === "number") return v !== 0;
  const s = String(v).trim().toLowerCase();
  if (s === "true") return true;
  if (s === "false") return false;
  return toNumber(v) !== 0;
}

function normalizeText(v) {
  return isBlank(v) ? "" : String(v).trim().replace(/\s+/g, " ");
}

export function compareValues(a, b) {
  const aBlank = isBlank(a);
  const bBlank = isBlank(b);
  const aNum = typeof a === "number" || (!aBlank && a !== "" && !Number.isNaN(Number(a)) && typeof a !== "boolean");
  const bNum = typeof b === "number" || (!bBlank && b !== "" && !Number.isNaN(Number(b)) && typeof b !== "boolean");
  if (aNum && bNum) {
    const x = aBlank ? 0 : toNumber(a);
    const y = bBlank ? 0 : toNumber(b);
    return x < y ? -1 : x > y ? 1 : 0;
  }
  if (aNum && !bNum) {
    if (bBlank) return toNumber(a) === 0 ? 0 : 1;
    return -1;
  }
  if (!aNum && bNum) {
    if (aBlank) return toNumber(b) === 0 ? 0 : -1;
    return 1;
  }
  const x = normalizeText(a).toLowerCase();
  const y = normalizeText(b).toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

function excelCeiling(value, significance) {
  const sig = isBlank(significance) ? 1 : Math.abs(toNumber(significance));
  if (sig === 0) return 0;
  const v = toNumber(value);
  if (v >= 0) return Math.ceil(v / sig - 1e-12) * sig;
  return -Math.ceil(Math.abs(v) / sig - 1e-12) * sig;
}

function excelFloor(value, significance) {
  const sig = isBlank(significance) ? 1 : Math.abs(toNumber(significance));
  if (sig === 0) return 0;
  const v = toNumber(value);
  if (v >= 0) return Math.floor(v / sig + 1e-12) * sig;
  return -Math.floor(Math.abs(v) / sig + 1e-12) * sig;
}

function roundTo(value, digits) {
  const d = toNumber(digits);
  const f = Math.pow(10, d);
  const v = toNumber(value);
  return Math.sign(v) * Math.round(Math.abs(v) * f + 1e-9) / f;
}

function roundUp(value, digits) {
  const d = toNumber(digits);
  const f = Math.pow(10, d);
  const v = toNumber(value);
  return Math.sign(v) * Math.ceil(Math.abs(v) * f - 1e-9) / f;
}

function roundDown(value, digits) {
  const d = toNumber(digits);
  const f = Math.pow(10, d);
  const v = toNumber(value);
  return Math.sign(v) * Math.floor(Math.abs(v) * f + 1e-9) / f;
}

function evenUp(value) {
  const v = toNumber(value);
  const a = Math.ceil(Math.abs(v) - 1e-12);
  const e = a % 2 === 0 ? a : a + 1;
  return Math.sign(v) * e;
}

const FUNCTIONS = {
  IF: (args) => (toBool(args[0]) ? args[1] : args.length > 2 ? args[2] : false),
  IFS: (args) => {
    for (let i = 0; i + 1 < args.length; i += 2) {
      if (toBool(args[i])) return args[i + 1];
    }
    return "#N/A";
  },
  AND: (args) => args.every((a) => toBool(a)),
  OR: (args) => args.some((a) => toBool(a)),
  NOT: (args) => !toBool(args[0]),
  SUM: (args) => args.reduce((s, a) => s + toNumber(a), 0),
  MAX: (args) => Math.max(...args.map(toNumber)),
  MIN: (args) => Math.min(...args.map(toNumber)),
  CEILING: (args) => excelCeiling(args[0], args[1]),
  FLOOR: (args) => excelFloor(args[0], args[1]),
  ROUND: (args) => roundTo(args[0], args[1]),
  ROUNDUP: (args) => roundUp(args[0], args[1]),
  ROUNDDOWN: (args) => roundDown(args[0], args[1]),
  EVEN: (args) => evenUp(args[0]),
  INT: (args) => Math.floor(toNumber(args[0])),
  ABS: (args) => Math.abs(toNumber(args[0])),
  ISNUMBER: (args) => typeof args[0] === "number",
  ISBLANK: (args) => isBlank(args[0]),
  IFERROR: (args) => {
    const v = args[0];
    if (v instanceof Error) return args[1];
    if (typeof v === "string" && v.startsWith("#")) return args[1];
    return v;
  },
  LEN: (args) => normalizeText(args[0]).length,
  CONCAT: (args) => args.map((a) => (isBlank(a) ? "" : String(a))).join(""),
  TEXT: (args) => (isBlank(args[0]) ? "" : String(args[0]))
};

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === " " || ch === "\n" || ch === "\r" || ch === "\t") {
      i++;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let str = "";
      while (j < src.length) {
        if (src[j] === '"') {
          if (src[j + 1] === '"') {
            str += '"';
            j += 2;
            continue;
          }
          break;
        }
        str += src[j];
        j++;
      }
      tokens.push({ type: "string", value: str });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      tokens.push({ type: "number", value: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_.]/.test(src[j])) j++;
      const word = src.slice(i, j).toUpperCase();
      if (src[j] === "(") {
        tokens.push({ type: "func", value: word });
        i = j;
        continue;
      }
      if (CELL_RE.test(word)) {
        tokens.push({ type: "ref", value: word });
      } else {
        tokens.push({ type: "name", value: word });
      }
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "<>"].includes(two)) {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/^&=<>(),:%".includes(ch)) {
      tokens.push({ type: ch === "," ? "comma" : ch === "(" ? "lparen" : ch === ")" ? "rparen" : ch === ":" ? "colon" : "op", value: ch });
      i++;
      continue;
    }
    throw new FormulaError(`نویسه ناشناخته در فرمول: ${ch}`);
  }
  return tokens;
}

export function parseFormula(src) {
  const tokens = tokenize(src);
  let pos = 0;

  function peek() {
    return tokens[pos];
  }

  function next() {
    return tokens[pos++];
  }

  function parseComparison() {
    let left = parseConcat();
    while (peek() && peek().type === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(peek().value)) {
      const op = next().value;
      const right = parseConcat();
      left = { kind: "cmp", op, left, right };
    }
    return left;
  }

  function parseConcat() {
    let left = parseAdditive();
    while (peek() && peek().type === "op" && peek().value === "&") {
      next();
      const right = parseAdditive();
      left = { kind: "concat", left, right };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseTerm();
    while (peek() && peek().type === "op" && ["+", "-"].includes(peek().value)) {
      const op = next().value;
      const right = parseTerm();
      left = { kind: "bin", op, left, right };
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === "op" && ["*", "/"].includes(peek().value)) {
      const op = next().value;
      const right = parseUnary();
      left = { kind: "bin", op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === "op" && ["-", "+"].includes(peek().value)) {
      const op = next().value;
      const arg = parseUnary();
      return op === "-" ? { kind: "neg", arg } : arg;
    }
    return parsePower();
  }

  function parsePower() {
    let base = parsePostfix();
    while (peek() && peek().type === "op" && peek().value === "^") {
      next();
      const exp = parseUnary();
      base = { kind: "bin", op: "^", left: base, right: exp };
    }
    return base;
  }

  function parsePostfix() {
    let node = parsePrimary();
    while (peek() && peek().type === "op" && peek().value === "%") {
      next();
      node = { kind: "percent", arg: node };
    }
    return node;
  }

  function parseRange() {
    const first = parsePostfix();
    if (peek() && peek().type === "colon") {
      next();
      const second = parsePostfix();
      return { kind: "range", from: first, to: second };
    }
    return first;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new FormulaError("فرمول ناقص است");
    if (tok.type === "number") {
      next();
      return { kind: "num", value: tok.value };
    }
    if (tok.type === "string") {
      next();
      return { kind: "str", value: tok.value };
    }
    if (tok.type === "ref") {
      next();
      if (peek() && peek().type === "colon") {
        next();
        const to = next();
        return { kind: "range", from: { kind: "ref", name: tok.value }, to: { kind: "ref", name: to.value } };
      }
      return { kind: "ref", name: tok.value };
    }
    if (tok.type === "name") {
      next();
      if (tok.value === "TRUE") return { kind: "bool", value: true };
      if (tok.value === "FALSE") return { kind: "bool", value: false };
      return { kind: "ref", name: tok.value };
    }
    if (tok.type === "func") {
      next();
      const fn = next();
      if (!fn || fn.type !== "lparen") throw new FormulaError("پرانتز تابع یافت نشد");
      const args = [];
      if (peek() && peek().type === "rparen") {
        next();
        return { kind: "call", name: tok.value, args };
      }
      while (true) {
        if (peek() && peek().type === "comma") next();
        args.push(parseComparison());
        if (peek() && peek().type === "comma") continue;
        if (peek() && peek().type === "rparen") {
          next();
          break;
        }
        throw new FormulaError(`خطا در آرگومان‌های تابع ${tok.value}`);
      }
      return { kind: "call", name: tok.value, args };
    }
    if (tok.type === "lparen") {
      next();
      const inner = parseComparison();
      if (peek() && peek().type === "rparen") next();
      return inner;
    }
    throw new FormulaError(`توکن نامعتبر: ${tok.value}`);
  }

  const ast = parseComparison();
  if (pos !== tokens.length) throw new FormulaError("فرمول به‌طور کامل خوانده نشد");
  return ast;
}

function evalNode(node, ctx) {
  switch (node.kind) {
    case "num":
    case "str":
    case "bool":
      return node.value;
    case "ref":
      return ctx.getCell(node.name);
    case "range":
      return ctx.getRange(node.from.name, node.to.name);
    case "neg":
      return -toNumber(evalNode(node.arg, ctx));
    case "percent":
      return toNumber(evalNode(node.arg, ctx)) / 100;
    case "concat":
      return `${isBlank(evalNode(node.left, ctx)) ? "" : evalNode(node.left, ctx)}${isBlank(evalNode(node.right, ctx)) ? "" : evalNode(node.right, ctx)}`;
    case "bin": {
      const l = evalNode(node.left, ctx);
      const r = evalNode(node.right, ctx);
      switch (node.op) {
        case "+":
          return toNumber(l) + toNumber(r);
        case "-":
          return toNumber(l) - toNumber(r);
        case "*":
          return toNumber(l) * toNumber(r);
        case "/": {
          const d = toNumber(r);
          return d === 0 ? "#DIV/0!" : toNumber(l) / d;
        }
        case "^":
          return Math.pow(toNumber(l), toNumber(r));
        default:
          return "#ERROR";
      }
    }
    case "cmp": {
      const l = evalNode(node.left, ctx);
      const r = evalNode(node.right, ctx);
      const c = compareValues(l, r);
      switch (node.op) {
        case "=":
          return c === 0;
        case "<>":
          return c !== 0;
        case "<":
          return c < 0;
        case ">":
          return c > 0;
        case "<=":
          return c <= 0;
        case ">=":
          return c >= 0;
        default:
          return false;
      }
    }
    case "call": {
      const fn = FUNCTIONS[node.name];
      if (!fn) throw new FormulaError(`تابع پشتیبانی‌نشده: ${node.name}`);
      if (node.name === "IF") {
        const cond = evalNode(node.args[0], ctx);
        if (toBool(cond)) return evalNode(node.args[1], ctx);
        return node.args.length > 2 ? evalNode(node.args[2], ctx) : false;
      }
      if (node.name === "IFS") {
        for (let i = 0; i + 1 < node.args.length; i += 2) {
          if (toBool(evalNode(node.args[i], ctx))) return evalNode(node.args[i + 1], ctx);
        }
        return "#N/A";
      }
      if (node.name === "IFERROR") {
        try {
          const v = evalNode(node.args[0], ctx);
          if (typeof v === "string" && v.startsWith("#")) return evalNode(node.args[1], ctx);
          return v;
        } catch (err) {
          return evalNode(node.args[1], ctx);
        }
      }
      const raw = node.args.map((a) => evalNode(a, ctx));
      const flat = [];
      raw.forEach((v) => {
        if (Array.isArray(v)) flat.push(...v);
        else flat.push(v);
      });
      return fn(flat);
    }
    default:
      return "#ERROR";
  }
}

export class SheetModel {
  constructor({ formulas = {}, literals = {}, overrides = {} } = {}) {
    this.formulas = formulas;
    this.literals = literals;
    this.overrides = overrides;
    this.parsed = new Map();
    this.cache = new Map();
    this.stack = new Set();
  }

  setOverrides(overrides) {
    this.overrides = { ...overrides };
    this.cache.clear();
  }

  hasCell(ref) {
    return ref in this.overrides || ref in this.formulas || ref in this.literals;
  }

  getRaw(ref) {
    if (ref in this.overrides) return this.overrides[ref];
    if (ref in this.literals) return this.literals[ref];
    if (ref in this.formulas) return null;
    return null;
  }

  getParsed(ref) {
    if (!this.parsed.has(ref)) {
      this.parsed.set(ref, parseFormula(this.formulas[ref]));
    }
    return this.parsed.get(ref);
  }

  getCell(ref) {
    if (this.cache.has(ref)) return this.cache.get(ref);
    if (ref in this.overrides) return this.overrides[ref];
    if (ref in this.literals) return this.literals[ref];
    if (!(ref in this.formulas)) return null;
    if (this.stack.has(ref)) throw new FormulaError(`ارجاع چرخه‌ای در ${ref}`);
    this.stack.add(ref);
    let value;
    try {
      const ast = this.getParsed(ref);
      value = evalNode(ast, this.context);
    } finally {
      this.stack.delete(ref);
    }
    this.cache.set(ref, value);
    return value;
  }

  getRange(from, to) {
    const values = [];
    const m1 = /^([A-Z]+)(\d+)$/.exec(from);
    const m2 = /^([A-Z]+)(\d+)$/.exec(to);
    if (!m1 || !m2) return values;
    const colToNum = (letters) => letters.split("").reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
    const numToCol = (n) => {
      let s = "";
      let x = n;
      while (x > 0) {
        const rem = (x - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        x = Math.floor((x - 1) / 26);
      }
      return s;
    };
    const c1 = colToNum(m1[1]);
    const c2 = colToNum(m2[1]);
    const r1 = Number(m1[2]);
    const r2 = Number(m2[2]);
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
        values.push(this.getCell(`${numToCol(c)}${r}`));
      }
    }
    return values;
  }

  get context() {
    return { getCell: (ref) => this.getCell(ref), getRange: (a, b) => this.getRange(a, b) };
  }

  evaluateAll(refs) {
    const out = {};
    refs.forEach((ref) => {
      out[ref] = this.getCell(ref);
    });
    return out;
  }
}

export function createSheetModel(graph, literals, overrides) {
  return new SheetModel({ formulas: graph, literals, overrides });
}
