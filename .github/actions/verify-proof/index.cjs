// Built by scripts/build-proof-action.cjs from src/cli/proof-action.ts. Do not edit.
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/cli/proof-action.ts
var proof_action_exports = {};
__export(proof_action_exports, {
  runAction: () => runAction
});
module.exports = __toCommonJS(proof_action_exports);
var import_node_child_process2 = require("node:child_process");
var import_node_crypto = require("node:crypto");
var import_node_fs2 = require("node:fs");
var import_node_path2 = require("node:path");

// src/main/proof-git.ts
var import_node_fs = require("node:fs");
var import_node_os = require("node:os");
var import_node_path = require("node:path");
async function contentTree(run, root, opts = {}) {
  const failed = (why) => ({ kind: "failed", why: why.split("\n").find((l) => l.trim() !== "")?.trim() ?? "git gave no reason" });
  const real = await run(["-C", root, "rev-parse", "--git-path", "objects"]);
  if (!real.ok) return failed(real.stderr);
  const scratch = await import_node_fs.promises.mkdtemp((0, import_node_path.join)((0, import_node_os.tmpdir)(), "tc-proof-"));
  try {
    await import_node_fs.promises.mkdir((0, import_node_path.join)(scratch, "objects"));
    const store = (0, import_node_path.resolve)(root, real.stdout.replace(/\n$/, ""));
    const env = {
      GIT_INDEX_FILE: (0, import_node_path.join)(scratch, "index"),
      GIT_OBJECT_DIRECTORY: (0, import_node_path.join)(scratch, "objects"),
      // Quoted, so a ":" in the path does not split it in two.
      GIT_ALTERNATE_OBJECT_DIRECTORIES: `"${store.replace(/["\\]/g, "\\$&")}"`
    };
    const git = (...args) => run(["-C", root, "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", "-c", "core.untrackedCache=false", "-c", "core.sparseCheckout=false", ...args], { env });
    const from = await git("rev-parse", "--verify", "-q", "--end-of-options", `${opts.commit ?? "HEAD"}^{tree}`);
    if (!from.ok && opts.commit !== void 0) return failed(`${opts.commit} is not a commit here`);
    const start = from.ok ? await git("read-tree", from.stdout.trim()) : await git("read-tree", "--empty");
    if (!start.ok) return failed(start.stderr);
    if (opts.commit === void 0) {
      const add = await git("add", "-A", "--", ":/");
      if (!add.ok) return failed(add.stderr);
    }
    if (opts.without !== void 0) {
      const rm = await git("update-index", "--force-remove", "--", opts.without);
      if (!rm.ok) return failed(rm.stderr);
    }
    const tree = await git("write-tree");
    if (!tree.ok) return failed(tree.stderr);
    if (opts.files !== true) return { kind: "ok", tree: tree.stdout.trim() };
    const list = await git("ls-files", "-s", "-z");
    if (!list.ok) return failed(list.stderr);
    const files = /* @__PURE__ */ new Map();
    for (const row of list.stdout.split("\0")) {
      const tab = row.indexOf("	");
      if (tab > 0) files.set(row.slice(tab + 1), row.slice(0, tab));
    }
    return { kind: "ok", tree: tree.stdout.trim(), files };
  } finally {
    await import_node_fs.promises.rm(scratch, { recursive: true, force: true });
  }
}

// src/shared/redact.ts
var BEGINS = String.raw`(?:\x1b|\\x1[bB]|\\u001[bB]|\\033|\\e|\^\[)`;
var APART = String.raw`(?:(?<![A-Za-z])|(?<=${BEGINS}(?:\[[0-9;:?]{0,60}|[()])?[A-Za-z]|\x9b[0-9;:?]{0,60}[A-Za-z]|\[(?:[0-9;:?]{1,60}[A-Za-z]|m)|\\(?:[befnrtv]|x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8})|%[0-9A-Fa-f]{2}))`;
var apart = (begins, rest) => new RegExp(`${begins}(?<=${APART}${begins})${rest}`, "g");
var RULES = [
  { pattern: apart("Bearer", String.raw`\s+[A-Za-z0-9._~+/=-]{16,}`), placeholder: "Bearer [redacted bearer token]" },
  { pattern: /AKIA[0-9A-Z]{16}/g, placeholder: "[redacted aws key]" },
  { pattern: apart("gh[pousr]_", "[A-Za-z0-9]{20,}"), placeholder: "[redacted github token]" },
  // Against a letter only when it is made as they are: not `highs_` and a commit, nor `highp_` and a name.
  { pattern: /gh[pousr]_(?=[a-z0-9]*[A-Z])(?=[A-Za-z]*[0-9])[A-Za-z0-9]{36,}/g, placeholder: "[redacted github token]" },
  { pattern: /github_pat_[A-Za-z0-9_]{20,}/g, placeholder: "[redacted github token]" },
  // After an underscore it has to have a digit: `messages_sk-SK-…` is a language.
  { pattern: apart("sk-", "(?:(?<!_sk-)|(?=[A-Za-z_-]{0,80}[0-9]))[A-Za-z0-9_-]{20,}"), placeholder: "[redacted api key]" },
  { pattern: /xox[abpors]-[A-Za-z0-9-]{10,}/g, placeholder: "[redacted slack token]" },
  // The 2026-11-09 audit's additions: shapes an agent prints just as often as
  // the ones above, none of which the `sk-` rule reaches (Stripe's separator is
  // an underscore). Each has a distinctive prefix, so none can touch a sha.
  { pattern: apart("[sr]k_(?:live|test)_", "[A-Za-z0-9]{16,}"), placeholder: "[redacted stripe key]" },
  { pattern: /AIza[A-Za-z0-9_-]{35,}/g, placeholder: "[redacted google api key]" },
  { pattern: /glpat-[A-Za-z0-9_-]{20,}/g, placeholder: "[redacted gitlab token]" },
  { pattern: apart("npm_", "[A-Za-z0-9]{36,}"), placeholder: "[redacted npm token]" },
  { pattern: apart("hf_", "[A-Za-z0-9]{30,}"), placeholder: "[redacted hugging face token]" },
  // A password inside a URL (`https://user:pass@host`, a database DSN). The
  // scheme, the user and the host stay so the line still says where it points;
  // only the password goes. A URL with no userinfo is never touched (redact.3).
  // With no user it is still one (`redis://:pass@host`), but in http it is a port.
  // The placeholder holds NO SPACE, unlike the others: phoneText cuts a word at
  // its last `@`, and a space inside the userinfo would split the word first and
  // leave the user name on the phone (verify:mcp push.1).
  { pattern: /(?<=[a-z0-9+.-]):\/\/([^\s:/@]+|(?<!https?:\/\/)):(?!\[redacted\]@)[^\s/@]+@/gi, placeholder: "://$1:[redacted]@" }
];
var PRIVATE = "[redacted private key]";
var HEADER = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/;
var FOOTER = /-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/;
function envelopes(text) {
  const cuts = [], begin = new RegExp(HEADER, "g"), end = new RegExp(FOOTER, "g");
  for (let b = begin.exec(text); b !== null; b = begin.exec(text)) {
    end.lastIndex = begin.lastIndex;
    if (end.exec(text) === null) break;
    cuts.push({ from: b.index, to: end.lastIndex, put: PRIVATE });
    begin.lastIndex = end.lastIndex;
  }
  return cuts;
}
function jwts(text) {
  const cuts = [], other = /[^\w-]/g, starts = new RegExp(`${APART}eyJ`, "y");
  const ends = (from) => {
    other.lastIndex = from;
    return other.exec(text)?.index ?? text.length;
  };
  let one = -1;
  for (let i = text.indexOf("eyJ"); i !== -1; i = text.indexOf("eyJ", i)) {
    if (one < i) one = ends(i);
    starts.lastIndex = i;
    if (!text.startsWith("eyJ", one + 1) && !starts.test(text)) {
      i += 3;
      continue;
    }
    const two = ends(one + 1), three = ends(two + 1);
    const is = text[one] === "." && text[two] === "." && one - i > 10 && two - one > 8 && three - two > 8;
    if (is) cuts.push({ from: i, to: three, put: "[redacted jwt]" });
    i = is ? three : one;
  }
  return cuts;
}
var HEADS = /authorization\W{0,12}(?:value\W{0,6}|b["'])?$/i;
var LEADS = /(basic|auth)(?:[\s"'`:=+\\]|%20){1,20}/gi;
var TOKEN = String.raw`(?:[A-Za-z0-9+/_-]|\\/){4,65536}={0,2}`;
var BREAK = String.raw`(?:\r?\n|(?:\\r)?\\n)[ \t]{0,20}`;
var MIXED = /[0-9+/=]|[a-z][A-Z]|[A-Z]{2}/;
function signIn(token, half) {
  const letters = token.replace(/\\[rn]|[\\=\s]/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (letters.length < (half ? 6 : 8) && !token.endsWith("=") || !MIXED.test(token)) return false;
  try {
    const bytes = Uint8Array.from(atob(letters.slice(0, letters.length - (letters.length % 4 === 1 ? 1 : 0))), (c) => c.charCodeAt(0));
    const plain2 = new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: true });
    return /^[^\x00-\x08\x0b-\x1f\x7f-\x9f]+$/.test(plain2) && (half || plain2.includes(":"));
  } catch {
    return false;
  }
}
var SIX = new Int8Array(128).fill(-1);
for (const [i, c] of [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].entries()) SIX[c.charCodeAt(0)] = i;
SIX[45] = 62;
SIX[95] = 63;
function signInEnd(text, from) {
  const on = new RegExp(BREAK, "y");
  let end = -1, letters = 0, bits = 0, have = 0, more = 0, colon = false;
  for (let at = from, line = 0; line <= 12; line++) {
    const begun = at;
    let here = 0, good = true;
    for (; at < text.length; at++) {
      let c = text.charCodeAt(at);
      if (c === 92 && text.charCodeAt(at + 1) === 47) {
        at++;
        c = 47;
      }
      const six = c < 128 ? SIX[c] : -1;
      if (six === -1) break;
      if (letters + here++ > 1200) {
        if (colon) continue;
        good = false;
        break;
      }
      bits = (bits << 6 | six) & 4095;
      have += 6;
      if (have < 8) continue;
      have -= 8;
      const byte = bits >> have & 255;
      if (more > 0) {
        if (byte >> 6 !== 2) {
          good = false;
          break;
        }
        more--;
      } else if (byte < 32 && byte !== 9 && byte !== 10 || byte > 126 && byte < 194 || byte > 244) {
        good = false;
        break;
      } else if (byte === 58) colon = true;
      else if (byte > 127) more = byte < 224 ? 1 : byte < 240 ? 2 : 3;
    }
    if (!good || here < 2) break;
    letters += here;
    const pads = text.startsWith("==", at) ? 2 : text[at] === "=" ? 1 : 0;
    at += pads;
    if (line > 0 && (/[\w/+=-]/.test(text.charAt(at)) || pads === 0 && here < 4)) break;
    if (colon && (letters >= 8 || pads > 0)) end = at;
    if (pads > 0 || letters > 1200 || line > 0 && here < 20) break;
    on.lastIndex = at;
    if (!on.test(text) || on.lastIndex === begun) break;
    at = on.lastIndex;
  }
  return end;
}
function basics(text) {
  const cuts = [], leads = new RegExp(LEADS), token = new RegExp(TOKEN, "y"), on = new RegExp(`${BREAK}(${TOKEN})(?![\\w/+=-]|\\.\\w|:\\s)`, "y");
  for (let m = leads.exec(text); m !== null; m = leads.exec(text)) {
    const from = leads.lastIndex;
    let to = signInEnd(text, from);
    if (m[1].length === 5 && HEADS.test(text.slice(Math.max(0, m.index - 40), m.index))) {
      token.lastIndex = from;
      let last = to === -1 ? token.exec(text)?.[0] : text.slice(from, to).split(/[\r\n \t]|\\n/).pop();
      if (to === -1 && last !== void 0 && MIXED.test(last)) to = from + last.length;
      while (to !== -1 && last !== void 0 && last.length >= 40 && !last.endsWith("=")) {
        on.lastIndex = to;
        last = on.exec(text)?.[1];
        if (last !== void 0 && MIXED.test(last)) to = on.lastIndex;
        else break;
      }
    }
    if (to === -1) {
      leads.lastIndex = m.index + m[1].length;
      continue;
    }
    cuts.push({ from, to, put: "[redacted password]" });
    leads.lastIndex = to;
  }
  return cuts;
}
function found(text, rule) {
  const cuts = [];
  for (const m of text.matchAll(rule.pattern)) {
    cuts.push({ from: m.index, to: m.index + m[0].length, put: rule.placeholder.replace("$1", () => m[1] ?? "") });
  }
  return cuts;
}
function scrub(text, codes) {
  let count = 0, out = text;
  for (const cuts of [envelopes, basics, jwts, ...RULES.map((r) => (t) => found(t, r))]) {
    const all = cuts(out);
    if (all.length === 0) continue;
    count += all.length;
    let next = "", last = 0, c = 0, shift = 0;
    for (const { from, to, put } of all) {
      next += out.slice(last, from) + put;
      last = to;
      for (; c < codes.length && codes[c].at <= from; c++) codes[c].at += shift;
      for (; c < codes.length && codes[c].at < to; c++) codes[c].at = next.length;
      shift = next.length - to;
    }
    for (; c < codes.length; c++) codes[c].at += shift;
    out = next + out.slice(last);
  }
  return { text: out, count };
}
var CODE = /(?:\x1b\[|\x9b)(?:[0-9;:]*[mK]|\?[0-9;]*[hl])|\x1b(?:[()*+][A-Z0-9]|[=>7])/g;
function redactSecrets(text) {
  if (!/[\x1b\x9b]/.test(text)) return scrub(text, []);
  const codes = [];
  let plain2 = "", last = 0;
  for (const m of text.matchAll(CODE)) {
    plain2 += text.slice(last, m.index);
    codes.push({ at: plain2.length, code: m[0] });
    last = m.index + m[0].length;
  }
  const first = scrub(plain2 + text.slice(last), codes);
  const parts = [];
  last = 0;
  for (const { at, code } of codes) {
    parts.push(first.text.slice(last, at), code);
    last = at;
  }
  parts.push(first.text.slice(last));
  const second = scrub(parts.join(""), []);
  return { text: second.text, count: first.count + second.count };
}
function runAtEnd(text, is) {
  let i = text.length;
  while (i > 0 && is.test(text[i - 1])) i--;
  return i;
}
var KEY_BEGINS = new RegExp([
  ...["gh[pousr]_", "sk-", "[sr]k_(?:live|test)_", "npm_", "hf_", "eyJ"].map((begins) => `${begins}(?<=${APART}${begins})`),
  "gh[pousr]_(?=[a-z0-9]*[A-Z])(?=[A-Za-z]*[0-9])",
  "github_pat_",
  "xox[abpors]-",
  "AKIA",
  "AIza",
  "glpat-"
].join("|"), "g");
function withoutHalfAtEnd(out) {
  KEY_BEGINS.lastIndex = runAtEnd(out, /[\w.-]/);
  const key = KEY_BEGINS.exec(out);
  if (key !== null) return out.slice(0, key.index);
  const token = runAtEnd(out, /[\w.~+/=-]/), before = runAtEnd(out.slice(0, token), /\s/);
  if (before < token && out.slice(0, before).endsWith("Bearer")) return out.slice(0, token);
  const tail = out.slice(-8e3), lead = [...tail.matchAll(LEADS)].at(-1);
  if (lead !== void 0) {
    const from = lead.index + lead[0].length, half = tail.slice(from);
    if (/^[\w+/=\\\s-]+$/.test(half) && (lead[1].length === 5 && !/\s/.test(half) && HEADS.test(tail.slice(Math.max(0, lead.index - 40), lead.index)) || signIn(half, true))) return out.slice(0, out.length - half.length);
  }
  const user = runAtEnd(out, /[^\s/@]/), colon = out.indexOf(":", user);
  if (colon === -1 || out.slice(Math.max(0, user - 3), user) !== "://") return out;
  return /^(?:localhost|[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}):\d{1,5}$/.test(out.slice(user, user + 400)) ? out : out.slice(0, colon);
}
function withoutHalfAtStart(text) {
  let out = text.replace(/^:?\/{0,2}[^\s/@]{0,200}@/, "");
  const login = new RegExp(`^\\w{0,5}(?:[\\s"'\`:=+\\\\]|%?20){1,20}(${TOKEN})`).exec(out);
  if (login !== null && signIn(login[1], false)) out = out.slice(login[0].length);
  return out.replace(/^(?:e?a?r?er|r)\s+[\w.~+/=-]{16,}|^(?:a?s?ic|c)\s+(?=[\w+/-]{0,200}(?:[0-9=]|[a-z][A-Z]))[\w+/=-]{8,}|^\s+(?=[A-Za-z._~+/=-]{0,200}[0-9])[\w.~+/=-]{16,}|^[\w.~+/=-]+/, "");
}
var WORD = /^(?:[A-Z]?[a-z]{2,}(?:[A-Z][a-z]{2,}){0,5}|[a-z]?[A-Z]{1,4}|[a-zA-Z])[0-9]{0,4}$/;
function isPath(run) {
  const words = run.split("/").filter((x) => WORD.test(x));
  return words.length >= 3 && words.join("").length * 3 > run.replace(/\//g, "").length * 2;
}
var isRow = (run) => /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run) && !isPath(run);
var isPart = (x) => /^[A-Za-z0-9+/]{1,76}={0,2}$|^=[A-Za-z0-9+/]{4}$/.test(x) && /[0-9+/=]|[a-z][A-Z]|[A-Z]{2}[a-z]/.test(x);
function rowsIn(line) {
  let from = -1, to = -1;
  for (const m of line.matchAll(/[A-Za-z0-9+/]{40,}={0,2}/g)) if (!/(?:\bsha(?:1|256|384|512)[-:]|\b(?:ssh|ecdsa|sk)-[\w@.-]{1,40} )$/i.test(line.slice(Math.max(0, m.index - 60), m.index)) && isRow(m[0])) {
    if (from === -1) from = m.index;
    to = m.index + m[0].length;
  }
  if (from === -1) return null;
  const short = /^\s+([A-Za-z0-9+/]{1,76}={0,2})(?![\w+/=])/.exec(line.slice(to, to + 100));
  if (short !== null && isPart(short[1])) to += short[0].length;
  return { from, to };
}
function withoutRows(text) {
  const parts = text.split(/(\r?\n|\r|(?:\\r)?\\n)/), lines = [];
  for (let i = 0; i < parts.length; i += 2) lines.push(parts[i]);
  const gone = rowsOf(lines);
  if (gone.size === 0) return text;
  let out = "";
  for (let i = 0; i < lines.length; i++) {
    const between = i === 0 ? "" : parts[i * 2 - 1], g = gone.get(i), line = lines[i];
    if (g === void 0) {
      out += between + line;
      continue;
    }
    if (!gone.has(i - 1)) out += `${between}${line.slice(0, g.from)}${PRIVATE}`;
    if (!gone.has(i + 1)) out += line.slice(g.to);
  }
  return out;
}
function rowsOf(lines) {
  const last = lines.length - 1, gone = /* @__PURE__ */ new Map();
  const at = (i) => lines[i] ?? "";
  const all = (i, from = 0) => {
    gone.set(i, { from, to: at(i).length });
  };
  const headerIn = (i) => at(i).search(/-----BEGIN [A-Z ]{0,40}PRIVATE KEY/);
  const endsBare = (i) => /-----[^\w]*$/.test(at(i).slice(-200));
  const isFooter = (i) => /-----END [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----/.test(at(i));
  const bare = (i, width) => {
    if (at(i).length > 400) return "";
    const cut = unjoined(at(i).slice(width)).replace(/["'\\\s│|]+$/, "");
    return isPart(cut) ? cut : unjoined(at(i)).replace(/^[\s"'>|+-]+|["'\\\s]+$/g, "");
  };
  const unjoined = (x) => x.replace(/["'`]\s{0,8}[+,.&]\s{0,8}$/, "");
  const tail = (i) => {
    const m = /[A-Za-z0-9+/]{1,76}={0,2}(?=["'`\\\s│|]{0,40}$)/.exec(unjoined(at(i).slice(-120)));
    return m !== null && isPart(m[0]) ? Math.max(0, at(i).length - 120) + m.index : -1;
  };
  const isSeam = (i) => i >= 0 && i <= last && /^[^\w]{0,8}$/.test(at(i));
  const isNote = (i, width) => [at(i), at(i).length < width ? at(i) : at(i).slice(width)].some((x) => /^[^\w]*$|^\W{0,8}[A-Za-z][A-Za-z-]{0,30}: /.test(x));
  const headerOver = (i, width) => {
    let up = i - 1;
    while (up >= 0 && i - up <= 10 && headerIn(up) === -1 && isNote(up, width)) up--;
    return up >= 0 && i - up <= 10 && endsBare(up) ? headerIn(up) === -1 ? -1 : up : -1;
  };
  for (let i = 0; i <= last; i++) {
    const rows = rowsIn(at(i));
    if (rows === null) continue;
    const header = headerIn(i), width = rows.from;
    gone.set(i, header !== -1 && header < rows.from ? { from: header, to: rows.to } : rows);
    const over = headerOver(i, width);
    if (over !== -1) {
      all(over, headerIn(over));
      for (let k = over + 1; k < i; k++) all(k);
    } else if (i === 1 && !gone.has(0) && tail(0) !== -1) all(0, tail(0));
    const next = isSeam(i + 1) && (at(i + 1) !== "" || i + 2 === last) ? i + 2 : i + 1;
    if (next <= last && rowsIn(at(next)) === null && isPart(bare(next, width))) {
      all(next);
      if (next === i + 2) all(i + 1);
      if (/^=/.test(bare(next + 1, width)) && isPart(bare(next + 1, width))) all(next + 1);
    } else if (next === last && tail(last) !== -1) {
      all(last, tail(last));
      if (next === i + 2) all(i + 1);
    }
  }
  for (let i = 0; i <= last; i++) {
    if (gone.has(i)) continue;
    const cipher = at(i).search(/DEK-Info: [\w-]+,/), width = headerIn(i) === -1 ? cipher : headerIn(i);
    if (width !== -1 && (width === cipher || endsBare(i))) {
      let k = i + 1;
      while (k <= last && k - i <= 10 && isNote(k, width)) k++;
      const body = k;
      while (k <= last && (isSeam(k) || isPart(bare(k, width)))) k++;
      if (k > last && body <= last) {
        all(i, width);
        for (let j = i + 1; j <= last; j++) all(j);
      }
    } else if (i === last && /-----BEGIN [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----(?:\s+[A-Za-z-]{1,30}: \S{1,60})*\s*[A-Za-z0-9+/]{1,76}={0,2}$/.test(at(i)) && tail(i) !== -1) {
      all(i, headerIn(i));
    } else if (isFooter(i) && !gone.has(i - 1)) {
      const foot = at(i).indexOf("-----END");
      let k = i - 1;
      while (k > 0 && (isSeam(k) || isPart(bare(k, foot)))) k--;
      if (k === 0 && (isSeam(0) || tail(0) !== -1)) k--;
      const over = bare(i - 1, foot);
      if (k < 0 && i > 0) for (let j = 0; j < i; j++) all(j);
      else if (isPart(over) && (over.endsWith("=") || over.length >= 12 && isRow(over))) all(i - 1);
      else if (/^=[A-Za-z0-9+/]{4}$/.test(over) && /PGP/.test(at(i))) {
        all(i - 1);
        if (isPart(bare(i - 2, foot))) all(i - 2);
      }
    }
  }
  for (let i = 1; i <= last; i++) if (gone.has(i - 1) && !gone.has(i) && isFooter(i)) {
    const m = /-----END [A-Z ]{0,40}PRIVATE KEY(?: BLOCK)?-----/.exec(at(i));
    gone.set(i, { from: 0, to: m.index + m[0].length });
  }
  return gone;
}
function redactCut(text, cut) {
  let plain2 = text.replace(CODE, "");
  if (cut.end === true) plain2 = plain2.replace(/(?:[\x1b\x9b][[()?0-9;:]{0,60}|\x1b\][^\x07\x1b]{0,400})$/, "");
  if (cut.start === "word") plain2 = plain2.replace(/^(?:\[?\??[0-9;:]{0,60}[mKhl]|[()*+][A-Z0-9])/, "");
  const { text: whole, count } = redactSecrets(plain2);
  let out = cut.start || cut.end === true ? withoutRows(whole) : whole;
  if (cut.start === "word" && !out.startsWith("[redacted")) out = withoutHalfAtStart(out);
  if (cut.end === true) out = withoutHalfAtEnd(out);
  return { text: out, count: count + (out === whole ? 0 : 1) };
}

// src/shared/outward.ts
function outward(text, source, cut) {
  const { text: scrubbed, count } = cut === void 0 ? redactSecrets(text) : redactCut(text, cut);
  const note = count === 0 ? `from ${source}` : `from ${source} \xB7 ${count} secret${count === 1 ? "" : "s"} redacted`;
  return { text: scrubbed, redacted: count, note };
}

// src/shared/proof.ts
var STATEMENT_TYPE = "https://in-toto.io/Statement/v1";
var PROOF_TYPE = "https://github.com/alexnieves-cs/terminal-canvas/proof/v1";
var PROOF_DIR = ".proof";
var PROOF_MAX_BYTES = 256 * 1024;
var LIST_MAX = 200;
var TEXT_MAX = 4e3;
var TREE = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
var VERDICTS = ["proven", "ready", "unproven", "failed", "working", "accepted"];
function plain(s, max = 300) {
  const line = s.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").replace(new RegExp("\\p{Cf}", "gu"), "").replace(/ {2,}/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}\u2026` : line;
}
var iso = (ms) => {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? (/* @__PURE__ */ new Date(0)).toISOString() : d.toISOString();
};
function proofOf(receipt, about) {
  let redacted = 0;
  const out = (s) => {
    const r = outward(s, "a receipt");
    redacted += r.redacted;
    return r.text.slice(0, TEXT_MAX);
  };
  const { asked } = receipt;
  const predicate = {
    writtenBy: about.by,
    writtenAt: iso(about.at),
    title: out(receipt.title),
    asked: {
      ...asked.brief === void 0 ? {} : { brief: out(asked.brief) },
      criteria: asked.criteria.slice(0, LIST_MAX).map((c) => ({ text: out(c.text), met: c.met }))
    },
    ...receipt.change === void 0 ? {} : { base: receipt.change.base },
    changed: receipt.changed === null ? null : { ...receipt.changed },
    checks: receipt.checks.slice(0, LIST_MAX).map((c) => ({
      command: out(c.command),
      // Stale is `onThisChange: false`; running, not run and unknown are all "no result".
      outcome: c.exitCode === 0 ? "passed" : typeof c.exitCode === "number" || c.outcome === "failed" ? "failed" : "unknown",
      how: c.how,
      exitCode: c.exitCode ?? null,
      at: iso(c.at),
      onThisChange: c.onThisChange
    })),
    agents: receipt.agents.slice(0, LIST_MAX).map((a) => ({ name: out(a.name), tool: out(a.tool), ...a.costUsd === void 0 ? {} : { costUsd: a.costUsd } })),
    ...receipt.costUsd === void 0 ? {} : { costUsd: receipt.costUsd },
    ...receipt.costPartial === true ? { costPartial: true } : {},
    proven: receipt.proven.slice(0, LIST_MAX).map(out),
    unproven: receipt.unproven.slice(0, LIST_MAX).map(out),
    verdict: receipt.verdict
  };
  return {
    _type: STATEMENT_TYPE,
    subject: [{ name: "git tree", digest: { gitTree: about.tree } }],
    predicateType: PROOF_TYPE,
    predicate: { ...predicate, redacted }
  };
}
var proofText = (proof) => `${JSON.stringify(proof, null, 2)}
`;
var rec = (v) => typeof v === "object" && v !== null && !Array.isArray(v) ? v : null;
function parseProof(text) {
  const bad = (why) => ({ kind: "bad", why });
  if (text.length > PROOF_MAX_BYTES) return bad("it is larger than 256 KB");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return bad("it is not JSON");
  }
  const top = rec(raw);
  if (top === null || top._type !== STATEMENT_TYPE) return bad("it is not an in-toto statement");
  if (top.predicateType !== PROOF_TYPE) return bad("it is a statement about something else, not a proof file");
  const subjects = top.subject;
  const tree = Array.isArray(subjects) && subjects.length === 1 ? rec(rec(subjects[0])?.digest)?.gitTree : void 0;
  if (typeof tree !== "string" || !TREE.test(tree)) return bad("it does not name exactly one git tree");
  const p = rec(top.predicate);
  if (p === null) return bad("it has no contents");
  let wrong = "";
  const no = (field, v) => {
    wrong ||= field;
    return v;
  };
  const str = (v, field) => typeof v === "string" && v.length <= TEXT_MAX * 2 ? v : no(field, "");
  const bool = (v, field) => typeof v === "boolean" ? v : no(field, false);
  const num = (v, field) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : no(field, 0);
  const list = (v, field, each) => Array.isArray(v) && v.length <= LIST_MAX ? v.map(each) : no(field, []);
  const obj = (v, field) => rec(v) ?? no(field, {});
  const when = (v, field) => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : no(field, "");
  const asked = obj(p.asked, "asked");
  const changed = p.changed === null ? null : obj(p.changed, "changed");
  const predicate = {
    writtenBy: str(p.writtenBy, "writtenBy"),
    writtenAt: when(p.writtenAt, "writtenAt"),
    title: str(p.title, "title"),
    asked: {
      ...asked.brief === void 0 ? {} : { brief: str(asked.brief, "asked.brief") },
      criteria: list(asked.criteria, "asked.criteria", (r) => {
        const c = obj(r, "asked.criteria");
        return { text: str(c.text, "asked.criteria"), met: bool(c.met, "asked.criteria") };
      })
    },
    ...p.base === void 0 ? {} : { base: typeof p.base === "string" && TREE.test(p.base) ? p.base : no("base", "") },
    changed: changed === null ? null : {
      files: num(changed.files, "changed"),
      added: num(changed.added, "changed"),
      removed: num(changed.removed, "changed"),
      ...changed.shared === true ? { shared: true } : {}
    },
    checks: list(p.checks, "checks", (r) => {
      const c = obj(r, "checks");
      return {
        command: str(c.command, "checks.command"),
        outcome: c.outcome === "passed" || c.outcome === "failed" || c.outcome === "unknown" ? c.outcome : no("checks.outcome", "unknown"),
        how: c.how === "witnessed" || c.how === "reran" ? c.how : no("checks.how", "witnessed"),
        exitCode: c.exitCode === null || Number.isInteger(c.exitCode) ? c.exitCode : no("checks.exitCode", null),
        at: when(c.at, "checks.at"),
        onThisChange: bool(c.onThisChange, "checks.onThisChange")
      };
    }),
    agents: list(p.agents, "agents", (r) => {
      const a = obj(r, "agents");
      return { name: str(a.name, "agents"), tool: str(a.tool, "agents"), ...a.costUsd === void 0 ? {} : { costUsd: num(a.costUsd, "agents") } };
    }),
    ...p.costUsd === void 0 ? {} : { costUsd: num(p.costUsd, "costUsd") },
    ...p.costPartial === true ? { costPartial: true } : {},
    proven: list(p.proven, "proven", (s) => str(s, "proven")),
    unproven: list(p.unproven, "unproven", (s) => str(s, "unproven")),
    verdict: VERDICTS.includes(p.verdict) ? p.verdict : no("verdict", "unproven"),
    redacted: num(p.redacted, "redacted")
  };
  if (wrong !== "") return bad(`its "${wrong}" is missing or malformed`);
  return { kind: "ok", proof: { _type: STATEMENT_TYPE, subject: [{ name: "git tree", digest: { gitTree: tree } }], predicateType: PROOF_TYPE, predicate } };
}
function judgeProof(proof, tree) {
  const p = proof.predicate;
  const same2 = proof.subject[0].digest.gitTree === tree;
  const out = { verdict: "holds", holds: [], failed: [], stale: [], unproven: [] };
  for (const c of p.checks) {
    const cmd = plain(c.command, 160);
    const who = c.how === "reran" ? "the file says it was run again elsewhere" : "witnessed by whoever wrote the file";
    const passed = c.outcome === "passed" && c.exitCode === 0;
    if (!same2 || !c.onThisChange) out.stale.push(`${cmd}: ${passed ? "passed" : "ran"} on an earlier version`);
    else if (passed) out.holds.push(`${cmd}: passed (exit 0), ${who}`);
    else if (c.outcome === "failed" || c.exitCode !== null && c.exitCode !== 0) out.failed.push(`${cmd}: failed (${c.exitCode === null ? "no exit code" : `exit ${c.exitCode}`})`);
    else out.unproven.push(`${cmd}: ended with no result anyone read`);
  }
  for (const c of p.asked.criteria) {
    const text = plain(c.text, 160);
    if (!c.met) out.unproven.push(`asked for, not confirmed: ${text}`);
    else if (same2) out.holds.push(`confirmed by a person, the file says: ${text}`);
    else out.stale.push(`confirmed on an earlier version: ${text}`);
  }
  for (const u of p.unproven) out.unproven.push(plain(u));
  if (same2 && !p.checks.some((c) => c.onThisChange)) out.unproven.push("no check is recorded on this version");
  out.unproven = [...new Set(out.unproven)];
  out.verdict = !same2 ? "stale" : out.failed.length > 0 ? "failed" : out.unproven.length > 0 || out.stale.length > 0 ? "unproven" : "holds";
  return out;
}

// src/cli/proof-policy.ts
var CHECKS_FILE = ".github/proof-checks.json";
var DEFAULT_MINUTES = 30;
var rec2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var command = (v) => typeof v === "string" && v.trim() !== "" && v.length <= 2e3;
function parseTrusted(text) {
  const bad = (why) => ({ kind: "bad", why });
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return bad("it is not JSON");
  }
  if (!rec2(raw) || raw.v !== 1) return bad('it needs "v": 1');
  const odd = Object.keys(raw).find((k) => !["v", "setup", "checks", "definedBy"].includes(k));
  if (odd !== void 0) return bad(`it has a key this does not know: ${plain(odd, 40)}`);
  const { setup = [], checks, definedBy = [] } = raw;
  if (!Array.isArray(setup) || !setup.every(command)) return bad('"setup" must be a list of commands');
  if (!Array.isArray(checks) || checks.length === 0) return bad('"checks" must list at least one check');
  const out = [];
  for (const c of checks) {
    if (!rec2(c) || !command(c.run)) return bad('each check needs a "run" command');
    const minutes = c.minutes ?? DEFAULT_MINUTES;
    if (typeof minutes !== "number" || !(minutes > 0 && minutes <= 350)) return bad('"minutes" must be between 1 and 350');
    out.push({ run: c.run, minutes });
  }
  if (!Array.isArray(definedBy) || !definedBy.every((d) => typeof d === "string" && d !== "" && !d.startsWith("/") && !d.startsWith("-") && !d.split("#")[0].split("/").includes(".."))) return bad('"definedBy" must list paths inside the repository');
  return { kind: "ok", list: { setup, checks: out, definedBy } };
}
function jsonAt(text, pointer) {
  if (text === void 0) return void 0;
  let v;
  try {
    v = JSON.parse(text);
  } catch {
    return "not JSON";
  }
  for (const key of pointer.split(".")) {
    if (!rec2(v) || !Object.prototype.hasOwnProperty.call(v, key)) return void 0;
    v = v[key];
  }
  return JSON.stringify(v);
}
var same = (a, b) => a.trim().replace(/\s+/g, " ") === b.trim().replace(/\s+/g, " ");
function decide(input) {
  const reasons = [];
  const notes = [];
  const witnessed = [];
  const claims = [];
  let current = 0;
  for (const f of input.files) {
    const name = plain(f.path, 100);
    if ("bad" in f) {
      reasons.push(`${name} is not a proof file this can read: ${plain(f.bad)}`);
      continue;
    }
    const j = judgeProof(f.proof, f.tree);
    if (j.verdict === "stale") {
      notes.push(`${name} is stale: it is about other content, so nothing in it was used`);
      continue;
    }
    current += 1;
    for (const c of f.proof.predicate.checks) {
      if (!c.onThisChange) {
        witnessed.push({ command: c.command, says: "ran on an earlier version" });
        continue;
      }
      const passed = c.outcome === "passed" && c.exitCode === 0;
      const failed = !passed && (c.outcome === "failed" || c.exitCode !== null);
      if (input.reruns.some((r) => same(r.run, c.command))) {
        if (passed || failed) claims.push({ command: c.command, passed });
        continue;
      }
      witnessed.push({ command: c.command, says: passed ? "passed" : failed ? "failed" : "no result" });
      if (failed) reasons.push(`${name} itself records a failed check: ${plain(c.command, 120)}`);
    }
    for (const u of j.unproven) notes.push(`${name} lists as unproven: ${u}`);
  }
  const reran = input.reruns.map((r) => {
    const passed = r.exitCode === 0;
    const mine = claims.filter((c) => same(c.command, r.run));
    const result = passed ? "passed (exit 0)" : r.exitCode === null ? `no result: ${r.why ?? "it did not finish"}` : `failed (exit ${r.exitCode})`;
    const claim = current === 0 ? "no current proof file" : mine.length === 0 ? "the file does not mention it" : mine.every((c) => c.passed === passed) ? "the file agrees" : `the file said it ${passed ? "failed" : "passed"}`;
    if (!passed) reasons.push(`${plain(r.run, 120)}: ${result}${r.exitCode === null ? "" : " when run here"}${mine.some((c) => c.passed) ? ", though the file says it passed" : ""}`);
    return { command: r.run, ran: r.exitCode !== null, result, claim };
  });
  if (input.reruns.length === 0) reasons.push("nothing was run here, so nothing is proven");
  if (input.altered.length > 0) reasons.push(`what the checks do is not what the base branch says they do: ${input.altered.map((a) => plain(a, 80)).join(", ")} differ${input.altered.length === 1 ? "s" : ""}. A person has to read that change; if the branch is only behind, update it`);
  if (input.requireProof && current === 0) reasons.push("no proof file about this exact content came with the change");
  else if (input.files.length === 0) notes.push("no proof file came with this change; the checks were run anyway");
  if (input.listChanged) notes.push(`this change edits ${CHECKS_FILE}. The base branch's copy was used`);
  return { pass: reasons.length === 0, reran, witnessed, reasons, notes };
}
var cell = (s) => plain(outward(s, "the proof summary").text, 200).replace(/[&<>`*_[\]()|\\@#!~:.]/g, (c) => `&#${c.codePointAt(0)};`);
function summaryOf(d, about) {
  const table = (head, rows) => `| ${head.join(" | ")} |
|${head.map(() => "---").join("|")}|
${rows.map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n")}
`;
  const list = (title, xs) => xs.length === 0 ? "" : `
**${title}**

${xs.map((x) => `- ${cell(x)}`).join("\n")}
`;
  return `### ${d.pass ? "Proven here" : "Not proven"}

${d.pass ? "Every check on the base branch's list was run again on this exact change, and passed." : "This change did not earn a pass."}
` + list("Why", d.reasons) + (d.reran.length === 0 ? "" : `
**On this machine**, from the base branch's list

${table(["Check", "Result", "Compared with the proof file"], d.reran.map((r) => [r.command, r.result, r.claim]))}`) + (d.witnessed.length === 0 ? "" : `
**Only witnessed**: the proof file says so, and nothing here checked it

${table(["Check", "The file says"], d.witnessed.map((w) => [w.command, w.says]))}`) + list("Notes", d.notes) + `
Commit ${cell(about.head.slice(0, 12))}, tree ${cell(about.tree.slice(0, 12))}.
`;
}

// src/main/git-runner.ts
var import_node_child_process = require("node:child_process");
var GIT_TIMEOUT_MS = 3e4;
function createGitRunner(deps) {
  let warned = false;
  return (args, opts) => new Promise((resolve3) => {
    const bin = deps.gitPath();
    if (bin === null) {
      if (!warned) {
        warned = true;
        console.warn(
          "[review] git NOT FOUND on the resolved login PATH; the Changes section will report that git is missing rather than guessing. macOS launches GUI apps with a bare PATH, so a git installed only under /opt/homebrew/bin is invisible unless the login shell exported it."
        );
      }
      resolve3({ stdout: "", ok: false, notFound: true, code: -1, stderr: "" });
      return;
    }
    const base = deps.env();
    const overlay = opts?.env;
    const env = overlay === void 0 ? Object.keys(base).length > 0 ? base : void 0 : {
      ...Object.keys(base).length > 0 ? base : process.env,
      ...overlay
    };
    const child = (0, import_node_child_process.execFile)(
      bin,
      args,
      {
        // M285. `bytes` reads latin1 (byte-preserving) for the content hash.
        encoding: opts?.bytes === true ? "latin1" : "utf8",
        // A diff can legitimately be large. The default 1MB cap would reject
        // it as an error, which would read as baseline-lost — a wrong answer
        // produced by a buffer size.
        maxBuffer: 64 * 1024 * 1024,
        timeout: deps.timeoutMs?.() ?? GIT_TIMEOUT_MS,
        ...env !== void 0 ? { env } : {}
      },
      (error, stdout, stderr) => {
        const err = error;
        const notFound = err !== null && err.code === "ENOENT";
        resolve3({
          stdout: stdout ?? "",
          ok: error === null,
          notFound,
          // execFile puts the EXIT STATUS in `code` for a normal non-zero
          // exit and an ERRNO STRING there for a spawn failure — the same
          // field, two types. -1 for anything that is not a number, so a
          // caller comparing against 128 can never accidentally match
          // 'ENOENT'.
          code: typeof err?.code === "number" ? err.code : error === null ? 0 : -1,
          stderr: stderr ?? ""
        });
      }
    );
    if (opts?.input !== void 0) {
      child.stdin?.on("error", () => {
      });
      child.stdin?.end(opts.input);
    }
  });
}

// src/cli/tc-verify.ts
function cliGit(env) {
  const clean = Object.fromEntries(Object.entries(env).filter((e) => e[1] !== void 0 && !/^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX|NAMESPACE)$/.test(e[0])));
  return createGitRunner({ gitPath: () => "git", env: () => clean, timeoutMs: () => 12e4 });
}

// src/cli/proof-action.ts
var FILES_MAX = 10;
var DEFAULT_SETUP_MINUTES = 30;
var SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
var KEEP = /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_[A-Z]+|TERM|TMPDIR|TZ)$/;
var say = (s) => {
  process.stdout.write(`${outward(s, "the proof log").text.replace(/##\[/g, "# #[")}
`);
};
function runCommand(command2, cwd, env, minutes) {
  const token = (0, import_node_crypto.randomBytes)(16).toString("hex");
  process.stdout.write(`::group::${plain(command2, 120)}
::stop-commands::${token}
`);
  return new Promise((done) => {
    const clean = { CI: "true" };
    for (const [k, v] of Object.entries(env)) if (KEEP.test(k)) clean[k] = v;
    const child = (0, import_node_child_process2.spawn)("/bin/sh", ["-c", command2], { cwd, env: clean, stdio: ["ignore", "inherit", "inherit"], detached: true });
    const killGroup = () => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
      }
    };
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      killGroup();
    }, minutes * 6e4);
    const end = (r) => {
      clearTimeout(timer);
      if (child.pid !== void 0) killGroup();
      process.stdout.write(`
::${token}::
::endgroup::
`);
      done(r);
    };
    child.on("error", (e) => end({ exitCode: null, why: e.message }));
    child.on("exit", (code, signal) => end(late ? { exitCode: null, why: `it was stopped after ${minutes} minutes` } : code === null ? { exitCode: null, why: `it was ended by ${signal ?? "a signal"}` } : { exitCode: code }));
  });
}
var Refused = class extends Error {
};
async function check(env) {
  const event = env["GITHUB_EVENT_NAME"] ?? "";
  if (event !== "pull_request") {
    throw new Refused(event === "pull_request_target" || event === "workflow_run" ? `this runs a pull request's code, and ${event} runs beside this repository's secrets. Use the pull_request event` : "this only answers for the pull_request event");
  }
  let payload;
  try {
    payload = JSON.parse((0, import_node_fs2.readFileSync)(env["GITHUB_EVENT_PATH"] ?? "", "utf8"));
  } catch {
    throw new Refused("the event could not be read");
  }
  const base = payload.pull_request?.base?.sha, head = payload.pull_request?.head?.sha;
  if (typeof base !== "string" || !SHA.test(base) || typeof head !== "string" || !SHA.test(head)) throw new Refused("the event names no base and head commit");
  const root = (0, import_node_path2.resolve)(env["GITHUB_WORKSPACE"] ?? process.cwd(), env["PROOF_PATH"] || ".");
  const git = cliGit(env);
  const at = (...args) => git(["-C", root, "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...args]);
  if ((await at("rev-parse", "HEAD")).stdout.trim() !== head) throw new Refused("the checkout is not the pull request's own commit. Give actions/checkout  ref: ${{ github.event.pull_request.head.sha }}");
  if ((await at("config", "--name-only", "--get-regexp", "^http\\..*\\.extraheader$")).stdout.trim() !== "") throw new Refused("the checkout left a token where the pull request's code can read it. Give actions/checkout  persist-credentials: false");
  if (!(await at("cat-file", "-e", `${base}^{commit}`)).ok && !(await at("fetch", "-q", "--no-tags", "--depth=1", "origin", base)).ok) throw new Refused("the base commit is not here and could not be fetched. Give actions/checkout  fetch-depth: 0");
  const entry = async (rev, path) => {
    const r = await at("--literal-pathspecs", "ls-tree", "-z", rev, "--", path);
    return r.ok && r.stdout !== "" ? r.stdout.split("	")[0] : void 0;
  };
  const blob = async (rev, path) => {
    const e = await entry(rev, path);
    if (e === void 0 || !/^100(644|755) blob /.test(e)) return void 0;
    const r = await at("cat-file", "blob", e.split(" ")[2]);
    return r.ok ? r.stdout : void 0;
  };
  const listText = await blob(base, CHECKS_FILE);
  if (listText === void 0) throw new Refused(`the base branch has no ${CHECKS_FILE}, so there is no trusted list of checks to run. A list added by this pull request counts once it is merged`);
  const trusted = parseTrusted(listText);
  if (trusted.kind === "bad") throw new Refused(`the base branch's ${CHECKS_FILE} cannot be used: ${trusted.why}`);
  const { setup, checks, definedBy } = trusted.list;
  const altered = [];
  for (const d2 of definedBy) {
    const cut = d2.indexOf("#");
    const path = cut === -1 ? d2 : d2.slice(0, cut);
    const [was, is] = [await entry(base, path), await entry(head, path)];
    if (was === is) continue;
    if (cut === -1 || jsonAt(await blob(base, path), d2.slice(cut + 1)) !== jsonAt(await blob(head, path), d2.slice(cut + 1))) altered.push(d2);
  }
  const headTree = (await at("rev-parse", `${head}^{tree}`)).stdout.trim();
  const diff = await at("diff", "--name-only", "-z", "--no-renames", "--no-ext-diff", "--diff-filter=AMT", base, head, "--", PROOF_DIR);
  if (!diff.ok) throw new Refused("git could not compare the pull request with its base");
  const paths = diff.stdout.split("\0").filter((p) => /^\.proof\/[^/]+\.json$/.test(p));
  const files = [];
  for (const path of paths.slice(0, FILES_MAX)) {
    const e = await entry(head, path);
    const size = e === void 0 ? NaN : Number((await at("cat-file", "-s", e.split(" ")[2])).stdout);
    const text = size <= PROOF_MAX_BYTES ? await blob(head, path) : void 0;
    if (text === void 0) {
      files.push({ path, bad: size > PROOF_MAX_BYTES ? "it is larger than 256 KB" : "it is a link, or not a plain file" });
      continue;
    }
    const read = parseProof(text);
    if (read.kind === "bad") {
      files.push({ path, bad: read.why });
      continue;
    }
    const tree = await contentTree(git, root, { commit: head, without: path });
    files.push(tree.kind === "ok" ? { path, proof: read.proof, tree: tree.tree } : { path, bad: tree.why });
  }
  if (paths.length > FILES_MAX) files.push({ path: PROOF_DIR, bad: `the change carries ${paths.length} proof files, and at most ${FILES_MAX} are read` });
  const reruns = [];
  let stopped;
  for (const s of setup) {
    if (stopped !== void 0) break;
    say(`Setup: ${plain(s, 200)}`);
    const r = await runCommand(s, root, env, DEFAULT_SETUP_MINUTES);
    if (r.exitCode !== 0) stopped = `setup did not finish (${plain(s, 100)}: ${r.why ?? `exit ${r.exitCode}`})`;
  }
  for (const c of checks) {
    if (stopped === void 0) {
      const now = await contentTree(git, root);
      if (now.kind === "failed" || now.tree !== headTree) stopped = "an earlier step changed the files, so this would not be a check of the change";
    }
    if (stopped !== void 0) {
      reruns.push({ run: c.run, exitCode: null, why: stopped, at: Date.now() });
      continue;
    }
    say(`Check: ${plain(c.run, 200)}`);
    reruns.push({ run: c.run, ...await runCommand(c.run, root, env, c.minutes), at: Date.now() });
  }
  const d = decide({ reruns, altered, files, requireProof: env["PROOF_REQUIRE"] === "true", listChanged: await entry(base, CHECKS_FILE) !== await entry(head, CHECKS_FILE) });
  for (const r of d.reran) say(`${r.ran ? "Reran" : "Not rerun"}: ${plain(r.command, 200)}: ${r.result}; ${r.claim}`);
  for (const w of d.witnessed) say(`Only witnessed: ${plain(w.command, 200)}: ${w.says}`);
  for (const n of d.notes) say(`Note: ${n}`);
  for (const r of d.reasons) say(`Not proven: ${r}`);
  const proof = proofOf({
    v: 1,
    itemId: "verify-proof",
    title: plain(typeof payload.pull_request?.title === "string" ? payload.pull_request.title : "A change"),
    asked: { criteria: [] },
    changed: null,
    agents: [],
    checks: reruns.map((r) => ({ command: r.run, outcome: r.exitCode === 0 ? "passed" : r.exitCode === null ? "unknown" : "failed", how: "reran", at: r.at, exitCode: r.exitCode, onThisChange: true })),
    proven: [],
    unproven: [...d.reasons, ...d.witnessed.map((w) => `only witnessed: ${plain(w.command, 200)}`), "not reviewed by a person"],
    verdict: d.pass ? "ready" : reruns.some((r) => r.exitCode !== 0 && r.exitCode !== null) ? "failed" : "unproven"
  }, { tree: headTree, at: Date.now(), by: "verify-proof Action" });
  return { pass: d.pass, summary: summaryOf(d, { head, tree: headTree }), proof: proofText(proof) };
}
async function runAction(env) {
  let result;
  try {
    result = await check(env);
  } catch (e) {
    const why = e instanceof Refused ? e.message : `it broke before it had an answer (${plain(String(e))})`;
    say(`Not proven: ${why}`);
    result = { pass: false, summary: `### Not proven

${why}.
` };
  }
  const put = (name, text) => {
    const f = env[name];
    if (f !== void 0 && f !== "" && (0, import_node_fs2.existsSync)(f)) (0, import_node_fs2.writeFileSync)(f, text);
  };
  let file = "";
  if (result.proof !== void 0 && env["RUNNER_TEMP"]) {
    const dir = await import_node_fs2.promises.mkdtemp((0, import_node_path2.join)(env["RUNNER_TEMP"], "proof-"));
    file = (0, import_node_path2.join)(dir, "reran.json");
    (0, import_node_fs2.writeFileSync)(file, result.proof);
  }
  put("GITHUB_STEP_SUMMARY", result.summary);
  put("GITHUB_OUTPUT", `result=${result.pass ? "pass" : "fail"}
file=${file}
`);
  put("GITHUB_ENV", "");
  put("GITHUB_PATH", "");
  say(result.pass ? "Proven here: every check on the base branch's list was run again on this exact change, and passed." : "This change did not earn a pass.");
  return result.pass ? 0 : 1;
}
void runAction(process.env).then((code) => {
  process.exit(code);
});
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  runAction
});
